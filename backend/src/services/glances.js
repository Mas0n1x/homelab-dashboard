/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import http from 'node:http';
import https from 'node:https';

const DEFAULT_URL = process.env.GLANCES_URL || 'http://localhost:61208';

// Zeitbudget je Einzelabruf. Zwei Versuche plus Pause bleiben zusammen unter
// den 8 s, die der Alerting-Job als Gesamtlimit setzt — sonst käme die
// Wiederholung nie zum Zug.
const ANFRAGE_TIMEOUT_MS = 3000;
const VERSUCHE = 2;
const WIEDERHOLPAUSE_MS = 200;

// Glances berechnet die CPU-Auslastung aus dem Abstand zwischen zwei Abrufen. Kommen
// zwei Abrufe fast gleichzeitig (WebSocket-Takt, Alarmjob, Seitenaufruf), misst Glances
// über ein Zehntel einer Sekunde und liefert gequantelte Ausreißer (100 / 50 / 33,3 %)
// bei einem Server, der real zu 96 % im Leerlauf ist. Deshalb teilen sich alle Aufrufer
// eine Messung, die höchstens alle CACHE_MS neu geholt wird.
const CACHE_MS = 5000;

// Die sechs Teilabfragen einer Systemmessung. Bewusst einzeln statt über
// /api/4/all: das liefert denselben Inhalt in 260 KB statt in 2,5 KB.
const TEILE = ['cpu', 'mem', 'fs', 'network', 'sensors', 'uptime'];

const BIND_MOUNT_DATEIEN = ['/etc/hosts', '/etc/hostname', '/etc/resolv.conf'];

/**
 * Netzwerkaussetzer, die beim zweiten Versuch meist durchgehen — über den
 * Cloudflare-Tunnel zu den Fernhosts kommen sie regelmäßig vor.
 * HTTP-Fehler (404, 500) und ECONNREFUSED gehören NICHT dazu: die bedeuten
 * „Dienst antwortet, aber nicht so" bzw. „niemand da" und wiederholen sich.
 */
function istVoruebergehend(fehler) {
  if (fehler?.name === 'AbortError' || fehler?.name === 'TimeoutError') return true;
  const code = fehler?.cause?.code || fehler?.code;
  return ['ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN', 'EPIPE', 'ENETUNREACH',
    'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET', 'UND_ERR_HEADERS_TIMEOUT'].includes(code);
}

// „fetch failed" allein ist nicht diagnostizierbar — die eigentliche Ursache
// steckt in error.cause.
function beschreibe(fehler) {
  if (fehler?.name === 'AbortError' || fehler?.name === 'TimeoutError') {
    return `Zeitlimit von ${ANFRAGE_TIMEOUT_MS} ms überschritten`;
  }
  const code = fehler?.cause?.code || fehler?.code;
  return `${fehler?.message || fehler}${code ? ` (${code})` : ''}`;
}

// Glances 5 hat die REST-API auf /api/5 angehoben und lehnt /api/4 mit 404 ab;
// ältere Hosts kennen nur /api/4. Statt die Version fest zu verdrahten, probiert
// der Client beide und merkt sich pro Server, welche antwortet.
const API_VERSIONEN = ['5', '4'];
const bekannteVersion = new Map(); // origin -> '5' | '4'

/**
 * Glances 5 filtert den Host-Header (DNS-Rebinding-Schutz): Ein an 127.0.0.1
 * gebundener Server antwortet nur auf localhost/127.0.0.1/[::1]. Die Fernhosts
 * hängen am SSH-Tunnel (z. B. 172.20.0.1:61211) — der Host-Header mit dieser
 * Adresse wurde mit „400 Invalid host header" abgewiesen und der Server galt als
 * offline. Bei reinen IP-Zielen ohne TLS wird deshalb `localhost` gesendet;
 * Hostnamen/HTTPS (Reverse-Proxy, Cloudflare) brauchen ihren echten Host.
 */
function hostHeaderFuer(u) {
  const istIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname);
  return u.protocol === 'http:' && istIp ? { Host: 'localhost' } : {};
}

/**
 * Glances 5 verpackt Listen-Plugins (fs, network, sensors, processlist, diskio …)
 * in `{ data: [...] }` statt sie direkt als Array zu liefern. Alle Auswertungen
 * hier erwarten das Array — ohne Entpacken blieben Platten, Netzwerk und
 * Temperaturen leer, obwohl der Server erreichbar war.
 */
export function entpackeGlances(json) {
  if (json && !Array.isArray(json) && Array.isArray(json.data)) return json.data;
  return json;
}

/** Uptime im alten Glances-4-Format („12 days, 10:25:04"); v5 liefert `{ seconds }`. */
export function formatiereUptime(uptime) {
  const sek = typeof uptime === 'number' ? uptime : uptime?.seconds;
  if (!Number.isFinite(sek)) return uptime ?? 'N/A';
  const t = Math.floor(sek / 86400);
  const h = Math.floor((sek % 86400) / 3600);
  const m = Math.floor((sek % 3600) / 60);
  const s = Math.floor(sek % 60);
  const zeit = `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return t > 0 ? `${t} day${t === 1 ? '' : 's'}, ${zeit}` : zeit;
}

// Ein HTTP-Aufruf über node:http(s). `fetch` (undici) darf den Host-Header nicht
// überschreiben — genau den braucht der Tunnel-Zugang aber.
function httpAufruf(ziel, kopf, signal) {
  return new Promise((resolve, reject) => {
    const modul = ziel.protocol === 'https:' ? https : http;
    const anfrage = modul.request(ziel, { method: 'GET', headers: kopf, signal }, (res) => {
      const stuecke = [];
      res.on('data', c => stuecke.push(c));
      res.on('end', () => {
        const text = Buffer.concat(stuecke).toString('utf8');
        resolve({
          status: res.statusCode,
          ok: res.statusCode >= 200 && res.statusCode < 300,
          async json() { return entpackeGlances(JSON.parse(text)); },
        });
      });
      res.on('error', reject);
    });
    anfrage.on('error', reject);
    anfrage.end();
  });
}

/**
 * Einzelne Glances-Anfrage mit Versions-Aushandlung. `endpoint` darf `/api/4/…`
 * oder `/api/5/…` heißen; maßgeblich ist, was der Server tatsächlich spricht.
 * Gibt eine Response-ähnliche Hülle zurück (`ok`, `status`, `json()`); `json()`
 * liefert Listen bereits entpackt.
 */
export async function glancesAnfrage(baseUrl, endpoint, { signal, headers = {} } = {}) {
  const u = new URL(baseUrl);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('Für diesen Server gibt es keinen Glances-Zugang (Proxmox-Gast) — diese Ansicht ist dort nicht verfügbar');
  }
  const auth = {};
  if (u.username || u.password) {
    auth.Authorization = 'Basic ' + Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString('base64');
  }
  const origin = u.origin;
  const pfad = endpoint.replace(/^\/api\/\d+\//, '/');
  const kopf = { Accept: 'application/json', ...hostHeaderFuer(u), ...auth, ...headers };

  const bekannt = bekannteVersion.get(origin);
  const reihenfolge = bekannt ? [bekannt, ...API_VERSIONEN.filter(v => v !== bekannt)] : API_VERSIONEN;
  let antwort;
  for (const v of reihenfolge) {
    antwort = await httpAufruf(new URL(`${origin}/api/${v}${pfad}`), kopf, signal);
    // 404 = diese API-Version gibt es dort nicht (oder das Plugin) → nächste probieren.
    if (antwort.status !== 404) {
      if (antwort.ok) bekannteVersion.set(origin, v);
      return antwort;
    }
  }
  return antwort;
}

export function createGlancesClient(baseUrl) {
  const rawUrl = baseUrl || DEFAULT_URL;
  let url = rawUrl;
  try { url = new URL(rawUrl).origin; } catch (e) {}

  // Anzeigename ohne Zugangsdaten — Fehlermeldungen dürfen kein Passwort tragen.
  const anzeigeUrl = url.replace(/\/\/[^@/]*@/, '//');

  async function einVersuch(endpoint) {
    // Hartes Timeout: ein hängender/toter Glances-Host darf den aufrufenden
    // Hintergrundjob nicht unbegrenzt blockieren.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ANFRAGE_TIMEOUT_MS);
    try {
      const response = await glancesAnfrage(rawUrl, endpoint, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`Glances API error: ${response.status}`);
      }
      // Bewusst `await`: mit `return response.json()` läuft das finally schon
      // vor dem Lesen des Rumpfes und räumt das Zeitlimit ab. Ein im Tunnel
      // hängender Rumpf lief dann nicht nach Sekunden aus, sondern erst in den
      // TCP-Timeout des Systems — genau die ETIMEDOUT-Meldungen der Fernhosts.
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchGlances(endpoint) {
    let letzterFehler;
    for (let versuch = 1; versuch <= VERSUCHE; versuch++) {
      try {
        return await einVersuch(endpoint);
      } catch (fehler) {
        letzterFehler = fehler;
        if (versuch === VERSUCHE || !istVoruebergehend(fehler)) break;
        await new Promise(r => setTimeout(r, WIEDERHOLPAUSE_MS));
      }
    }
    throw letzterFehler;
  }

  let cache = { zeit: 0, versprechen: null };

  return {
    getSystemStats() {
      const jetzt = Date.now();
      if (cache.versprechen && jetzt - cache.zeit < CACHE_MS) return cache.versprechen;
      const versprechen = this.messeSystem();
      cache = { zeit: jetzt, versprechen };
      // Fehlschläge nicht zwischenspeichern — der nächste Aufruf versucht es neu.
      versprechen.catch(() => { if (cache.versprechen === versprechen) cache = { zeit: 0, versprechen: null }; });
      return versprechen;
    },

    // Summe des physischen Speichers aller KVM-Prozesse (Proxmox-Host): Das ist der Teil
    // des Host-RAMs, den die VMs belegen — egal ob ihr Inneres davon Cache oder Nutzlast ist.
    async getKvmRss() {
      const liste = await fetchGlances('/api/4/processlist');
      if (!Array.isArray(liste)) return 0;
      return liste
        .filter(p => p?.name === 'kvm' || p?.name === 'qemu-system-x86')
        .reduce((summe, p) => summe + (p?.memory_info?.rss || 0), 0);
    },

    async messeSystem() {
      // allSettled statt all: fällt eine der sechs Teilabfragen aus, wären mit
      // Promise.all auch die fünf gelungenen verloren. Über einen Tunnel mit
      // gelegentlichen Aussetzern verliert man so ein Vielfaches an Messwerten.
      const ergebnisse = await Promise.allSettled(TEILE.map(t => fetchGlances(`/api/4/${t}`)));

      const werte = {};
      const fehlend = [];
      let letzterFehler;
      ergebnisse.forEach((r, i) => {
        if (r.status === 'fulfilled') werte[TEILE[i]] = r.value;
        else { fehlend.push(TEILE[i]); letzterFehler = r.reason; }
      });

      // Ohne CPU oder Speicher ist die Messung wertlos — dann gilt der Server
      // als nicht erreichbar, wie bisher.
      if (fehlend.includes('cpu') || fehlend.includes('mem')) {
        console.error(`[glances] ${anzeigeUrl} nicht erreichbar: ${beschreibe(letzterFehler)}`);
        throw letzterFehler;
      }
      if (fehlend.length) {
        console.warn(`[glances] ${anzeigeUrl}: ${fehlend.join(', ')} fehlt (${beschreibe(letzterFehler)})`);
      }

      {
        const { cpu, mem, fs: disk, network, sensors, uptime } = werte;

        return {
          // Welche Teile fehlen — Aufrufer dürfen daraus keine Nullwerte
          // ableiten. Ein „0 % belegt" wäre eine Falschaussage, keine Lücke.
          fehlend,
          cpu: {
            total: cpu.total || 0,
            user: cpu.user || 0,
            system: cpu.system || 0,
            idle: cpu.idle || 0
          },
          memory: {
            total: mem.total || 0,
            used: mem.used || 0,
            free: mem.free || 0,
            percent: mem.percent || 0
          },
          disk: (() => {
            if (!Array.isArray(disk)) return [];
            // Nur echte Block-Devices, Host-Mount-Präfix (/hostfs/root) entfernen,
            // pro Device den kürzesten Mountpoint behalten (echte Partition statt Bind-Mount-Datei)
            const byDev = new Map();
            for (const d of disk) {
              const device = d.device_name || '';
              // ZFS meldet als Gerät den Datensatznamen (`rpool/subvol-20005-disk-0`),
              // keinen /dev-Pfad — auf dem AMO-VPS (LXC auf ZFS) fiel dadurch die
              // gesamte Platte aus der Anzeige und die Karte zeigte 0 %.
              // Die Entrümpelung übernimmt ohnehin die Dedupe-Regel darunter.
              if (!device.startsWith('/dev/') && d.fs_type !== 'zfs') continue;
              let mnt = d.mnt_point || '';
              for (const pre of ['/hostfs/root', '/hostfs']) {
                if (mnt.startsWith(pre)) mnt = mnt.slice(pre.length) || '/';
              }
              // Docker bind-mountet /etc/hosts, /etc/hostname und /etc/resolv.conf aus dem
              // Host-Dateisystem in jeden Container. Läuft Glances im Container ohne
              // /hostfs-Mount, sind das die einzigen Mountpoints der Platte — sie kamen
              // als „/etc/hos…" in die Karte. Es ist dieselbe Platte wie „/".
              if (BIND_MOUNT_DATEIEN.includes(mnt)) mnt = '/';
              const entry = { mountPoint: mnt, device, total: d.size, used: d.used, free: d.free, percent: d.percent };
              const prev = byDev.get(device);
              if (!prev || mnt.length < prev.mountPoint.length) byDev.set(device, entry);
            }
            return Array.from(byDev.values()).sort((a, b) => (b.total || 0) - (a.total || 0));
          })(),
          network: Array.isArray(network) ? network.filter(n => n.interface_name !== 'lo').map(n => ({
            interface: n.interface_name,
            rxBytes: n.bytes_recv_cumul ?? n.bytes_recv ?? 0,
            txBytes: n.bytes_sent_cumul ?? n.bytes_sent ?? 0,
            rxRate: n.bytes_recv_rate_per_sec || n.bytes_recv_rate || (n.bytes_recv_cumul != null ? n.bytes_recv : 0) || 0,
            txRate: n.bytes_sent_rate_per_sec || n.bytes_sent_rate || (n.bytes_sent_cumul != null ? n.bytes_sent : 0) || 0
          })) : [],
          // Unplausible Werte (Sentinel/defekter Sensor, z. B. 126 °C bei Kernen um 40 °C) ausblenden,
          // sonst verfälschen sie Maximum, Alarm und Anzeige
          temperature: Array.isArray(sensors) ? sensors.filter(s => s.type === 'temperature_core' && Number(s.value) > 0 && Number(s.value) < 120).map(s => ({
            label: s.label,
            value: s.value
          })) : [],
          uptime: formatiereUptime(uptime) || 'N/A'
        };
      }
    },

    getCpu: () => fetchGlances('/api/4/cpu'),
    getMemory: () => fetchGlances('/api/4/mem'),
    getDisk: () => fetchGlances('/api/4/fs'),
    getNetwork: () => fetchGlances('/api/4/network'),
    getSensors: () => fetchGlances('/api/4/sensors'),
    // Anzahl CPU-Kerne (logisch/physisch) — für Hardware-Specs
    getCore: () => fetchGlances('/api/4/core')
  };
}

// Default client for backward compatibility
const defaultClient = createGlancesClient(DEFAULT_URL);

export const getSystemStats = () => defaultClient.getSystemStats();
export const getCpu = () => defaultClient.getCpu();
export const getMemory = () => defaultClient.getMemory();
export const getDisk = () => defaultClient.getDisk();
export const getNetwork = () => defaultClient.getNetwork();
export const getSensors = () => defaultClient.getSensors();
