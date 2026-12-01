/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Eine dauerhafte Verbindung zur TrueNAS-API (JSON-RPC über WebSocket) statt REST.
//
// Bei REST ist jede Anfrage eine eigene Anmeldung, und die `middlewared` von TrueNAS gibt den
// Speicher dafür nicht wieder frei (gemessen: rund 30 kB je Anmeldung, über 13.000 am Tag).
// Deshalb: einmal anmelden, alle Aufrufe über dieselbe Verbindung.
import WebSocket from 'ws';

const ZEITLIMIT_MS = 8000;
// Nach einem Fehlschlag nicht sofort wieder anmelden, sonst entsteht genau die Flut erneut.
const SPERRE_MS = 60_000;

export function createTruenasClient(basis, key, { zeitlimit = ZEITLIMIT_MS, sperre = SPERRE_MS } = {}) {
  const url = new URL('/api/current', basis);
  url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:';

  let verbunden = null; // Promise auf die angemeldete Verbindung
  let gesperrtBis = 0;
  let naechsteId = 0;
  let anmeldungen = 0;
  const offen = new Map(); // id -> { ws, resolve, reject, timer }

  function senden(ws, method, params) {
    return new Promise((resolve, reject) => {
      const id = ++naechsteId;
      const timer = setTimeout(() => {
        offen.delete(id);
        reject(new Error(`TrueNAS ${method}: Zeitlimit`));
        ws.terminate(); // halboffene Verbindung verwerfen, der nächste Aufruf baut neu auf
      }, zeitlimit);
      offen.set(id, { ws, method, resolve, reject, timer });
      ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }), (fehler) => { if (fehler) ws.terminate(); });
    });
  }

  function empfangen(daten) {
    let nachricht;
    try { nachricht = JSON.parse(String(daten)); } catch { return; }
    const wartend = offen.get(nachricht.id);
    if (!wartend) return;
    offen.delete(nachricht.id);
    clearTimeout(wartend.timer);
    if (nachricht.error) {
      const grund = nachricht.error.data?.reason || nachricht.error.message || 'Fehler';
      wartend.reject(new Error(`TrueNAS ${wartend.method}: ${grund}`));
    } else wartend.resolve(nachricht.result);
  }

  function aufbauen() {
    // Selbstsigniertes Zertifikat der TrueNAS-Oberfläche.
    const ws = new WebSocket(url, { rejectUnauthorized: false, handshakeTimeout: zeitlimit });
    const versprechen = new Promise((resolve, reject) => {
      ws.on('message', empfangen);
      ws.on('error', (e) => reject(new Error(`TrueNAS Verbindung: ${e.message}`)));
      ws.on('close', () => {
        if (verbunden === versprechen) verbunden = null;
        for (const [id, w] of offen) {
          if (w.ws !== ws) continue;
          offen.delete(id);
          clearTimeout(w.timer);
          w.reject(new Error(`TrueNAS ${w.method}: Verbindung beendet`));
        }
        reject(new Error('TrueNAS Verbindung beendet'));
      });
      ws.once('open', async () => {
        try {
          anmeldungen++;
          if (await senden(ws, 'auth.login_with_api_key', [key]) !== true) throw new Error('TrueNAS: API-Schlüssel abgelehnt');
          resolve(ws);
        } catch (e) { reject(e); ws.terminate(); }
      });
    });
    versprechen.catch(() => {
      gesperrtBis = Date.now() + sperre;
      if (verbunden === versprechen) verbunden = null;
    });
    return versprechen;
  }

  return {
    async call(method, ...params) {
      if (!verbunden) {
        if (Date.now() < gesperrtBis) throw new Error('TrueNAS: letzter Verbindungsversuch fehlgeschlagen, warte');
        verbunden = aufbauen();
      }
      return senden(await verbunden, method, params);
    },
    close() { verbunden?.then((ws) => ws.close()).catch(() => {}); verbunden = null; },
    zustand: () => ({ anmeldungen }),
  };
}
