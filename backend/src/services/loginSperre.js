/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Login-Sperre mit wachsender Wartezeit, in SQLite — übersteht Neustarts.
// Gezählt wird je IP und je Benutzername (über alle IPs), damit auch verteilte
// Versuche gegen ein Konto auffallen. Ein Erfolg setzt beide Zähler zurück.
import { getDb } from './database.js';

export const FENSTER_MS = 15 * 60 * 1000;
// Je Schlüsselart: ab dieser Fehlerzahl beginnt die Sperre.
const SCHWELLE = { ip: 6, user: 12 };
const MIN_SPERRE_MS = 30 * 1000;
const MAX_SPERRE_MS = 60 * 60 * 1000;

const schluessel = (ip, username) => [
  `ip:${ip || 'unbekannt'}`,
  ...(username ? [`user:${String(username).toLowerCase().slice(0, 80)}`] : []),
];
const art = (key) => key.slice(0, key.indexOf(':'));

/** Sekunden bis zur nächsten erlaubten Anmeldung, 0 wenn frei. */
export function sperrSekunden(ip, username, jetzt = Date.now()) {
  const db = getDb();
  let rest = 0;
  for (const key of schluessel(ip, username)) {
    const z = db.prepare('SELECT gesperrt_bis FROM login_attempts WHERE schluessel = ?').get(key);
    if (z && z.gesperrt_bis > jetzt) rest = Math.max(rest, Math.ceil((z.gesperrt_bis - jetzt) / 1000));
  }
  return rest;
}

/** Zählt einen Fehlversuch; ab der Schwelle verdoppelt sich die Sperre je weiterem Fehler. */
export function merkeFehlversuch(ip, username, jetzt = Date.now()) {
  const db = getDb();
  for (const key of schluessel(ip, username)) {
    const z = db.prepare('SELECT * FROM login_attempts WHERE schluessel = ?').get(key);
    const frisch = !z || jetzt - z.seit > FENSTER_MS;
    const anzahl = frisch ? 1 : z.anzahl + 1;
    const seit = frisch ? jetzt : z.seit;
    const ueber = anzahl - SCHWELLE[art(key)];
    const bis = ueber >= 0 ? jetzt + Math.min(MAX_SPERRE_MS, MIN_SPERRE_MS * 2 ** ueber) : (frisch ? 0 : z.gesperrt_bis);
    db.prepare('INSERT OR REPLACE INTO login_attempts (schluessel, anzahl, seit, gesperrt_bis) VALUES (?, ?, ?, ?)').run(key, anzahl, seit, bis);
  }
}

export function loescheFehlversuche(ip, username) {
  const db = getDb();
  for (const key of schluessel(ip, username)) db.prepare('DELETE FROM login_attempts WHERE schluessel = ?').run(key);
}

export function raeumeLoginSperreAuf(jetzt = Date.now()) {
  getDb().prepare('DELETE FROM login_attempts WHERE seit < ? AND gesperrt_bis < ?').run(jetzt - FENSTER_MS, jetzt);
}

export const wartezeitText = (s) => (s >= 90 ? `${Math.ceil(s / 60)} Minuten` : `${s} Sekunden`);
