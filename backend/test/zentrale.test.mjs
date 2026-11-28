/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import './umgebung.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

// Keine echten Quellen: Portfolio und SaleNet sind nicht erreichbar.
process.env.PORTFOLIO_API_URL = 'http://127.0.0.1:1';
process.env.PORTFOLIO_API_KEY = 'test';
process.env.SALENET_DB_PATH = '/nicht/vorhanden.db';

const { initDatabase } = await import('../src/services/database.js');
const db = initDatabase();
const geld = await import('../src/services/geld.js');
const projekte = await import('../src/services/projekte.js');
const eingang = await import('../src/services/posteingang.js');
const morgen = await import('../src/services/morgenbericht.js');
const { istRepoName } = await import('../src/services/github.js');

const jetzt = new Date('2026-11-28T09:00:00Z');
db.prepare("INSERT INTO users (username, password_hash) VALUES ('admin', 'x')").run();
const buchung = db.prepare('INSERT INTO money_entries (id, type, title, amount_cents, category, interval, date, end_date) VALUES (?,?,?,?,?,?,?,?)');

test('Fälligkeiten: Monatsletzter, Jahresbeitrag, Ende und nichts in der Zukunft', () => {
  assert.deepEqual(geld.termine({ interval: 'monatlich', date: '2026-01-31', end_date: '2026-04-30' }, 2026, '2026-11-28'),
    ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  assert.deepEqual(geld.termine({ interval: 'jaehrlich', date: '2024-03-10' }, 2026, '2026-11-28'), ['2026-03-10']);
  assert.equal(geld.termine({ interval: 'monatlich', date: '2025-06-01' }, 2026, '2026-11-28').length, 11);
  assert.deepEqual(geld.termine({ interval: 'einmalig', date: '2026-12-24' }, 2026, '2026-11-28'), []);
});

test('Preise aus Text', () => {
  assert.equal(geld.lesePreis('9,99 €'), 9.99);
  assert.equal(geld.lesePreis('1.234,50'), 1234.5);
  assert.equal(geld.lesePreis('49.90'), 49.9);
  assert.equal(geld.lesePreis(null), 0);
});

test('Jahresübersicht rechnet Buchungen und offene Rechnungen, ausgefallene Quellen werden benannt', async () => {
  buchung.run('a', 'ausgabe', 'Abo', 1000, 'Abo', 'monatlich', '2026-01-15', null);
  buchung.run('b', 'einnahme', 'Auftrag', 50000, 'Rechnung', 'einmalig', '2026-05-02', null);
  db.prepare("INSERT INTO own_invoices (number, customer, gross_cents, issued_at, due_at) VALUES ('RE-1', 'Kunde', 12000, '2026-10-01', '2026-10-15')").run();
  const u = await geld.jahresUebersicht(2026, jetzt);
  assert.equal(u.ausgaben, 110);
  assert.equal(u.einnahmen, 500);
  assert.equal(u.gewinn, 390);
  assert.equal(u.ruecklage, 117);
  assert.equal(u.monate[4].einnahmen, 500);
  assert.equal(u.offen[0].overdue, true);
  const status = Object.fromEntries(u.quellen.map((q) => [q.id, q.status]));
  assert.equal(status.salenet, 'fehler');
  assert.equal(status.portfolio, 'fehler');
  assert.equal(status.etsy, 'aus');
  assert.throws(() => geld.setGeldEinstellungen({ ruecklageProzent: 120 }));
});

test('Projekte: Eingaben werden geprüft, Umbenennen nimmt Aufgaben mit', () => {
  assert.ok(projekte.pruefeProjekt({ name: '' }).fehler);
  assert.ok(projekte.pruefeProjekt({ name: 'X', links: [{ url: 'javascript:alert(1)' }] }).fehler);
  assert.ok(projekte.pruefeProjekt({ name: 'X', repos: ['../../etc'] }).fehler);
  assert.equal(istRepoName('a/..'), false);
  const { werte } = projekte.pruefeProjekt({ name: 'Alt', repos: ['https://github.com/ich/repo.git'] });
  assert.equal(werte[4], '["ich/repo"]');
  const id = projekte.speichereProjekt(null, werte);
  db.prepare("INSERT INTO tasks (id, title, project) VALUES ('t', 'Aufgabe', 'Alt')").run();
  projekte.speichereProjekt(id, projekte.pruefeProjekt({ name: 'Neu' }).werte);
  assert.equal(db.prepare("SELECT project FROM tasks WHERE id = 't'").get().project, 'Neu');
});

test('Fehlerzeilen werden gruppiert, Zahlen und Zeitstempel zählen nicht', () => {
  const log = [
    '\u0001\u0000\u0000\u00002026-11-28T10:00:00.1Z ERROR Anfrage 17 fehlgeschlagen',
    '\u0001\u0000\u0000\u00002026-11-28T10:00:05.9Z ERROR Anfrage 42 fehlgeschlagen',
    '2026-11-28T10:00:06Z INFO alles gut',
  ].join('\n');
  const g = [...projekte.gruppiereFehler(log, 'web').values()];
  assert.equal(g.length, 1);
  assert.equal(g[0].count, 2);
  assert.ok(g[0].last.startsWith('2026-11-28'));
});

test('Posteingang: zurückgestellt kommt wieder, Alarme lassen sich nicht erledigen', () => {
  const zustaende = new Map([
    ['a', { state: 'done' }],
    ['b', { state: 'snoozed', until: '2026-11-29T00:00:00.000Z' }],
    ['c', { state: 'snoozed', until: '2026-11-27T00:00:00.000Z' }],
  ]);
  const s = (ref) => eingang.zustandVon(ref, zustaende, new Set(['d']), jetzt.toISOString()).status;
  assert.deepEqual(['a', 'b', 'c', 'd', 'e'].map(s), ['erledigt', 'spaeter', 'offen', 'erledigt', 'offen']);
  assert.throws(() => eingang.setzeZustand('alarm:x', 'erledigt'));
  assert.throws(() => eingang.setzeZustand('x', 'spaeter', '2000-01-01'));
});

test('Morgenbericht geht einmal am Tag raus und erst nach erfolgreicher Zustellung', async () => {
  db.prepare("INSERT INTO alert_channels (id, type, name, webhook_url, events) VALUES ('k', 'telegram', 'T', 'x', '[]')").run();
  const gesendet = [];
  let klappt = false;
  const sende = async (kanal, payload) => { gesendet.push(payload); return klappt; };
  const um = (h, m = 0) => new Date(Date.UTC(2026, 10, 28, h - 1, m)); // Berlin im Winter: UTC+1
  assert.equal(await morgen.berichtWennFaellig(sende, um(7, 55)), false);
  assert.equal(gesendet.length, 0);
  assert.equal(await morgen.berichtWennFaellig(sende, um(8, 0)), false);
  klappt = true;
  assert.equal(await morgen.berichtWennFaellig(sende, um(8, 5)), true);
  assert.equal(await morgen.berichtWennFaellig(sende, um(8, 10)), false);
  assert.equal(gesendet.length, 2);
  assert.ok(!gesendet[1].message.includes('**'));
  assert.ok(gesendet[1].message.includes('Einnahmen'));
  assert.throws(() => morgen.setBericht({ at: '25:00' }));
});
