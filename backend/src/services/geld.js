/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Einnahmen und Ausgaben aus allen Quellen, gerechnet nach Zahlungsdatum.
import { getDb } from './database.js';
import { holeUmsatzJahr } from './etsy.js';
import * as salenet from './salenet.js';
import * as portfolio from './portfolio.js';
import { ortszeit } from './ortszeit.js';

// Fester Näherungskurs wie in der Kosten-Kachel.
const USD_EUR = 0.92;
const inEuro = (betrag, waehrung) => (waehrung === 'USD' ? betrag * USD_EUR : betrag);
const rund = (n) => Math.round(n * 100) / 100;
const tag = (iso) => (iso ? ortszeit(new Date(String(iso).includes('T') ? iso : `${String(iso).replace(' ', 'T')}Z`)).datum : null);

// §19 UStG seit 2025: Vorjahr höchstens 25.000 €, laufendes Jahr höchstens 100.000 €.
export const GRENZE_VORJAHR = 25000;
export const GRENZE_LAUFEND = 100000;

export function getGeldEinstellungen() {
  const zeile = getDb().prepare("SELECT value FROM settings WHERE key = 'geld'").get();
  return { ruecklageProzent: 30, ...(zeile ? JSON.parse(zeile.value) : {}) };
}

export function setGeldEinstellungen({ ruecklageProzent }) {
  const wert = Number(ruecklageProzent);
  if (!Number.isFinite(wert) || wert < 0 || wert > 90) throw new Error('Rücklage muss zwischen 0 und 90 % liegen');
  getDb().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('geld', ?)").run(JSON.stringify({ ruecklageProzent: wert }));
  return getGeldEinstellungen();
}

/** "9,99 €", "1.234,56", "49.90" → Zahl. */
export function lesePreis(text) {
  let s = String(text ?? '').replace(/[^\d.,-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

/** Fälligkeiten einer Buchung innerhalb eines Jahres, höchstens bis heute. */
export function termine(b, jahr, heute) {
  const ende = [`${jahr}-12-31`, heute, b.end_date].filter(Boolean).sort()[0];
  const anfang = `${jahr}-01-01`;
  if (b.interval === 'einmalig') return b.date >= anfang && b.date <= ende ? [b.date] : [];

  const [sj, sm, st] = b.date.split('-').map(Number);
  const schritt = b.interval === 'jaehrlich' ? 12 : 1;
  const liste = [];
  for (let i = 0; ; i += schritt) {
    const monat = sm - 1 + i;
    const j = sj + Math.floor(monat / 12);
    const m = monat % 12;
    // 31. eines Monats wird in kürzeren Monaten zum Monatsletzten.
    const t = Math.min(st, new Date(Date.UTC(j, m + 1, 0)).getUTCDate());
    const datum = `${j}-${String(m + 1).padStart(2, '0')}-${String(t).padStart(2, '0')}`;
    if (datum > ende) break;
    if (datum >= anfang) liste.push(datum);
  }
  return liste;
}

const projektFuerQuelle = (quelle) => getDb().prepare('SELECT id, sources FROM projects').all()
  .find((p) => JSON.parse(p.sources || '[]').includes(quelle))?.id || null;

/**
 * Alle Posten eines Jahres plus offene Rechnungen. Fällt eine Quelle aus, zählen
 * die anderen weiter — die Seite zeigt dann, was fehlt.
 */
export async function sammlePosten(jahr, jetzt = new Date()) {
  const db = getDb();
  const heute = ortszeit(jetzt).datum;
  const posten = [];
  const offen = [];
  const quellen = [];
  const imJahr = (d) => d && d.startsWith(String(jahr));
  const add = (p) => posten.push({ ...p, amount: rund(p.amount) });

  const quelle = async (id, name, fn) => {
    const vorher = posten.length;
    try {
      const status = await fn();
      quellen.push({ id, name, status: status || 'ok', count: posten.length - vorher });
    } catch (e) {
      quellen.push({ id, name, status: 'fehler', error: e.message, count: 0 });
    }
  };

  await quelle('manuell', 'Eigene Buchungen', () => {
    for (const b of db.prepare('SELECT * FROM money_entries').all()) {
      for (const date of termine(b, jahr, heute)) {
        add({ type: b.type, title: b.title, amount: b.amount_cents / 100, date, source: 'manuell', category: b.category, projectId: b.project_id, entryId: b.id });
      }
    }
  });

  await quelle('server', 'Serverkosten', () => {
    const server = db.prepare('SELECT name, monthly_cost, currency, created_at FROM servers WHERE monthly_cost > 0').all();
    for (const s of server) {
      const start = `${(tag(s.created_at) || heute).slice(0, 7)}-01`;
      for (const date of termine({ interval: 'monatlich', date: start }, jahr, heute)) {
        add({ type: 'ausgabe', title: `Server ${s.name}`, amount: inEuro(s.monthly_cost, s.currency), date, source: 'server', category: 'Server' });
      }
    }
  });

  await quelle('etsy', 'Etsy', async () => {
    const bestellungen = await holeUmsatzJahr(jahr);
    if (!bestellungen) return 'aus';
    const projectId = projektFuerQuelle('etsy');
    for (const o of bestellungen) {
      const date = tag(o.at);
      if (imJahr(date)) add({ type: 'einnahme', title: `Etsy-Bestellung (${o.buyer})`, amount: inEuro(o.amount, o.currency), date, source: 'etsy', category: 'Verkauf', projectId });
    }
  });

  await quelle('salenet', 'SaleNet', () => {
    const projectId = projektFuerQuelle('salenet');
    for (const o of salenet.getPaidOrders()) {
      const date = tag(o.created_at);
      if (imJahr(date)) add({ type: 'einnahme', title: `${o.package_name}${o.customer_name ? ` (${o.customer_name})` : ''}`, amount: lesePreis(o.price), date, source: 'salenet', category: 'Verkauf', projectId });
    }
  });

  await quelle('portfolio', 'Portfolio-Rechnungen', async () => {
    const antwort = await portfolio.ladeStreng('/api/invoices');
    const projectId = projektFuerQuelle('portfolio');
    for (const r of Array.isArray(antwort) ? antwort : []) {
      const status = String(r.status || '').toLowerCase();
      if (['bezahlt', 'paid'].includes(status)) {
        const date = tag(r.paid_date || r.created_at);
        if (imJahr(date)) add({ type: 'einnahme', title: `${r.invoice_number} (${r.customer_name})`, amount: Number(r.total) || 0, date, source: 'portfolio', category: 'Rechnung', projectId });
      } else if (!['storniert', 'cancelled', 'entwurf', 'draft'].includes(status)) {
        offen.push({ id: `portfolio:${r.id}`, number: r.invoice_number, customer: r.customer_name, amount: Number(r.total) || 0, dueAt: r.due_date || null, source: 'portfolio' });
      }
    }
  });

  await quelle('rechnungen', 'Rechnungen aus der Zeiterfassung', () => {
    const projekte = db.prepare('SELECT id, name FROM projects').all();
    for (const r of db.prepare('SELECT * FROM own_invoices').all()) {
      const amount = inEuro(r.gross_cents / 100, r.currency);
      const projectId = projekte.find((p) => p.name.toLowerCase() === String(r.project).toLowerCase())?.id || null;
      if (!r.paid_at) offen.push({ id: `eigen:${r.id}`, number: r.number, customer: r.customer || r.project, amount, dueAt: r.due_at, source: 'eigen' });
      else if (imJahr(tag(r.paid_at))) add({ type: 'einnahme', title: `${r.number} (${r.customer || r.project})`, amount, date: tag(r.paid_at), source: 'rechnungen', category: 'Rechnung', projectId });
    }
  });

  for (const o of offen) o.overdue = !!o.dueAt && String(o.dueAt).slice(0, 10) < heute;
  offen.sort((a, b) => String(a.dueAt || '9').localeCompare(String(b.dueAt || '9')));
  posten.sort((a, b) => b.date.localeCompare(a.date));
  return { posten, offen, quellen };
}

const summe = (liste, type) => rund(liste.filter((p) => p.type === type).reduce((s, p) => s + p.amount, 0));

export async function jahresUebersicht(jahr, jetzt = new Date()) {
  const [aktuell, vorjahr] = await Promise.all([sammlePosten(jahr, jetzt), sammlePosten(jahr - 1, jetzt)]);
  const { posten } = aktuell;
  const einnahmen = summe(posten, 'einnahme');
  const ausgaben = summe(posten, 'ausgabe');

  const monate = Array.from({ length: 12 }, (_, i) => {
    const key = `${jahr}-${String(i + 1).padStart(2, '0')}`;
    const m = posten.filter((p) => p.date.startsWith(key));
    return { monat: key, einnahmen: summe(m, 'einnahme'), ausgaben: summe(m, 'ausgabe') };
  });

  const kategorien = {};
  for (const p of posten.filter((x) => x.type === 'ausgabe')) kategorien[p.category] = rund((kategorien[p.category] || 0) + p.amount);

  const einstellungen = getGeldEinstellungen();
  const gewinn = rund(einnahmen - ausgaben);
  const buchungen = getDb().prepare('SELECT * FROM money_entries ORDER BY date DESC, created_at DESC').all()
    .map((b) => ({ id: b.id, type: b.type, title: b.title, amount: b.amount_cents / 100, category: b.category, projectId: b.project_id, interval: b.interval, date: b.date, endDate: b.end_date, notes: b.notes }));

  // Was jeden Monat fest abgeht: laufende Buchungen (Jahresbeiträge anteilig) plus Server.
  const heute = ortszeit(jetzt).datum;
  const fixMonat = buchungen
    .filter((b) => b.type === 'ausgabe' && b.interval !== 'einmalig' && b.date <= heute && (!b.endDate || b.endDate >= heute))
    .reduce((s, b) => s + (b.interval === 'jaehrlich' ? b.amount / 12 : b.amount), 0)
    + getDb().prepare('SELECT monthly_cost, currency FROM servers WHERE monthly_cost > 0').all()
      .reduce((s, x) => s + inEuro(x.monthly_cost, x.currency), 0);

  return {
    jahr,
    fixMonat: rund(fixMonat),
    einnahmen,
    ausgaben,
    gewinn,
    vorjahrEinnahmen: summe(vorjahr.posten, 'einnahme'),
    ruecklage: rund(Math.max(0, gewinn) * einstellungen.ruecklageProzent / 100),
    einstellungen,
    grenzen: { vorjahr: GRENZE_VORJAHR, laufend: GRENZE_LAUFEND },
    monate,
    kategorien: Object.entries(kategorien).map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    posten: posten.slice(0, 200),
    offen: aktuell.offen,
    quellen: aktuell.quellen,
    buchungen,
  };
}
