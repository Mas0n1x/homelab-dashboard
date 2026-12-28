/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Server steuern: Neustart, System-Updates und systemd-Dienste per SSH (Debian/Ubuntu).
// Wer nicht root ist, braucht sudo ohne Passwort.
import { readFileSync } from 'fs';
import { Client } from 'ssh2';
import serverManager from './serverManager.js';
import { hostPruefung } from './sshHostKeys.js';

const EINHEIT = 'hd-updates';
const LOG = '/var/log/hd-updates.log';
const DIENSTNAME = /^[A-Za-z0-9@_.:\\-]+\.service$/;
// Darüber läuft der eigene Zugang: stoppen würde aussperren.
const ZUGANG = /^(ssh|sshd|.*tunnel.*|autossh.*|networking|systemd-networkd|NetworkManager)(@.*)?\.service$/i;

const fehler = (text, statusCode) => Object.assign(new Error(text), { statusCode });

export function pruefeDienst(name, aktion) {
  if (!['start', 'stop', 'restart'].includes(aktion)) throw fehler('Unbekannte Aktion', 400);
  if (typeof name !== 'string' || !DIENSTNAME.test(name) || name.startsWith('-')) throw fehler('Ungültiger Dienstname', 400);
  if (aktion === 'stop' && ZUGANG.test(name)) throw fehler('Dieser Dienst hält deinen Zugang offen und lässt sich nicht stoppen', 400);
}

export const STATUS_BEFEHL = [
  'export LC_ALL=C',
  'echo "@@updates"; apt list --upgradable 2>/dev/null',
  'echo "@@neustart"; test -f /var/run/reboot-required && echo ja',
  `echo "@@lauf"; systemctl is-active ${EINHEIT} 2>/dev/null; tail -n 15 ${LOG} 2>/dev/null`,
  'echo "@@dienste"; systemctl list-units --type=service --all --plain --no-legend --no-pager',
].join('; ');

export function leseStatus(ausgabe) {
  const teile = {};
  let jetzt = null;
  for (const zeile of String(ausgabe).split('\n')) {
    if (zeile.startsWith('@@')) teile[(jetzt = zeile.slice(2).trim())] = [];
    else if (jetzt && zeile.trim()) teile[jetzt].push(zeile.trimEnd());
  }
  const pakete = (teile.updates ?? [])
    .map((z) => z.match(/^([^/\s]+)\/\S+\s+(\S+)/))
    .filter(Boolean)
    .map((m) => ({ name: m[1], version: m[2] }));
  const [zustand, ...protokoll] = teile.lauf ?? [];
  const dienste = (teile.dienste ?? [])
    .map((z) => z.trim().split(/\s+/))
    .filter((f) => f[0]?.endsWith('.service') && f[1] !== 'not-found')
    .map(([name, , aktiv, unter, ...rest]) => ({ name, aktiv, unter, text: rest.join(' ') }));
  const rang = (d) => (d.aktiv === 'failed' ? 0 : d.aktiv === 'active' && d.unter === 'running' ? 1 : 2);
  dienste.sort((a, b) => rang(a) - rang(b) || a.name.localeCompare(b.name));
  return {
    pakete,
    neustartNoetig: (teile.neustart ?? []).includes('ja'),
    updateLaeuft: zustand === 'active' || zustand === 'activating',
    protokoll: protokoll.join('\n'),
    dienste,
  };
}

function ziel(serverId) {
  const config = serverManager.getConnection(serverId)?.config;
  if (!config) throw fehler('Unbekannter Server', 404);
  if (!config.ssh_host) throw fehler('Server hat keinen SSH-Zugang', 409);
  return config;
}

function ssh(config, befehl, zeitlimit = 25000) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    let aus = '';
    let err = '';
    const ende = (f, wert) => { clearTimeout(uhr); conn.end(); f(wert); };
    const uhr = setTimeout(() => ende(reject, fehler('Server antwortet nicht', 504)), zeitlimit);
    conn.on('error', (e) => ende(reject, fehler(`SSH: ${e.message}`, 502)));
    conn.on('ready', () => conn.exec(befehl, (e, stream) => {
      if (e) return ende(reject, e);
      stream.on('data', (d) => { aus += d; });
      stream.stderr.on('data', (d) => { err += d; });
      stream.on('close', (code) => ende(resolve, { code, aus, err }));
    }));
    const port = config.ssh_port || 22;
    conn.connect({
      host: config.ssh_host, port, username: config.ssh_user || 'root', readyTimeout: 12000,
      privateKey: readFileSync(config.ssh_key_path || process.env.SSH_KEY_PATH),
      ...hostPruefung(config.ssh_host, port),
    });
  });
}

const alsRoot = (config, befehl) => ((config.ssh_user || 'root') === 'root' ? befehl : `sudo -n ${befehl}`);

async function fuehreAus(config, befehl) {
  const r = await ssh(config, alsRoot(config, befehl), 60000);
  if (r.code) throw fehler(r.err.trim().slice(0, 300) || `Befehl endete mit Code ${r.code}`, 500);
}

export async function status(serverId) {
  return leseStatus((await ssh(ziel(serverId), STATUS_BEFEHL)).aus);
}

// Für die Startseite: je Server nur die Zahlen, 15 Minuten zwischengespeichert.
const merker = new Map();
export async function uebersicht(ids) {
  const paare = await Promise.all(ids.map(async (id) => {
    let e = merker.get(id);
    if (!e || Date.now() - e.am > 15 * 60 * 1000) {
      try {
        const s = await status(id);
        e = { am: Date.now(), updates: s.pakete.length, neustartNoetig: s.neustartNoetig };
        merker.set(id, e);
      } catch { return null; }
    }
    return [id, { updates: e.updates, neustartNoetig: e.neustartNoetig }];
  }));
  return Object.fromEntries(paare.filter(Boolean));
}

export async function neustart(serverId) {
  // Verzögert, damit die Antwort noch ankommt — auch wenn der Server das Dashboard trägt.
  await fuehreAus(ziel(serverId), 'systemd-run --collect --on-active=3 systemctl reboot');
  merker.delete(serverId);
}

export async function starteUpdates(serverId) {
  // Als eigene Einheit: läuft weiter, auch wenn SSH oder das Dashboard neu starten.
  // `upgrade` entfernt nie Pakete; vorhandene Konfigurationsdateien bleiben stehen.
  const skript = 'export DEBIAN_FRONTEND=noninteractive; { apt-get update && apt-get -y -o Dpkg::Options::=--force-confold upgrade; '
    + `echo "Fertig mit Code $?"; } > ${LOG} 2>&1`;
  await fuehreAus(ziel(serverId), `systemd-run --collect --unit=${EINHEIT} /bin/sh -c '${skript}'`);
  merker.delete(serverId);
}

export async function dienstAktion(serverId, name, aktion) {
  pruefeDienst(name, aktion);
  // In Anführungszeichen wegen Namen wie `systemd-fsck@dev-disk\x2d1.service`
  await fuehreAus(ziel(serverId), `systemctl --no-block ${aktion} -- '${name}'`);
}
