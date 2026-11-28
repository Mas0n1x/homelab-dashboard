/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { Router } from 'express';
import crypto from 'crypto';
import { getDb } from '../services/database.js';
import { jahresUebersicht, setGeldEinstellungen } from '../services/geld.js';
import { ortszeit } from '../services/ortszeit.js';

const router = Router();
const DATUM = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

router.get('/', async (req, res) => {
  try {
    const jetzt = Number(ortszeit().datum.slice(0, 4));
    const jahr = Math.min(jetzt, Math.max(2020, parseInt(req.query.jahr, 10) || jetzt));
    res.json(await jahresUebersicht(jahr));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

function pruefe(body) {
  const { type, title, amount, category, projectId, interval = 'einmalig', date, endDate, notes } = body || {};
  if (!['einnahme', 'ausgabe'].includes(type)) return { fehler: 'Art muss Einnahme oder Ausgabe sein' };
  if (!String(title || '').trim()) return { fehler: 'Bezeichnung erforderlich' };
  const cent = Math.round(Number(amount) * 100);
  if (!Number.isFinite(cent) || cent <= 0) return { fehler: 'Betrag muss größer als 0 sein' };
  if (!['einmalig', 'monatlich', 'jaehrlich'].includes(interval)) return { fehler: 'Unbekannter Rhythmus' };
  if (!DATUM.test(date || '')) return { fehler: 'Datum erforderlich' };
  if (endDate && (!DATUM.test(endDate) || endDate < date)) return { fehler: 'Enddatum liegt vor dem Beginn' };
  return {
    werte: [type, String(title).trim().slice(0, 200), cent, String(category || 'Sonstiges').trim().slice(0, 60),
      projectId || null, interval, date, interval === 'einmalig' ? null : endDate || null, String(notes || '').slice(0, 1000)],
  };
}

router.post('/buchungen', (req, res) => {
  const { werte, fehler } = pruefe(req.body);
  if (fehler) return res.status(400).json({ error: fehler });
  const id = crypto.randomUUID();
  getDb().prepare(`INSERT INTO money_entries (id, type, title, amount_cents, category, project_id, interval, date, end_date, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, ...werte);
  res.json({ id });
});

router.put('/buchungen/:id', (req, res) => {
  const { werte, fehler } = pruefe(req.body);
  if (fehler) return res.status(400).json({ error: fehler });
  const r = getDb().prepare(`UPDATE money_entries SET type = ?, title = ?, amount_cents = ?, category = ?, project_id = ?,
    interval = ?, date = ?, end_date = ?, notes = ? WHERE id = ?`).run(...werte, req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'Buchung nicht gefunden' });
  res.json({ ok: true });
});

router.delete('/buchungen/:id', (req, res) => {
  getDb().prepare('DELETE FROM money_entries WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// Nur Rechnungen aus der Zeiterfassung — Portfolio-Rechnungen werden dort gepflegt.
router.put('/rechnungen/:id/bezahlt', (req, res) => {
  const datum = req.body?.datum || ortszeit().datum;
  if (!DATUM.test(datum)) return res.status(400).json({ error: 'Datum ungültig' });
  const r = getDb().prepare('UPDATE own_invoices SET paid_at = ? WHERE id = ?').run(`${datum}T12:00:00.000Z`, Number(req.params.id));
  if (!r.changes) return res.status(404).json({ error: 'Rechnung nicht gefunden' });
  res.json({ ok: true });
});

router.put('/einstellungen', (req, res) => {
  try {
    res.json(setGeldEinstellungen(req.body || {}));
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

export default router;
