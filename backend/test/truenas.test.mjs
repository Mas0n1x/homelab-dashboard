import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocketServer } from 'ws';
import { createTruenasClient } from '../src/services/truenasClient.js';

async function attrappe() {
  const server = new WebSocketServer({ port: 0 });
  await new Promise((r) => server.once('listening', r));
  let logins = 0;
  server.on('connection', (ws) => ws.on('message', (m) => {
    const { id, method, params } = JSON.parse(String(m));
    if (method === 'auth.login_with_api_key') logins++;
    const result = method === 'auth.login_with_api_key' ? params[0] === 'richtig' : method;
    if (method !== 'schweigt') ws.send(JSON.stringify({ jsonrpc: '2.0', id, result }));
  }));
  return { server, url: `http://127.0.0.1:${server.address().port}`, logins: () => logins };
}

test('TrueNAS: viele Aufrufe, eine Anmeldung, Neuaufbau nach Abbruch', async () => {
  const a = await attrappe();
  const tn = createTruenasClient(a.url, 'richtig', { zeitlimit: 300 });
  const antworten = await Promise.all(Array.from({ length: 40 }, () => tn.call('system.info')));
  assert.equal(antworten.length, 40);
  await tn.call('pool.query');
  assert.equal(a.logins(), 1);
  await assert.rejects(tn.call('schweigt'), /Zeitlimit/);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(await tn.call('system.info'), 'system.info');
  assert.equal(a.logins(), 2);
  tn.close();
  a.server.close();
});

test('TrueNAS: abgelehnter Schlüssel löst keine Anmeldeflut aus', async () => {
  const a = await attrappe();
  const tn = createTruenasClient(a.url, 'falsch');
  await assert.rejects(tn.call('system.info'), /abgelehnt/);
  await assert.rejects(tn.call('system.info'), /warte/);
  assert.equal(a.logins(), 1);
  a.server.close();
});
