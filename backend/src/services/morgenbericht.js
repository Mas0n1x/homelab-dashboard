/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Einmal am Morgen: Einnahmen, Offenes, Termine, Aufgaben und Probleme.
import { getDb } from './database.js';
import { posteingang, leerePosteingangCache } from './posteingang.js';
import { sammlePosten } from './geld.js';
import * as portfolio from './portfolio.js';
import { sendWebhook } from './alerting/senden.js';
import { ortszeit, istUhrzeit, alsMinuten } from './ortszeit.js';

const STANDARD = { enabled: true, at: '08:00', channels: [], money: true };
// Nach einem Neustart wird höchstens so lange nachgeholt.
const NACHHOLEN_MIN = 120;

const lese = (key, sonst) => {
  const z = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key);
  try { return z ? JSON.parse(z.value) : sonst; } catch { return sonst; }
};
const schreibe = (key, wert) => getDb().prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, JSON.stringify(wert));

export const kanaele = () => getDb().prepare('SELECT * FROM alert_channels WHERE enabled = 1').all();
export const getBericht = () => ({
  ...STANDARD,
  ...lese('morning_report', {}),
  lastSent: lese('morning_report_state', {}).datum || null,
  available: kanaele().map(({ id, name, type }) => ({ id, name, type })),
});

export function setBericht(body) {
  const { lastSent, available, ...alt } = getBericht();
  const neu = {
    enabled: body.enabled ?? alt.enabled,
    at: body.at ?? alt.at,
    channels: Array.isArray(body.channels) ? body.channels.map(String) : alt.channels,
    money: body.money ?? alt.money,
  };
  if (!istUhrzeit(neu.at)) throw new Error('Uhrzeit ungültig');
  schreibe('morning_report', { ...neu, enabled: !!neu.enabled, money: !!neu.money });
  return getBericht();
}

const euro = (n) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const NAMEN = {
  anfrage: ['Anfrage', 'Anfragen'], kuendigung: ['Kündigung', 'Kündigungen'], ticket: ['Ticket', 'Tickets'], termin: ['Terminanfrage', 'Terminanfragen'],
  bestellung: ['Bestellung zu versenden', 'Bestellungen zu versenden'], mail: ['ungelesene Mail', 'ungelesene Mails'], github: ['Punkt auf GitHub', 'Punkte auf GitHub'],
};
const zeilen = (liste, max = 5) => [...liste.slice(0, max).map((z) => `• ${z}`), ...(liste.length > max ? [`… und ${liste.length - max} weitere`] : [])].join('\n');

export async function baueBericht(userId, jetzt = new Date()) {
  const db = getDb();
  const cfg = getBericht();
  const { datum } = ortszeit(jetzt);
  const gestern = ortszeit(new Date(jetzt.getTime() - 86400000)).datum;
  const abschnitte = [];

  leerePosteingangCache();
  const { items, fehler } = await posteingang(userId);
  const offen = items.filter((i) => i.status === 'offen');

  const probleme = offen.filter((i) => i.art === 'alarm').map((i) => i.titel);
  abschnitte.push(probleme.length ? `**⚠️ Probleme**\n${zeilen(probleme)}` : '**✅ Infrastruktur** ohne Auffälligkeiten');

  if (cfg.money) {
    const jahre = [...new Set([gestern.slice(0, 4), datum.slice(0, 4)])];
    const alle = (await Promise.all(jahre.map((j) => sammlePosten(Number(j), jetzt)))).flatMap((r) => r.posten).filter((p) => p.type === 'einnahme');
    const summe = (l) => l.reduce((s, p) => s + p.amount, 0);
    const gesternListe = alle.filter((p) => p.date === gestern);
    const monat = summe(alle.filter((p) => p.date.startsWith(datum.slice(0, 7))));
    abschnitte.push(`**💶 Einnahmen**\nGestern ${euro(summe(gesternListe))}${gesternListe.length ? ` (${gesternListe.length})` : ''} · diesen Monat ${euro(monat)}`);
  }

  const gruppen = Object.entries(NAMEN)
    .map(([art, [ein, viele]]) => { const n = offen.filter((i) => i.art === art).length; return n ? `${n} ${n === 1 ? ein : viele}` : null; })
    .filter(Boolean);
  if (gruppen.length) abschnitte.push(`**📥 Offen im Posteingang**\n${zeilen(gruppen, 10)}`);

  const termine = db.prepare('SELECT title, time FROM calendar_events WHERE date = ? ORDER BY time').all(datum)
    .map((t) => `${t.time ? `${t.time} ` : ''}${t.title}`);
  for (const t of await portfolio.getAppointments()) {
    if (String(t.date).slice(0, 10) === datum && !['cancelled', 'abgesagt', 'rejected'].includes(String(t.status).toLowerCase())) {
      termine.push(`${t.time_slot || ''} ${t.customer_name || 'Termin'} (Portfolio)`.trim());
    }
  }
  if (termine.length) abschnitte.push(`**📅 Heute**\n${zeilen(termine)}`);

  const faellig = db.prepare("SELECT title, due_date FROM tasks WHERE status != 'done' AND due_date IS NOT NULL AND due_date <= ? ORDER BY due_date").all(datum)
    .map((t) => `${t.title}${t.due_date < datum ? ' (überfällig)' : ''}`);
  if (faellig.length) abschnitte.push(`**✔️ Fällige Aufgaben**\n${zeilen(faellig)}`);

  if (fehler.length) abschnitte.push(`Nicht abrufbar: ${fehler.map((f) => f.quelle).join(', ')}`);

  const wochentag = new Date(`${datum}T12:00:00Z`).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return { title: `☀️ Morgenbericht, ${wochentag}`, message: abschnitte.join('\n\n').slice(0, 3900) };
}

/** Schickt den Bericht an die gewählten (sonst alle aktiven) Kanäle. */
export async function sendeBericht(userId, sende = sendWebhook, jetzt = new Date()) {
  const cfg = getBericht();
  const ziele = kanaele().filter((k) => !cfg.channels.length || cfg.channels.includes(String(k.id)));
  if (!ziele.length) return { sent: 0, total: 0 };
  const bericht = await baueBericht(userId, jetzt);
  const ergebnisse = await Promise.all(ziele.map((k) => sende(k, {
    event: 'morning_report', title: bericht.title,
    // Fettschrift mit ** versteht nur Discord.
    message: k.type === 'discord' ? bericht.message : bericht.message.replaceAll('**', ''),
    color: 0x6366f1, sofort: true, record: false,
  })));
  return { sent: ergebnisse.filter(Boolean).length, total: ziele.length };
}

export async function berichtWennFaellig(sende = sendWebhook, jetzt = new Date()) {
  const cfg = getBericht();
  if (!cfg.enabled) return false;
  const { datum, minuten } = ortszeit(jetzt);
  const seit = minuten - alsMinuten(cfg.at);
  if (seit < 0 || seit >= NACHHOLEN_MIN || cfg.lastSent === datum) return false;
  const user = getDb().prepare('SELECT id FROM users ORDER BY id LIMIT 1').get();
  if (!user) return false;
  // Erst nach erfolgreicher Zustellung merken, sonst beim nächsten Lauf erneut.
  const { sent } = await sendeBericht(user.id, sende, jetzt);
  if (sent) schreibe('morning_report_state', { datum });
  return sent > 0;
}
