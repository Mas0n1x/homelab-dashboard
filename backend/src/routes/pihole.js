/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { Router } from 'express';
import { holeStand, setzeBlocken } from '../services/pihole.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    res.json(await holeStand(req.query.neu === '1'));
  } catch (error) {
    res.status(502).json({ error: error.message });
  }
});

// Blocken pausieren (minutes) oder wieder einschalten.
router.post('/blocking', async (req, res) => {
  try {
    const an = req.body?.enabled !== false;
    const stand = await setzeBlocken(an, req.body?.minutes);
    res.json(stand);
  } catch (error) {
    res.status(502).json({ error: error.message });
  }
});

export default router;
