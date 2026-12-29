/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Passkey (Face ID, Touch ID, Windows Hello) als zweiter Faktor nach dem Passwort.
// Ein Passkey gilt nur für die Adresse, unter der er angelegt wurde; unter jeder
// anderen (z. B. der LAN-IP) bleibt nur ein Notfallcode.
import crypto from 'crypto';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { getDb } from './database.js';

const TICKET_MS = 5 * 60 * 1000;
const MAX_TICKETS = 200;
const MAX_VERSUCHE = 5;
export const ANZAHL_CODES = 10;
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // ohne verwechselbare Zeichen

// Laufende Anmeldungen/Registrierungen. Nur im Speicher: nach einem Neustart beginnt man neu.
const tickets = new Map();

function neuesTicket(daten) {
  const jetzt = Date.now();
  for (const [k, v] of tickets) if (v.bis < jetzt) tickets.delete(k);
  if (tickets.size >= MAX_TICKETS) tickets.delete(tickets.keys().next().value);
  const id = crypto.randomBytes(24).toString('base64url');
  tickets.set(id, { ...daten, bis: jetzt + TICKET_MS, versuche: 0 });
  return id;
}

export function ticket(id, art) {
  const t = tickets.get(String(id || ''));
  return t && t.art === art && t.bis > Date.now() ? t : null;
}

export const verbrauche = (id) => tickets.delete(id);

export function zaehleVersuch(id) {
  const t = tickets.get(id);
  if (t && ++t.versuche >= MAX_VERSUCHE) tickets.delete(id);
}

/** Herkunft der Anfrage; WebAuthn gibt es nur über HTTPS oder auf localhost. */
export function herkunft(req) {
  try {
    const u = new URL(req.headers.origin);
    if (u.protocol !== 'https:' && u.hostname !== 'localhost') return null;
    return { origin: u.origin, rpId: u.hostname };
  } catch {
    return null;
  }
}

export const liste = (userId) =>
  getDb().prepare('SELECT id, name, rp_id AS adresse, created_at AS angelegt, last_used_at AS genutzt FROM passkeys WHERE user_id = ? ORDER BY created_at').all(userId);

export const istAktiv = (userId) => !!getDb().prepare('SELECT 1 FROM passkeys WHERE user_id = ? LIMIT 1').get(userId);

export const offeneCodes = (userId) => getDb().prepare('SELECT COUNT(*) n FROM passkey_codes WHERE user_id = ?').get(userId).n;

const eigene = (userId, rpId) => getDb().prepare('SELECT * FROM passkeys WHERE user_id = ? AND rp_id = ?').all(userId, rpId);
const transports = (p) => (p.transports ? JSON.parse(p.transports) : undefined);

// ── Anmeldung ──

export async function beginneAnmeldung(user, req) {
  const h = herkunft(req);
  const passende = h ? eigene(user.id, h.rpId) : [];
  const options = passende.length
    ? await generateAuthenticationOptions({
      rpID: h.rpId,
      userVerification: 'required',
      allowCredentials: passende.map((p) => ({ id: p.id, transports: transports(p) })),
    })
    : null;
  return { ticket: neuesTicket({ art: 'anmeldung', userId: user.id, challenge: options?.challenge, ...h }), options };
}

export async function pruefePasskey(t, response) {
  if (!t.challenge || !response?.id) return false;
  const p = eigene(t.userId, t.rpId).find((x) => x.id === response.id);
  if (!p) return false;
  try {
    const r = await verifyAuthenticationResponse({
      response,
      expectedChallenge: t.challenge,
      expectedOrigin: t.origin,
      expectedRPID: t.rpId,
      requireUserVerification: true,
      credential: { id: p.id, publicKey: new Uint8Array(p.public_key), counter: p.counter, transports: transports(p) },
    });
    if (!r.verified) return false;
    getDb().prepare("UPDATE passkeys SET counter = ?, last_used_at = datetime('now') WHERE id = ?").run(r.authenticationInfo.newCounter, p.id);
    return true;
  } catch {
    return false;
  }
}

// ── Notfallcodes ──

const normiert = (code) => String(code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const codeHash = (code) => crypto.createHash('sha256').update(normiert(code)).digest('hex');

/** Jeder Code gilt genau einmal. */
export function loeseCodeEin(userId, code) {
  if (normiert(code).length !== 10) return false;
  return getDb().prepare('DELETE FROM passkey_codes WHERE user_id = ? AND code_hash = ?').run(userId, codeHash(code)).changes === 1;
}

/** Ersetzt alle Codes. Nur diese Rückgabe enthält sie im Klartext. */
export function neueCodes(userId) {
  const db = getDb();
  const codes = Array.from({ length: ANZAHL_CODES }, () => {
    const roh = Array.from({ length: 10 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
    return `${roh.slice(0, 5)}-${roh.slice(5)}`;
  });
  db.transaction(() => {
    db.prepare('DELETE FROM passkey_codes WHERE user_id = ?').run(userId);
    const ein = db.prepare('INSERT INTO passkey_codes (user_id, code_hash) VALUES (?, ?)');
    for (const c of codes) ein.run(userId, codeHash(c));
  })();
  return codes;
}

// ── Verwaltung ──

export async function beginneRegistrierung(user, req) {
  const h = herkunft(req);
  if (!h) return null;
  const options = await generateRegistrationOptions({
    rpName: 'HomeLab Dashboard',
    rpID: h.rpId,
    userName: user.username,
    userID: new TextEncoder().encode(String(user.id)),
    attestationType: 'none',
    excludeCredentials: eigene(user.id, h.rpId).map((p) => ({ id: p.id, transports: transports(p) })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
  });
  return { ticket: neuesTicket({ art: 'registrierung', userId: user.id, challenge: options.challenge, ...h }), options };
}

export async function schliesseRegistrierungAb(t, response, name) {
  const r = await verifyRegistrationResponse({
    response,
    expectedChallenge: t.challenge,
    expectedOrigin: t.origin,
    expectedRPID: t.rpId,
    requireUserVerification: true,
  });
  if (!r.verified) throw new Error('Passkey konnte nicht geprüft werden');
  const { credential } = r.registrationInfo;
  const erster = !istAktiv(t.userId);
  getDb().prepare('INSERT INTO passkeys (id, user_id, public_key, counter, transports, rp_id, name) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(credential.id, t.userId, Buffer.from(credential.publicKey), credential.counter,
      credential.transports ? JSON.stringify(credential.transports) : null, t.rpId, String(name || 'Passkey').trim().slice(0, 60) || 'Passkey');
  return { codes: erster ? neueCodes(t.userId) : null };
}

export function entferne(userId, id) {
  const db = getDb();
  const weg = db.prepare('DELETE FROM passkeys WHERE user_id = ? AND id = ?').run(userId, id).changes > 0;
  if (weg && !istAktiv(userId)) db.prepare('DELETE FROM passkey_codes WHERE user_id = ?').run(userId);
  return weg;
}
