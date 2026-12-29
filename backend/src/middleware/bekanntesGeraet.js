/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Merkt Browser, die sich schon einmal erfolgreich angemeldet haben. Für sie zählt
// die Sperre je Benutzername nicht: sonst könnte jeder von außen durch falsche
// Passwörter den Besitzer aussperren. Die Sperre je IP gilt weiter, und das Cookie
// ersetzt keine Anmeldung. Ein Passwortwechsel macht es ungültig.
import crypto from 'crypto';
import { getDb } from '../services/database.js';
import { JWT_SECRET } from '../services/auth.js';

const NAME = 'hd_geraet';
const GUELTIG_MS = 365 * 24 * 60 * 60 * 1000;

const signatur = (user) =>
  crypto.createHmac('sha256', JWT_SECRET).update(`geraet|${user.id}|${user.tokens_valid_after || ''}`).digest('base64url');

export function merkeGeraet(req, res, user) {
  res.cookie(NAME, `${user.id}.${signatur(user)}`, {
    httpOnly: true,
    sameSite: 'strict',
    secure: String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https',
    path: '/api/auth',
    maxAge: GUELTIG_MS,
  });
}

export function istBekanntesGeraet(req, username) {
  const treffer = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${NAME}=(\\d+)\\.([A-Za-z0-9_-]+)`));
  if (!treffer) return false;
  const user = getDb().prepare('SELECT id, username, tokens_valid_after FROM users WHERE id = ?').get(Number(treffer[1]));
  if (!user || user.username !== username) return false;
  const a = Buffer.from(treffer[2]);
  const b = Buffer.from(signatur(user));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
