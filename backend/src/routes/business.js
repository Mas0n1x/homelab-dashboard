/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { Router } from 'express';
import { sammleAnfragen } from '../services/anfragen.js';
import { getDb } from '../services/database.js';
import { logAudit } from '../services/audit.js';

const router = Router();

function dismissedSet() {
  const rows = getDb().prepare('SELECT ref FROM dismissed_requests').all();
  return new Set(rows.map(r => r.ref));
}

// Zusammengeführte Business-Anfragen (SaleNet + Portfolio), erledigte ausgeblendet.
router.get('/requests', async (req, res) => {
  try {
    const dismissed = dismissedSet();
    const items = await sammleAnfragen();

    const visible = items.filter(i => !dismissed.has(i.ref));
    visible.sort((a, b) =>
      new Date((b.time || '').replace(' ', 'T')).getTime() - new Date((a.time || '').replace(' ', 'T')).getTime());

    res.json({ items: visible, total: items.length, dismissedCount: dismissed.size });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load business requests', message: error.message });
  }
});

// Eine Anfrage als erledigt markieren (lokal ausblenden)
router.post('/requests/dismiss', (req, res) => {
  try {
    const { ref } = req.body || {};
    if (!ref) return res.status(400).json({ error: 'ref required' });
    getDb().prepare('INSERT OR IGNORE INTO dismissed_requests (ref) VALUES (?)').run(String(ref));
    logAudit('business.dismiss', String(ref), null, req.user?.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to dismiss request', message: error.message });
  }
});

// Ausgeblendete wieder einblenden (einzeln via ref, oder alle)
router.post('/requests/restore', (req, res) => {
  try {
    const { ref } = req.body || {};
    const db = getDb();
    if (ref) db.prepare('DELETE FROM dismissed_requests WHERE ref = ?').run(String(ref));
    else db.prepare('DELETE FROM dismissed_requests').run();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to restore requests', message: error.message });
  }
});

export default router;
