/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import './umgebung.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { leseStatus, pruefeDienst } = await import('../src/services/serverSteuerung.js');

test('Status wird aus der SSH-Ausgabe gelesen, fehlgeschlagene Dienste zuerst', () => {
  const s = leseStatus([
    '@@updates', 'Listing...', 'curl/stable 8.1-2 arm64 [upgradable from: 8.1-1]',
    '@@neustart', 'ja',
    '@@lauf', 'inactive', 'Fertig mit Code 0',
    '@@dienste',
    'cron.service loaded active running Regular background program processing',
    'weg.service not-found inactive dead weg.service',
    'kaputt.service loaded failed failed Etwas',
  ].join('\n'));
  assert.deepEqual(s.pakete, [{ name: 'curl', version: '8.1-2' }]);
  assert.equal(s.neustartNoetig, true);
  assert.equal(s.updateLaeuft, false);
  assert.equal(s.protokoll, 'Fertig mit Code 0');
  assert.deepEqual(s.dienste.map((d) => d.name), ['kaputt.service', 'cron.service']);
});

test('Dienstnamen werden streng geprüft, der Zugang lässt sich nicht stoppen', () => {
  pruefeDienst('nginx.service', 'restart');
  pruefeDienst('ssh.service', 'restart');
  for (const [name, aktion] of [['a; reboot.service', 'restart'], ["a'.service", 'start'], ['-x.service', 'start'],
    ['nginx', 'restart'], ['nginx.service', 'enable'], ['ssh.service', 'stop'], ['reverse-tunnel.service', 'stop']]) {
    assert.throws(() => pruefeDienst(name, aktion), `${name} ${aktion}`);
  }
});
