/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { ordner } from './umgebung.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { initDatabase } = await import('../src/services/database.js');
const { istGeschuetzt } = await import('../src/services/geschuetzt.js');
const { ohnePasswort, mitAltemPasswort } = await import('../src/services/urlGeheimnis.js');
const { hostSicherung } = await import('../src/services/backupZentrale.js');
const passkeys = await import('../src/services/passkeys.js');
const db = initDatabase();

test('Eigene Geheimnisse des Dashboards sind tabu, der Rest nicht', () => {
  for (const p of ['/srv/homelab-dashboard/.env', '/srv/homelab-dashboard/ssh/id_ed25519', '/srv/homelab-dashboard/ssh',
    '/srv/x/../homelab-dashboard/.env.bak', 'srv//homelab-dashboard/./.env', '/app/ssh/id_ed25519',
    '/var/lib/docker/volumes/homelab-dashboard_homelab-data/_data/dashboard.db']) assert.ok(istGeschuetzt(p), p);
  for (const p of ['/srv/homelab-dashboard', '/srv/homelab-dashboard/.env.example', '/srv/homelab-dashboard/README.md',
    '/srv/anderes-projekt/.env', '/root/.ssh/config']) assert.ok(!istGeschuetzt(p), p);
});

test('Das Glances-Passwort verlässt den Server nicht und bleibt beim Speichern erhalten', () => {
  const alt = 'http://admin:ge@heim:61208';
  const raus = ohnePasswort({ glances_url: alt }).glances_url;
  assert.equal(raus, 'http://admin:***@heim:61208');
  assert.equal(mitAltemPasswort(raus, alt), alt);
  assert.equal(mitAltemPasswort('http://admin:neu@heim:61208', alt), 'http://admin:neu@heim:61208');
  assert.equal(ohnePasswort({ glances_url: 'http://heim:61208' }).glances_url, 'http://heim:61208');
});

test('Stand der Server-Sicherung', () => {
  const datei = join(ordner, 'offsite.json');
  assert.equal(hostSicherung(datei), null);
  writeFileSync(datei, JSON.stringify({ zeit: new Date().toISOString(), ok: true, mb: 12 }));
  assert.equal(hostSicherung(datei).status, 'ok');
  writeFileSync(datei, JSON.stringify({ zeit: '2020-01-01T00:00:00Z', ok: true }));
  assert.equal(hostSicherung(datei).status, 'ueberfaellig');
  writeFileSync(datei, JSON.stringify({ zeit: new Date().toISOString(), ok: false }));
  assert.equal(hostSicherung(datei).status, 'fehler');
});

test('Jeder Notfallcode gilt genau einmal', () => {
  const [code, zweiter] = passkeys.neueCodes(7);
  assert.equal(passkeys.offeneCodes(7), passkeys.ANZAHL_CODES);
  assert.ok(passkeys.loeseCodeEin(7, code.toUpperCase()));
  assert.ok(!passkeys.loeseCodeEin(7, code));
  assert.ok(!passkeys.loeseCodeEin(8, zweiter));
  passkeys.neueCodes(7);
  assert.ok(!passkeys.loeseCodeEin(7, zweiter));
  db.prepare('DELETE FROM passkey_codes').run();
});
