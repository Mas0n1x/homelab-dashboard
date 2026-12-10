/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Fehlversuche beim Login, damit die Sperre einen Neustart übersteht.
export const version = 1;
export const name = 'login-sperre';

export function up(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS login_attempts (
      schluessel TEXT PRIMARY KEY,
      anzahl INTEGER NOT NULL DEFAULT 0,
      seit INTEGER NOT NULL,
      gesperrt_bis INTEGER NOT NULL DEFAULT 0
    ) WITHOUT ROWID;
  `);
}
