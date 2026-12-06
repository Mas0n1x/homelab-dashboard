/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createGlancesClient, entpackeGlances, formatiereUptime } from '../src/services/glances.js';

test('Listen-Plugins aus Glances 5 werden entpackt', () => {
  assert.deepEqual(entpackeGlances({ data: [1, 2], _levels: {} }), [1, 2]);
  assert.deepEqual(entpackeGlances([1]), [1]);
  assert.equal(entpackeGlances({ total: 5 }).total, 5);
});

test('Uptime kommt im alten Format an', () => {
  assert.equal(formatiereUptime({ seconds: 2514866 }), '29 days, 2:34:26');
  assert.equal(formatiereUptime({ seconds: 86400 + 3661 }), '1 day, 1:01:01');
  assert.equal(formatiereUptime('12 days, 10:25:04'), '12 days, 10:25:04');
});

function fakeGlances({ version, hostFilter }) {
  const antworten = {
    cpu: { total: 7, user: 5, system: 2, idle: 93 },
    mem: { total: 100, used: 40, free: 60, percent: 40 },
    fs: version === '5' ? { data: [{ device_name: '/dev/sda1', mnt_point: '/', size: 10, used: 5, free: 5, percent: 50 }] }
      : [{ device_name: '/dev/sda1', mnt_point: '/', size: 10, used: 5, free: 5, percent: 50 }],
    network: { data: [{ interface_name: 'eth0', bytes_recv: 12, bytes_sent: 3, bytes_recv_cumul: 1000, bytes_sent_cumul: 500 }] },
    sensors: { data: [] },
    uptime: version === '5' ? { seconds: 90 } : '0:01:30',
  };
  return http.createServer((req, res) => {
    const m = /^\/api\/(\d+)\/(\w+)/.exec(req.url);
    if (hostFilter && !/^localhost(:\d+)?$/.test(req.headers.host)) { res.writeHead(400); return res.end('Invalid host header'); }
    if (!m || m[1] !== version || !antworten[m[2]]) { res.writeHead(404); return res.end('{}'); }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(antworten[m[2]]));
  });
}

async function messen(opts) {
  const server = fakeGlances(opts);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    return await createGlancesClient(`http://127.0.0.1:${server.address().port}`).getSystemStats();
  } finally { server.close(); }
}

test('Glances 5 mit Host-Filter: Server gilt als erreichbar, Werte vollständig', async () => {
  const s = await messen({ version: '5', hostFilter: true });
  assert.equal(s.cpu.total, 7);
  assert.equal(s.disk.length, 1);
  assert.equal(s.network[0].rxBytes, 1000);
  assert.equal(s.network[0].rxRate, 12);
  assert.equal(s.uptime, '0:01:30');
  assert.deepEqual(s.fehlend, []);
});

test('Glances 4 funktioniert weiter (Fallback auf /api/4)', async () => {
  const s = await messen({ version: '4', hostFilter: false });
  assert.equal(s.memory.percent, 40);
  assert.equal(s.uptime, '0:01:30');
});
