/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { Router } from 'express';
import { getDb } from '../services/database.js';
import { authenticateToken } from '../middleware/auth.js';
import * as authService from '../services/auth.js';
import { logAudit } from '../services/audit.js';
import { clientIp } from '../middleware/clientIp.js';
import { schliesseSitzungen, schliesseSitzung } from '../services/sitzungen.js';
import { sperrSekunden, merkeFehlversuch, loescheFehlversuche, wartezeitText } from '../services/loginSperre.js';
import * as passkeys from '../services/passkeys.js';
import { merkeGeraet, istBekanntesGeraet } from '../middleware/bekanntesGeraet.js';
import { istBrowser, setzeCookie, loescheCookie, tokenAusCookie } from '../middleware/sitzungsCookie.js';

const router = Router();

// Stellt nach bestandener Anmeldung die Sitzung aus.
function meldeAn(req, res, user, weg) {
  loescheFehlversuche(clientIp(req), user.username);
  const db = getDb();

  // Meldet sich derselbe Browser erneut an, ersetzt das seine alte Sitzung.
  const bisher = tokenAusCookie(req);
  if (bisher) authService.revokeRefreshToken(bisher);

  const refreshToken = authService.generateRefreshToken();
  const sitzung = authService.storeRefreshToken(user.id, refreshToken, { geraet: req.headers['user-agent'], ip: clientIp(req) });
  const accessToken = authService.generateAccessToken(user, sitzung);

  const setupCompleted = db.prepare("SELECT value FROM settings WHERE key = 'setup_completed'").get();

  logAudit('auth.login', user.username, weg ? { zweiterFaktor: weg } : null, user.id);

  setzeCookie(req, res, refreshToken);
  merkeGeraet(req, res, user);
  res.json({
    accessToken,
    ...(istBrowser(req) ? {} : { refreshToken }),
    user: { id: user.id, username: user.username },
    setupCompleted: setupCompleted?.value === 'true',
  });
}

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const ip = clientIp(req);
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'Benutzername und Passwort erforderlich' });
    }
    // Für bekannte Geräte zählt nur die IP, sonst sperrt ein Fremder den Besitzer aus.
    const warten = sperrSekunden(ip, istBekanntesGeraet(req, username) ? null : username);
    if (warten > 0) {
      res.set('Retry-After', String(warten));
      return res.status(429).json({ error: `Zu viele Fehlversuche. Bitte in ${wartezeitText(warten)} erneut versuchen.` });
    }

    // Schon vor der Prüfung zählen, sonst laufen parallele Anfragen an der Sperre vorbei.
    merkeFehlversuch(ip, username);

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user) {
      logAudit('auth.login_failed', String(username).slice(0, 60), { ip });
      return res.status(401).json({ error: 'Ungültige Anmeldedaten' });
    }

    const valid = await authService.verifyPassword(password, user.password_hash);
    if (!valid) {
      logAudit('auth.login_failed', user.username, { ip }, user.id);
      return res.status(401).json({ error: 'Ungültige Anmeldedaten' });
    }

    if (passkeys.istAktiv(user.id)) {
      return res.json({ zweiterFaktor: true, ...(await passkeys.beginneAnmeldung(user, req)) });
    }
    meldeAn(req, res, user);
  } catch (error) {
    console.error('Login error:', error.message);
    res.status(500).json({ error: 'Interner Serverfehler' });
  }
});

// POST /api/auth/login/zweiter — Passkey oder Notfallcode nach richtigem Passwort
router.post('/login/zweiter', async (req, res) => {
  try {
    const ip = clientIp(req);
    const { ticket, response, code } = req.body || {};
    const t = passkeys.ticket(ticket, 'anmeldung');
    const user = t && getDb().prepare('SELECT * FROM users WHERE id = ?').get(t.userId);
    if (!user) return res.status(401).json({ error: 'Anmeldung abgelaufen, bitte erneut mit Passwort beginnen', neu: true });

    const warten = sperrSekunden(ip, null);
    if (warten > 0) return res.status(429).json({ error: `Zu viele Fehlversuche. Bitte in ${wartezeitText(warten)} erneut versuchen.` });

    const ok = code ? passkeys.loeseCodeEin(user.id, code) : await passkeys.pruefePasskey(t, response);
    if (!ok) {
      merkeFehlversuch(ip, user.username);
      passkeys.zaehleVersuch(ticket);
      logAudit('auth.login_failed', user.username, { ip, zweiterFaktor: code ? 'code' : 'passkey' }, user.id);
      return res.status(401).json({ error: code ? 'Notfallcode ungültig' : 'Passkey nicht erkannt' });
    }
    passkeys.verbrauche(ticket);
    meldeAn(req, res, user, code ? 'code' : 'passkey');
  } catch (error) {
    console.error('Zweiter Faktor:', error.message);
    res.status(500).json({ error: 'Interner Serverfehler' });
  }
});

// ── Passkeys verwalten ──
// Jede Änderung verlangt das Passwort: eine gestohlene Sitzung allein soll keinen
// eigenen Passkey hinterlegen oder den zweiten Faktor abschalten können.
// Falsches Passwort ist 403, damit die Oberfläche nicht die Sitzung erneuert.
async function mitPasswort(req, res) {
  const user = getDb().prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (await authService.verifyPassword(String(req.body?.password || ''), user.password_hash)) return user;
  res.status(403).json({ error: 'Passwort ist falsch' });
  return null;
}

router.get('/passkeys', authenticateToken, (req, res) => {
  res.json({ passkeys: passkeys.liste(req.user.id), codes: passkeys.offeneCodes(req.user.id) });
});

router.post('/passkeys/start', authenticateToken, async (req, res) => {
  const user = await mitPasswort(req, res);
  if (!user) return;
  const start = await passkeys.beginneRegistrierung(user, req);
  if (!start) return res.status(400).json({ error: 'Passkeys funktionieren nur über HTTPS (dash-Adresse), nicht über eine IP' });
  res.json(start);
});

router.post('/passkeys/finish', authenticateToken, async (req, res) => {
  try {
    const { ticket, response, name } = req.body || {};
    const t = passkeys.ticket(ticket, 'registrierung');
    if (!t || t.userId !== req.user.id) return res.status(400).json({ error: 'Vorgang abgelaufen, bitte erneut starten' });
    passkeys.verbrauche(ticket);
    const ergebnis = await passkeys.schliesseRegistrierungAb(t, response, name);
    logAudit('auth.passkey_added', req.user.username, null, req.user.id);
    res.json(ergebnis);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

router.post('/passkeys/codes', authenticateToken, async (req, res) => {
  const user = await mitPasswort(req, res);
  if (!user) return;
  if (!passkeys.istAktiv(user.id)) return res.status(409).json({ error: 'Erst einen Passkey anlegen' });
  logAudit('auth.passkey_codes', user.username, null, user.id);
  res.json({ codes: passkeys.neueCodes(user.id) });
});

router.post('/passkeys/:id/entfernen', authenticateToken, async (req, res) => {
  const user = await mitPasswort(req, res);
  if (!user) return;
  if (!passkeys.entferne(user.id, req.params.id)) return res.status(404).json({ error: 'Passkey nicht gefunden' });
  logAudit('auth.passkey_removed', user.username, null, user.id);
  res.json({ ok: true });
});

// POST /api/auth/refresh
router.post('/refresh', (req, res) => {
  try {
    // Token im Anfragetext (Altbestand, Skripte) hat Vorrang vor dem Cookie.
    const ausText = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : null;
    const refreshToken = ausText || tokenAusCookie(req);
    if (!refreshToken) {
      return res.status(401).json({ error: 'Refresh token required' });
    }

    const tokenRecord = authService.validateRefreshToken(refreshToken);
    if (!tokenRecord) {
      return res.status(401).json({ error: 'Invalid or expired refresh token' });
    }

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(tokenRecord.user_id);
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Rotieren: altes Token in die Schonfrist schieben, neues ausgeben.
    authService.retireRefreshToken(refreshToken);
    const newRefreshToken = authService.generateRefreshToken();
    const sitzung = authService.storeRefreshToken(user.id, newRefreshToken, {
      sitzung: tokenRecord.sitzung, begonnen: tokenRecord.begonnen, geraet: req.headers['user-agent'], ip: clientIp(req),
    });
    const newAccessToken = authService.generateAccessToken(user, sitzung);

    setzeCookie(req, res, newRefreshToken);
    res.json({
      accessToken: newAccessToken,
      ...(istBrowser(req) ? {} : { refreshToken: newRefreshToken }),
      user: { id: user.id, username: user.username },
    });
  } catch (error) {
    console.error('Token refresh error:', error.message);
    res.status(500).json({ error: 'Interner Serverfehler' });
  }
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  const ausText = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : null;
  for (const token of [ausText, tokenAusCookie(req)]) {
    const sitzung = token && authService.revokeRefreshToken(token);
    if (sitzung) schliesseSitzung(sitzung);
  }
  loescheCookie(req, res);
  res.json({ ok: true });
});

// PUT /api/auth/password
router.put('/password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Aktuelles und neues Passwort erforderlich' });
    }
    if (newPassword.length < 12) {
      return res.status(400).json({ error: 'Passwort muss mindestens 12 Zeichen lang sein' });
    }

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

    const valid = await authService.verifyPassword(currentPassword, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Aktuelles Passwort ist falsch' });
    }

    const newHash = await authService.hashPassword(newPassword);
    // tokens_valid_after mitsetzen: sonst bleibt ein bereits ausgestelltes
    // Access-Token noch bis zu 24 Stunden gültig. Ein Passwortwechsel ist die
    // erste Reaktion auf einen Verdacht — er muss auch laufende Sitzungen
    // beenden, nicht nur die Refresh-Token.
    db.prepare("UPDATE users SET password_hash = ?, tokens_valid_after = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(newHash, user.id);
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('setup_completed', 'true')").run();

    // Revoke all refresh tokens - force re-login
    authService.revokeAllUserTokens(user.id);
    // Offene Terminals und Live-Verbindungen sofort trennen.
    schliesseSitzungen(user.id);

    logAudit('auth.password_change', req.user.username, null, req.user.id);
    loescheCookie(req, res);

    res.json({ ok: true, message: 'Passwort geändert. Bitte erneut anmelden.' });
  } catch (error) {
    console.error('Password change error:', error.message);
    res.status(500).json({ error: 'Interner Serverfehler' });
  }
});

// ── Angemeldete Geräte ──
router.get('/sessions', authenticateToken, (req, res) => {
  res.json(authService.listeSitzungen(req.user.id).map(s => ({ ...s, aktuell: s.id === req.user.sid })));
});

// Alle außer dem eigenen Gerät abmelden
router.post('/sessions/others', authenticateToken, (req, res) => {
  if (!req.user.sid) return res.status(409).json({ error: 'Bitte die Seite neu laden und erneut versuchen' });
  const beendet = authService.beendeAndereSitzungen(req.user.id, req.user.sid);
  beendet.forEach(schliesseSitzung);
  logAudit('auth.sessions_revoked', req.user.username, { anzahl: beendet.length }, req.user.id);
  res.json({ ok: true, beendet: beendet.length });
});

router.delete('/sessions/:id', authenticateToken, (req, res) => {
  if (!authService.beendeSitzungVon(req.user.id, req.params.id)) return res.status(404).json({ error: 'Sitzung nicht gefunden' });
  schliesseSitzung(req.params.id);
  logAudit('auth.sessions_revoked', req.user.username, { anzahl: 1 }, req.user.id);
  res.json({ ok: true });
});

// GET /api/auth/status
router.get('/status', authenticateToken, (req, res) => {
  const db = getDb();
  const setupCompleted = db.prepare("SELECT value FROM settings WHERE key = 'setup_completed'").get();
  res.json({
    authenticated: true,
    user: { id: req.user.id, username: req.user.username },
    setupCompleted: setupCompleted?.value === 'true',
  });
});

export default router;
