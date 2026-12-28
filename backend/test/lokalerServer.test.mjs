/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import './umgebung.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { default: serverManager } = await import('../src/services/serverManager.js');
const { resolveTarget } = await import('../src/routes/files.js');

const setze = (config) => serverManager.connections.set('local', { config });

test('„local“ ohne SSH ist der eigene Rechner', () => {
  setze({ id: 'local' });
  assert.equal(serverManager.istDieserRechner('local'), true);
  assert.equal(resolveTarget('local').sshConfig, null);
});

test('„local“ mit SSH zeigt auf den entfernten Server', () => {
  setze({ id: 'local', name: 'Hermes', ssh_host: '10.0.0.1' });
  assert.equal(serverManager.istDieserRechner('local'), false);
  assert.equal(resolveTarget('local').sshConfig.ssh_host, '10.0.0.1');
  // alte Freigaben bleiben auf dem Rechner des Dashboards
  assert.equal(resolveTarget('@host').sshConfig, null);
});
