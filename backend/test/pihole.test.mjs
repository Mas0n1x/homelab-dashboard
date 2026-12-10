/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const { formatiere, istEingerichtet, holeStand } = await import('../src/services/pihole.js');

test('Pi-hole: Antworten der v6-API werden in die Kachel-Form gebracht', () => {
  const s = formatiere({
    summary: { queries: { total: 1000, blocked: 250, percent_blocked: 25.04, cached: 400, forwarded: 350, unique_domains: 90 }, clients: { active: 7 }, gravity: { domains_being_blocked: 123456 } },
    domains: { domains: [{ domain: 'ads.example', count: 40 }] },
    clients: { clients: [{ ip: '192.168.178.20', name: null, count: 300 }, { ip: '192.168.178.21', name: 'handy', count: 12 }] },
    blocking: { blocking: 'enabled', timer: null },
  });
  assert.equal(s.blocking, true);
  assert.equal(s.percentBlocked, 25);
  assert.equal(s.clientsActive, 7);
  assert.deepEqual(s.topBlocked, [{ name: 'ads.example', count: 40 }]);
  assert.equal(s.topClients[0].name, '192.168.178.20'); // ohne Namen zählt die Adresse
  assert.equal(s.topClients[1].name, 'handy');
});

test('Pi-hole: pausiertes Blocken nennt das Ende der Pause', () => {
  const s = formatiere({ summary: {}, blocking: { blocking: 'disabled', timer: 300 } });
  assert.equal(s.blocking, false);
  assert.ok(new Date(s.pausedUntil).getTime() > Date.now());
});

test('Pi-hole: ohne Passwort ist die Kachel aus und es wird nichts abgefragt', async () => {
  assert.equal(istEingerichtet(), false);
  assert.deepEqual(await holeStand(), { enabled: false });
});
