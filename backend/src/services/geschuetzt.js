/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Die eigenen Geheimnisse des Dashboards (.env mit allen Schlüsseln, SSH-Key auf
// alle Server, Datenbank) sind über Datei-Explorer und Freigaben tabu — auf jedem
// Server, denn derselbe Ordner ist auch per SSH erreichbar.
import path from 'path';

const TABU = /(^|\/)homelab-dashboard[^/]*\/(\.env(?!\.example)[^/]*|ssh|_data)(\/|$)|^\/app\/(ssh|data)(\/|$)/i;

export const istGeschuetzt = (pfad) => TABU.test(path.posix.normalize(`/${pfad || ''}`));

export function verlangeUngeschuetzt(pfad) {
  if (!istGeschuetzt(pfad)) return;
  const err = new Error('Hier liegen die Zugangsdaten des Dashboards. Dieser Bereich ist gesperrt.');
  err.statusCode = 403;
  throw err;
}
