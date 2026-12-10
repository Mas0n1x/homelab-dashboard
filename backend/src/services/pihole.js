/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Pi-hole v6: Blockrate, Top-Domains und Top-Clients plus Pausieren des Blockens.
// Die Sitzung wird wiederverwendet — Pi-hole begrenzt die Zahl gleichzeitiger Sitzungen.
const URL_BASIS = (process.env.PIHOLE_URL || 'http://host.docker.internal:8081').replace(/\/+$/, '');
const PASSWORT = process.env.PIHOLE_PASSWORD || '';
const TIMEOUT_MS = 6000;

let sitzung = null; // { sid, bis }
let zwischen = null; // { at, daten }

export const istEingerichtet = () => !!PASSWORT;

async function http(pfad, { method = 'GET', body, sid } = {}) {
  const res = await fetch(`${URL_BASIS}/api${pfad}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(sid ? { sid } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const daten = await res.json().catch(() => ({}));
  return { status: res.status, daten };
}

async function anmelden() {
  const { status, daten } = await http('/auth', { method: 'POST', body: { password: PASSWORT } });
  if (status !== 200 || !daten.session?.valid) throw new Error(status === 401 ? 'Pi-hole: Passwort abgelehnt' : status === 429 ? 'Pi-hole: zu viele Anmeldungen, bitte kurz warten' : `Pi-hole: Anmeldung fehlgeschlagen (${status})`);
  // Eine Minute Puffer vor dem Ablauf.
  sitzung = { sid: daten.session.sid, bis: Date.now() + Math.max(30, (daten.session.validity || 300) - 60) * 1000 };
  return sitzung.sid;
}

// Parallele Abfragen teilen sich EINE Anmeldung — sonst belegt jede einen eigenen
// Sitzungsplatz und Pi-hole antwortet mit 429.
let anmeldung = null;
const sitzungsKennung = (erneuern = false) => {
  if (!erneuern && sitzung && sitzung.bis > Date.now()) return sitzung.sid;
  anmeldung ??= anmelden().finally(() => { anmeldung = null; });
  return anmeldung;
};

async function anfrage(pfad, opts = {}) {
  if (!istEingerichtet()) throw new Error('Pi-hole ist nicht eingerichtet (PIHOLE_PASSWORD fehlt)');
  const sid = await sitzungsKennung();
  let r = await http(pfad, { ...opts, sid });
  if (r.status === 401) { r = await http(pfad, { ...opts, sid: await sitzungsKennung(true) }); }
  if (r.status >= 400) throw new Error(`Pi-hole: ${r.daten?.error?.message || `Fehler ${r.status}`}`);
  return r.daten;
}

export function formatiere({ summary, domains, clients, blocking }) {
  const q = summary.queries || {};
  return {
    enabled: true,
    blocking: blocking?.blocking === 'enabled',
    pausedUntil: blocking?.timer ? new Date(Date.now() + blocking.timer * 1000).toISOString() : null,
    total: q.total ?? 0,
    blocked: q.blocked ?? 0,
    percentBlocked: Math.round((q.percent_blocked ?? 0) * 10) / 10,
    cached: q.cached ?? 0,
    forwarded: q.forwarded ?? 0,
    uniqueDomains: q.unique_domains ?? 0,
    clientsActive: summary.clients?.active ?? 0,
    gravity: summary.gravity?.domains_being_blocked ?? 0,
    topBlocked: (domains?.domains || []).map((d) => ({ name: d.domain, count: d.count })),
    topClients: (clients?.clients || []).map((c) => ({ name: c.name || c.ip, ip: c.ip, count: c.count })),
  };
}

export async function holeStand(neu = false) {
  if (!istEingerichtet()) return { enabled: false };
  if (!neu && zwischen && Date.now() - zwischen.at < 30000) return zwischen.daten;
  const [summary, domains, clients, blocking] = await Promise.all([
    anfrage('/stats/summary'),
    anfrage('/stats/top_domains?blocked=true&count=5'),
    anfrage('/stats/top_clients?count=5'),
    anfrage('/dns/blocking'),
  ]);
  const daten = formatiere({ summary, domains, clients, blocking });
  zwischen = { at: Date.now(), daten };
  return daten;
}

/** Blocken ein- oder (für `minuten`, sonst dauerhaft) ausschalten. */
export async function setzeBlocken(an, minuten) {
  const min = Number(minuten);
  const body = { blocking: !!an };
  if (!an && Number.isFinite(min) && min > 0) body.timer = Math.min(24 * 60, Math.round(min)) * 60;
  await anfrage('/dns/blocking', { method: 'POST', body });
  zwischen = null;
  return holeStand(true);
}
