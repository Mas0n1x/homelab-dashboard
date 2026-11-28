/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { Router } from 'express';
import { posteingang, setzeZustand, leerePosteingangCache } from '../services/posteingang.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    if (req.query.neu === '1') leerePosteingangCache();
    res.json(await posteingang(req.user.id));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/zustand', (req, res) => {
  try {
    setzeZustand(req.body?.ref, req.body?.aktion, req.body?.bis);
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

export default router;
