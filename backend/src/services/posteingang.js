/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Alles, was auf eine Reaktion wartet, in einer Liste. Die Quellen bleiben
// unverändert — "erledigt" und "später" merkt sich nur das Dashboard.
import { getDb } from './database.js';
import { sammleAnfragen } from './anfragen.js';
import * as salenet from './salenet.js';
import * as portfolio from './portfolio.js';
import { holeBestellungen } from './etsy.js';
import { buildAttention } from './attention.js';
import { alleProjekte } from './projekte.js';
import { repoStand } from './github.js';
import { ladeUnified } from '../routes/mail.js';
import { withTimeout } from '../jobs/hilfen.js';

const NEU = ['new', 'pending', 'open', 'neu', 'offen', 'angefragt'];
const iso = (s) => {
  if (!s) return null;
  const d = new Date(String(s).includes('T') ? s : `${String(s).replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const kurz = (s, n = 160) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const QUELLEN = {
  async anfragen() {
    return (await sammleAnfragen()).filter((a) => a.isNew).map((a) => ({
      ref: a.ref, art: 'anfrage', quelle: a.source, titel: a.title, wer: a.sub,
      text: kurz(a.message || a.amount), zeit: iso(a.time), href: a.source === 'SaleNet' ? '/bots/salenet' : '/portfolio',
    }));
  },

  async salenet() {
    const { tickets, cancellations } = salenet.getOpenTickets();
    return [
      ...cancellations.map((c) => ({
        ref: `salenet:kuendigung:${c.id}`, art: 'kuendigung', quelle: 'SaleNet', titel: `Kündigung (${{ abo: 'Abo', modul: 'Modul' }[c.contract_type] || 'Sonstiges'})`,
        wer: c.name || c.email, text: c.cancel_date ? `Zum ${String(c.cancel_date).replace(/^(\d{4})-(\d\d)-(\d\d).*/, '$3.$2.$1')}` : '', zeit: iso(c.created_at),
      })),
      ...tickets.map((t) => ({
        ref: `salenet:ticket:${t.id}`, art: 'ticket', quelle: 'Discord', titel: `Ticket: ${t.category || 'Support'}`,
        wer: t.username, text: '', zeit: iso(t.created_at),
      })),
    ];
  },

  async termine() {
    const alle = await portfolio.ladeStreng('/api/admin/appointments');
    return (Array.isArray(alle) ? alle : []).filter((t) => NEU.includes(String(t.status || '').toLowerCase())).map((t) => ({
      ref: `portfolio:termin:${t.id}`, art: 'termin', quelle: 'Portfolio', titel: `Terminanfrage ${t.date || ''} ${t.time_slot || ''}`.trim(),
      wer: t.customer_name || t.email, text: kurz(t.notes), zeit: iso(t.created_at), href: '/portfolio',
    }));
  },

  async etsy() {
    const daten = await holeBestellungen();
    return (daten.orders || []).map((o) => ({
      ref: `etsy:bestellung:${o.receiptId}`, art: 'bestellung', quelle: 'Etsy', titel: 'Bestellung zu versenden',
      wer: o.buyer, text: `${o.itemCount} Artikel · ${o.total.toLocaleString('de-DE', { style: 'currency', currency: o.currency })}`,
      zeit: o.createdAt, extern: 'https://www.etsy.com/your/orders/sold',
    }));
  },

  async mail(userId) {
    const seit = new Date(Date.now() - 14 * 86400000).toISOString();
    const mails = await ladeUnified(userId, 60, true);
    return mails.filter((m) => String(m.receivedAt) >= seit).map((m) => ({
      ref: `mail:${m.accountEmail}:${m.id}`, art: 'mail', quelle: m.accountDisplayName || m.accountEmail,
      titel: m.subject || '(ohne Betreff)', wer: m.from?.[0]?.name || m.from?.[0]?.email || '', text: kurz(m.preview),
      zeit: iso(m.receivedAt), href: '/mail',
    }));
  },

  async github() {
    const projekte = alleProjekte();
    const repos = [...new Set(projekte.flatMap((p) => p.repos))];
    const staende = await Promise.all(repos.map(repoStand));
    return staende.flatMap((r) => {
      const projekt = projekte.find((p) => p.repos.includes(r.name));
      const eintraege = (r.issues || []).map((i) => ({
        ref: `github:${r.name}:${i.number}`, art: 'github', quelle: r.name, titel: `${i.pr ? 'PR' : 'Issue'} #${i.number}: ${i.title}`,
        wer: i.user, text: '', zeit: i.at, extern: i.url, projekt: projekt?.name,
      }));
      if (r.ci?.status === 'failure') {
        eintraege.push({
          ref: `github:${r.name}:ci:${r.ci.at}`, art: 'github', quelle: r.name, titel: 'CI fehlgeschlagen',
          wer: '', text: '', zeit: r.ci.at, extern: r.ci.url, projekt: projekt?.name,
        });
      }
      return eintraege;
    });
  },

  async alarme() {
    return buildAttention().items.filter((i) => i.severity !== 'info').map((i) => ({
      ref: `alarm:${i.id}`, art: 'alarm', quelle: i.severity === 'critical' ? 'Kritisch' : 'Warnung', titel: i.title,
      wer: '', text: kurz(i.detail), zeit: null, href: i.href, schwere: i.severity,
    }));
  },
};

let cache = null;
export const leerePosteingangCache = () => { cache = null; };

/** Rohdaten aller Quellen, eine Minute zwischengespeichert (Mail-Konten sind langsam). */
async function sammle(userId) {
  if (cache && cache.userId === userId && Date.now() - cache.at < 60000) return cache.daten;
  const fehler = [];
  const teile = await Promise.all(Object.entries(QUELLEN).map(async ([name, fn]) => {
    try {
      return await withTimeout(fn(userId), 20000, name);
    } catch (error) {
      const NAMEN = { anfragen: 'Anfragen', salenet: 'SaleNet', termine: 'Portfolio-Termine', etsy: 'Etsy', mail: 'Mail', github: 'GitHub', alarme: 'Alarme' };
      fehler.push({ quelle: NAMEN[name] || name, error: error.message });
      return [];
    }
  }));
  const daten = { items: teile.flat(), fehler };
  cache = { userId, at: Date.now(), daten };
  return daten;
}

export function zustandVon(ref, zustaende, ausgeblendet, jetzt) {
  const z = zustaende.get(ref);
  // Alarme lassen sich nur zurückstellen, nie dauerhaft wegklicken.
  if (z?.state === 'snoozed' && z.until > jetzt) return { status: 'spaeter', bis: z.until };
  if (z?.state === 'done') return { status: 'erledigt' };
  if (ausgeblendet.has(ref)) return { status: 'erledigt' };
  return { status: 'offen' };
}

export async function posteingang(userId) {
  const { items, fehler } = await sammle(userId);
  const db = getDb();
  const zustaende = new Map(db.prepare('SELECT * FROM inbox_state').all().map((z) => [z.ref, z]));
  const ausgeblendet = new Set(db.prepare('SELECT ref FROM dismissed_requests').all().map((z) => z.ref));
  const jetzt = new Date().toISOString();
  const liste = items.map((i) => ({ ...i, ...zustandVon(i.ref, zustaende, ausgeblendet, jetzt) }));
  // Kritisches zuerst, dann Kundschaft, dann Alarme; Mails und GitHub zuletzt. Je Gruppe neu oben.
  const KUNDSCHAFT = ['anfrage', 'bestellung', 'termin', 'ticket'];
  const rang = (i) => (i.schwere === 'critical' ? 0 : i.art === 'kuendigung' ? 1 : KUNDSCHAFT.includes(i.art) ? 2 : i.art === 'alarm' ? 3 : i.art === 'mail' ? 4 : 5);
  liste.sort((a, b) => rang(a) - rang(b) || String(b.zeit || '').localeCompare(String(a.zeit || '')));
  return { items: liste, fehler, offen: liste.filter((i) => i.status === 'offen').length };
}

export function setzeZustand(ref, aktion, bis) {
  const db = getDb();
  const schluessel = String(ref || '').slice(0, 300);
  if (!schluessel) throw new Error('Eintrag fehlt');
  if (aktion === 'erledigt') {
    if (schluessel.startsWith('alarm:')) throw new Error('Alarme lassen sich nur zurückstellen');
    db.prepare("INSERT OR REPLACE INTO inbox_state (ref, state, until, updated_at) VALUES (?, 'done', NULL, datetime('now'))").run(schluessel);
  } else if (aktion === 'spaeter') {
    const zeit = new Date(bis);
    if (Number.isNaN(zeit.getTime()) || zeit <= new Date()) throw new Error('Zeitpunkt muss in der Zukunft liegen');
    db.prepare("INSERT OR REPLACE INTO inbox_state (ref, state, until, updated_at) VALUES (?, 'snoozed', ?, datetime('now'))").run(schluessel, zeit.toISOString());
  } else if (aktion === 'zurueck') {
    db.prepare('DELETE FROM inbox_state WHERE ref = ?').run(schluessel);
    db.prepare('DELETE FROM dismissed_requests WHERE ref = ?').run(schluessel);
  } else {
    throw new Error('Unbekannte Aktion');
  }
}
