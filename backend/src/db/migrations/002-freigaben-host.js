/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Zeigt der Server `local` inzwischen per SSH woandershin, meinten die vorhandenen
// Freigaben trotzdem Dateien auf dem Rechner des Dashboards. Sie bleiben dort.
export const version = 2;
export const name = 'freigaben-host';

export function up(db) {
  db.prepare(`
    UPDATE shares SET server_id = '@host'
    WHERE server_id = 'local'
      AND EXISTS (SELECT 1 FROM servers WHERE id = 'local' AND COALESCE(ssh_host, '') != '')
  `).run();
}
