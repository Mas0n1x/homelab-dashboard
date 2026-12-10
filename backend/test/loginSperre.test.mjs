/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import './umgebung.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { initDatabase } = await import('../src/services/database.js');
const sperre = await import('../src/services/loginSperre.js');
const db = initDatabase();

test('Migrationen laufen genau einmal', () => {
  assert.equal(db.prepare('SELECT COUNT(*) n FROM schema_migrations').get().n, 1);
  initDatabase();
  assert.equal(db.prepare('SELECT COUNT(*) n FROM schema_migrations').get().n, 1);
});

test('Sperre beginnt nach sechs Fehlversuchen und wächst', () => {
  const t0 = 1_000_000_000_000;
  for (let i = 0; i < 5; i++) sperre.merkeFehlversuch('1.2.3.4', null, t0 + i);
  assert.equal(sperre.sperrSekunden('1.2.3.4', null, t0 + 10), 0);
  sperre.merkeFehlversuch('1.2.3.4', null, t0 + 10);
  assert.equal(sperre.sperrSekunden('1.2.3.4', null, t0 + 10), 30);
  sperre.merkeFehlversuch('1.2.3.4', null, t0 + 11);
  assert.equal(sperre.sperrSekunden('1.2.3.4', null, t0 + 11), 60);
  // nach Ablauf wieder frei, anderer Absender nie betroffen
  assert.equal(sperre.sperrSekunden('1.2.3.4', null, t0 + 120_000), 0);
  assert.equal(sperre.sperrSekunden('9.9.9.9', null, t0 + 11), 0);
});

test('Konto wird über wechselnde IPs gesperrt, Erfolg hebt auf', () => {
  const t0 = 2_000_000_000_000;
  for (let i = 0; i < 12; i++) sperre.merkeFehlversuch(`10.0.0.${i}`, 'Max', t0 + i);
  assert.ok(sperre.sperrSekunden('10.0.1.1', 'max', t0 + 20) > 0);
  assert.equal(sperre.sperrSekunden('10.0.1.1', 'anderer', t0 + 20), 0);
  sperre.loescheFehlversuche('10.0.1.1', 'max');
  assert.equal(sperre.sperrSekunden('10.0.1.1', 'max', t0 + 20), 0);
});

test('Veraltete Zähler werden aufgeräumt', () => {
  sperre.raeumeLoginSperreAuf(4_000_000_000_000);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM login_attempts').get().n, 0);
});
