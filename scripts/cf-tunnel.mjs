#!/usr/bin/env node
// Cloudflare-Tunnel-Werkzeug für das Homelab.
//
// Warum es das gibt: Der cloudflared-Container läuft token-basiert, die
// Ingress-Regeln liegen also in der Cloud und werden per API **als Ganzes
// ersetzt**. Ein Fehlgriff nimmt alle Domains gleichzeitig offline (darunter
// lawnet.dev und das Portfolio). Jede Regel enthält außerdem die LAN-IP des
// Pi (`http://192.168.2.67:<port>`) – zieht der Pi in ein anderes Netz, sind
// alle Domains tot, bis die IP in jeder Regel getauscht ist.
//
// Dieses Skript macht genau das sicher: sichern, anzeigen, gezielt patchen,
// Diff zeigen, erst mit --apply schreiben.
//
// Zugang (Reihenfolge): CLOUDFLARE_API_TOKEN aus der Umgebung, sonst --token.
// Der Token braucht die Rechte "Cloudflare Tunnel: Edit" und "DNS: Edit".
//
// Konten und Zonen werden über die API ermittelt (die Zonenliste nennt das Konto jeder Zone).
// Früher standen die IDs fest im Skript und zeigten nach dem Kontoumzug von lawnet.dev ins Leere.
// Tunnel werden in allen Konten gesucht; gibt es mehrere, mit --tunnel=<name> wählen.
// „create“ braucht bei mehreren Konten --account=<id> (oder CF_ACCOUNT_ID).
//
// Aufrufe:
//   node cf-tunnel.mjs tunnels                   alle Tunnel des Accounts
//   node cf-tunnel.mjs create <name>             neuen Tunnel + Connector-Token
//   node cf-tunnel.mjs list                      Tunnel + Hostnames anzeigen
//   node cf-tunnel.mjs backup                    Config als JSON sichern
//   node cf-tunnel.mjs set-ip <alt> <neu>        LAN-IP in allen Regeln tauschen
//   node cf-tunnel.mjs add <hostname> <service>  Regel vor die 404-Auffangregel
//   node cf-tunnel.mjs remove <hostname>         Regel entfernen
//   node cf-tunnel.mjs dns <hostname>            proxied CNAME auf den Tunnel
//                                                (biegt einen vorhandenen CNAME um)
//
// Ohne --apply ist alles ein Dry-Run mit Diff. Beispiel Umzug:
//   node cf-tunnel.mjs backup
//   node cf-tunnel.mjs set-ip 192.168.2.67 192.168.178.50 --apply
//
// Beispiel SSH-Zugang über den Tunnel (dann per
// `cloudflared access ssh --hostname ssh.mas0n1x.site` erreichbar):
//   node cf-tunnel.mjs add ssh.mas0n1x.site ssh://192.168.2.67:22 --apply
//   node cf-tunnel.mjs dns ssh.mas0n1x.site --apply
// ⚠️ Danach in Cloudflare Zero Trust eine Access-Policy auf den Hostname legen,
//    sonst darf jeder den SSH-Port über den Tunnel erreichen.

import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const API = 'https://api.cloudflare.com/client/v4';
const BACKUP_DIR = process.env.CF_BACKUP_DIR || join(process.cwd(), 'cf-backups');

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const positional = args.filter((a) => !a.startsWith('--'));
const cmd = positional[0];

const tokenArg = args.find((a) => a.startsWith('--token='));
const TOKEN = process.env.CLOUDFLARE_API_TOKEN || (tokenArg ? tokenArg.split('=')[1] : null);
if (!TOKEN) {
  console.error('Kein Token. CLOUDFLARE_API_TOKEN setzen oder --token=<wert> übergeben.');
  console.error('Auf dem Pi liegt er in /srv/homelab-dashboard/.env.');
  process.exit(1);
}

async function cf(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    const msg = data?.errors?.map((e) => `${e.code}: ${e.message}`).join('; ') || `HTTP ${res.status}`;
    throw new Error(`${init.method || 'GET'} ${path} → ${msg}`);
  }
  return data.result;
}

// Der Pi-Tunnel ist der einzige aktive Tunnel mit Ingress-Regeln; bei mehreren
// wird nach Name gefiltert (--tunnel=<name>).
// Alle Zonen, die der Token sieht (name → { id, account }).
let zonesCache = null;
async function zones() {
  if (!zonesCache) {
    const list = await cf('/zones?per_page=50');
    zonesCache = new Map(list.map((z) => [z.name, { id: z.id, account: z.account.id }]));
  }
  return zonesCache;
}

// Konten: --account= / CF_ACCOUNT_ID erzwingt eins, sonst alle Konten der sichtbaren Zonen.
async function accounts() {
  const forced = args.find((a) => a.startsWith('--account='))?.split('=')[1] || process.env.CF_ACCOUNT_ID;
  if (forced) return [forced];
  return [...new Set([...(await zones()).values()].map((z) => z.account))];
}

async function allTunnels() {
  const out = [];
  for (const account of await accounts()) {
    for (const t of await cf(`/accounts/${account}/cfd_tunnel?is_deleted=false`)) out.push({ ...t, account });
  }
  return out;
}

// Zone zu einem Hostnamen (längster Treffer, nur an Label-Grenzen).
async function zoneFor(hostname) {
  const alle = await zones();
  const hit = [...alle.entries()]
    .filter(([name]) => hostname === name || hostname.endsWith('.' + name))
    .sort((a, b) => b[0].length - a[0].length)[0];
  if (!hit) throw new Error(`Keine Zone für ${hostname} gefunden (Token sieht: ${[...alle.keys()].join(', ')})`);
  return { name: hit[0], ...hit[1] };
}

async function findTunnel() {
  const wanted = args.find((a) => a.startsWith('--tunnel='))?.split('=')[1];
  const tunnels = await allTunnels();
  if (!tunnels.length) throw new Error('Kein Tunnel gefunden');
  if (wanted) {
    const t = tunnels.find((x) => x.name === wanted || x.id === wanted);
    if (!t) throw new Error(`Tunnel "${wanted}" nicht gefunden. Vorhanden: ${tunnels.map((x) => x.name).join(', ')}`);
    return t;
  }
  if (tunnels.length > 1) {
    // Früher wurde hier stillschweigend der erste genommen – bei mehreren Konten ein Glücksspiel.
    const liste = tunnels.map((t) => `  ${t.name} (${t.id}) – Status ${t.status}`).join('\n');
    throw new Error(`Mehrere Tunnel vorhanden, mit --tunnel=<name> auswählen:\n${liste}`);
  }
  return tunnels[0];
}

const getConfig = (t) => cf(`/accounts/${t.account}/cfd_tunnel/${t.id}/configurations`);

// „tunnels" und „create" arbeiten ohne ausgewählten Tunnel: der eine listet
// alle, der andere legt einen an, der noch keine Konfiguration hat —
// getConfig() würde davor scheitern.
const OHNE_TUNNEL = ['tunnels', 'create'];

function showIngress(ingress) {
  for (const r of ingress) {
    const host = r.hostname || '(Auffangregel)';
    console.log(`  ${host.padEnd(40)} → ${r.service}${r.path ? ` [Pfad ${r.path}]` : ''}`);
  }
}

function backupConfig(tunnel, config) {
  if (!existsSync(BACKUP_DIR)) mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const file = join(BACKUP_DIR, `tunnel-${tunnel.name}-${stamp}.json`);
  writeFileSync(file, JSON.stringify(config, null, 2), 'utf8');
  console.log(`Sicherung: ${file}`);
  return file;
}

async function putConfig(tunnel, config, ingress) {
  const neu = { ...config.config, ingress };
  if (!APPLY) {
    console.log('\nDRY-RUN – nichts geschrieben. Mit --apply ausführen.');
    return;
  }
  await cf(`/accounts/${tunnel.account}/cfd_tunnel/${tunnel.id}/configurations`, {
    method: 'PUT',
    body: JSON.stringify({ config: neu }),
  });
  const nachher = await getConfig(tunnel);
  console.log('\nGeschrieben. Stand danach:');
  showIngress(nachher.config?.ingress || []);
}

// Pflicht bei jeder Änderung: die Auffangregel (ohne hostname) muss letzte bleiben,
// sonst greift sie für alles und der ganze Tunnel liefert 404.
function assertCatchAllLast(ingress) {
  const idx = ingress.findIndex((r) => !r.hostname);
  if (idx === -1) throw new Error('Keine Auffangregel gefunden – Abbruch, das wäre gefährlich.');
  if (idx !== ingress.length - 1) throw new Error('Auffangregel steht nicht am Ende – Abbruch.');
}

const braucheTunnel = !OHNE_TUNNEL.includes(cmd);
const tunnel = braucheTunnel ? await findTunnel() : null;
const config = braucheTunnel ? await getConfig(tunnel) : null;
const ingress = braucheTunnel ? structuredClone(config.config?.ingress || []) : [];

switch (cmd) {
  // Reine Übersicht über alle Tunnel des Accounts — nötig, seit es mehr als
  // einen gibt und „list" nur den ausgewählten zeigt.
  case 'tunnels': {
    const alle = await allTunnels();
    for (const t of alle) {
      const conns = t.connections?.length || 0;
      console.log(`  ${t.name.padEnd(20)} ${t.id}  Status ${String(t.status).padEnd(10)} ${conns} Connector  Konto ${t.account.slice(0, 6)}…`);
    }
    break;
  }

  // Jeder Server braucht seinen EIGENEN Tunnel: Connector-Token sind
  // tunnel-gebunden. Ein kopierter Token hängt einen zweiten Connector an den
  // fremden Tunnel und verteilt dessen Domains zufällig auf beide Maschinen.
  case 'create': {
    const name = positional[1];
    if (!name) throw new Error('Aufruf: create <tunnel-name>');
    const konten = await accounts();
    if (konten.length > 1) throw new Error(`Mehrere Konten (${konten.map((k) => k.slice(0, 6) + '…').join(', ')}): mit --account=<id> wählen.`);
    const ACCOUNT_ID = konten[0];
    const vorhanden = await cf(`/accounts/${ACCOUNT_ID}/cfd_tunnel?is_deleted=false`);
    let neu = vorhanden.find((t) => t.name === name);

    if (neu) {
      console.log(`Tunnel "${name}" existiert schon (${neu.id}) – lege keinen zweiten an.`);
    } else {
      console.log(`Geplant: neuer Tunnel "${name}" (fernverwaltet, config_src = cloudflare)`);
      if (!APPLY) {
        console.log('DRY-RUN – nichts geschrieben. Mit --apply ausführen.');
        break;
      }
      neu = await cf(`/accounts/${ACCOUNT_ID}/cfd_tunnel`, {
        method: 'POST',
        body: JSON.stringify({ name, config_src: 'cloudflare' }),
      });
      console.log(`Angelegt: ${neu.name} (${neu.id})`);

      // Auffangregel gleich mitgeben. Ohne sie hat der Tunnel eine leere
      // Ingress-Liste, und „add" bricht an assertCatchAllLast() ab.
      await cf(`/accounts/${ACCOUNT_ID}/cfd_tunnel/${neu.id}/configurations`, {
        method: 'PUT',
        body: JSON.stringify({ config: { ingress: [{ service: 'http_status:404' }] } }),
      });
      console.log('Auffangregel gesetzt (http_status:404).');
    }

    const antwort = await cf(`/accounts/${ACCOUNT_ID}/cfd_tunnel/${neu.id}/token`);
    const token = typeof antwort === 'string' ? antwort : antwort?.token;
    console.log('\nConnector-Token für /opt/infra/.env auf dem Zielserver:');
    console.log(`TUNNEL_TOKEN=${token}`);
    console.log(`\nWeiter: node cf-tunnel.mjs add <hostname> <service> --tunnel=${name} --apply`);
    console.log(`        node cf-tunnel.mjs dns <hostname> --tunnel=${name} --apply`);
    break;
  }

  case 'list': {
    console.log(`Tunnel: ${tunnel.name} (${tunnel.id}), Status ${tunnel.status}`);
    console.log(`Regeln: ${ingress.length}`);
    showIngress(ingress);
    break;
  }

  case 'backup': {
    backupConfig(tunnel, config);
    console.log(`${ingress.length} Regeln gesichert.`);
    break;
  }

  case 'set-ip': {
    const [, alt, neu] = positional;
    if (!alt || !neu) throw new Error('Aufruf: set-ip <alte-IP> <neue-IP>');
    backupConfig(tunnel, config);
    let n = 0;
    for (const r of ingress) {
      if (r.service?.includes(alt)) {
        const vorher = r.service;
        r.service = r.service.replaceAll(alt, neu);
        console.log(`  ${(r.hostname || '(Auffangregel)').padEnd(40)} ${vorher} → ${r.service}`);
        n++;
      }
    }
    console.log(`\n${n} von ${ingress.length} Regeln betroffen.`);
    if (!n) break;
    assertCatchAllLast(ingress);
    await putConfig(tunnel, config, ingress);
    break;
  }

  case 'add': {
    const [, hostname, service] = positional;
    if (!hostname || !service) throw new Error('Aufruf: add <hostname> <service-url>');
    if (ingress.some((r) => r.hostname === hostname)) throw new Error(`${hostname} hat schon eine Regel.`);
    backupConfig(tunnel, config);
    const catchAll = ingress.pop();
    ingress.push({ hostname, service }, catchAll);
    console.log(`Neue Regel vor der Auffangregel: ${hostname} → ${service}`);
    assertCatchAllLast(ingress);
    await putConfig(tunnel, config, ingress);
    break;
  }

  case 'remove': {
    const [, hostname] = positional;
    if (!hostname) throw new Error('Aufruf: remove <hostname>');
    const treffer = ingress.filter((r) => r.hostname === hostname);
    if (!treffer.length) throw new Error(`Keine Regel für ${hostname}`);
    backupConfig(tunnel, config);
    const rest = ingress.filter((r) => r.hostname !== hostname);
    console.log(`Entfernt: ${treffer.map((r) => `${r.hostname} → ${r.service}`).join(', ')}`);
    assertCatchAllLast(rest);
    await putConfig(tunnel, config, rest);
    break;
  }

  case 'dns': {
    const [, hostname] = positional;
    if (!hostname) throw new Error('Aufruf: dns <hostname>');
    const zone = await zoneFor(hostname);
    const target = `${tunnel.id}.cfargotunnel.com`;
    const vorhanden = await cf(`/zones/${zone.id}/dns_records?name=${encodeURIComponent(hostname)}`);
    if (vorhanden.length) {
      console.log(`Vorhanden: ${vorhanden.map((r) => `${r.type} ${r.name} → ${r.content} (proxied=${r.proxied})`).join(', ')}`);
      if (vorhanden.some((r) => r.type === 'CNAME' && r.content === target && r.proxied)) {
        console.log('Zeigt schon korrekt auf den Tunnel – nichts zu tun.');
        break;
      }
    }
    // Ein vorhandener CNAME wird umgebogen, nicht ein zweiter angelegt –
    // sonst scheitert der POST an „record already exists". Andere Typen
    // (A/AAAA) fasst das Skript nicht an, das waere zu riskant.
    const cname = vorhanden.find((r) => r.type === 'CNAME');
    const blocker = vorhanden.filter((r) => r.type !== 'CNAME' && ['A', 'AAAA'].includes(r.type));
    if (blocker.length) {
      throw new Error(
        `${hostname} hat ${blocker.map((r) => r.type).join('/')}-Eintraege – bitte manuell klaeren.`
      );
    }
    if (cname) {
      console.log(`Geplant: CNAME ${hostname} umbiegen ${cname.content} → ${target} (proxied)`);
      if (!APPLY) { console.log('DRY-RUN – nichts geschrieben.'); break; }
      await cf(`/zones/${zone.id}/dns_records/${cname.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ type: 'CNAME', name: hostname, content: target, proxied: true, ttl: 1 }),
      });
      console.log('CNAME umgebogen.');
      break;
    }
    console.log(`Geplant: CNAME ${hostname} → ${target} (proxied)`);
    if (!APPLY) { console.log('DRY-RUN – nichts geschrieben.'); break; }
    await cf(`/zones/${zone.id}/dns_records`, {
      method: 'POST',
      body: JSON.stringify({ type: 'CNAME', name: hostname, content: target, proxied: true }),
    });
    console.log('CNAME angelegt.');
    break;
  }

  default:
    console.log('Befehle: tunnels | create <name> | list | backup | set-ip <alt> <neu> | add <hostname> <service> | remove <hostname> | dns <hostname>');
    console.log('Optionen: --apply (schreibt wirklich), --tunnel=<name>, --token=<wert>');
    console.log('\nAktueller Tunnel:', tunnel.name, `(${ingress.length} Regeln)`);
}
