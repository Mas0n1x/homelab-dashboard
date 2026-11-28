/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { Router } from 'express';
import * as projekte from '../services/projekte.js';

const router = Router();
const sicher = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (/UNIQUE constraint/.test(error.message)) return res.status(409).json({ error: 'Ein Projekt mit diesem Namen gibt es schon' });
    res.status(500).json({ error: error.message });
  }
};
const oder404 = (res, wert) => (wert ? res.json(wert) : res.status(404).json({ error: 'Projekt nicht gefunden' }));

router.get('/', sicher(async (req, res) => res.json(await projekte.uebersicht())));
router.get('/namen', sicher((req, res) => res.json(projekte.alleProjekte().map(({ id, name, color }) => ({ id, name, color })))));
router.get('/compose', sicher((req, res) => res.json(projekte.composeAuswahl())));
router.get('/:id', sicher(async (req, res) => oder404(res, await projekte.details(req.params.id))));
router.get('/:id/fehler', sicher(async (req, res) => oder404(res, await projekte.fehler(req.params.id))));

const speichern = sicher((req, res) => {
  const { werte, fehler } = projekte.pruefeProjekt(req.body);
  if (fehler) return res.status(400).json({ error: fehler });
  const id = projekte.speichereProjekt(req.params.id, werte);
  oder404(res, id && { id });
});
router.post('/', speichern);
router.put('/:id', speichern);
router.delete('/:id', sicher((req, res) => { projekte.loescheProjekt(req.params.id); res.json({ ok: true }); }));

export default router;
