/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Nummerierte Schema-Migrationen. Jede läuft genau einmal (Tabelle schema_migrations)
// und in einer Transaktion. Neue Migrationen hier unten anhängen, nie ändern.
import * as m001 from './001-login-sperre.js';
import * as m002 from './002-freigaben-host.js';
import * as m003 from './003-passkeys.js';

const MIGRATIONEN = [m001, m002, m003];

export function ausfuehren(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT DEFAULT (datetime(\'now\')))');
  const erledigt = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));
  for (const m of MIGRATIONEN) {
    if (erledigt.has(m.version)) continue;
    db.transaction(() => {
      m.up(db);
      db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(m.version, m.name);
    })();
    console.log(`✓ Migration ${String(m.version).padStart(3, '0')} ${m.name}`);
  }
}
