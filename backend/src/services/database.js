/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import Database from 'better-sqlite3';
import { initUptimeRollup, loescheRollupVor } from './uptimeRollup.js';
import { legeSchemaAn } from '../db/schema.js';
import { ausfuehren } from '../db/migrations/index.js';
import { purgeLegacyUptimeHistory, kuerzeRohdatenEinmalig } from '../db/einmalig.js';
import { existsSync } from 'fs';
import { readFile, rename } from 'fs/promises';

const DB_PATH = process.env.DB_PATH || '/app/data/dashboard.db';
const CONFIG_PATH = process.env.CONFIG_PATH || '/app/data/config.json';

let db;

// Rohmessungen 48 h, Stundenwerte 92 Tage (die Statusseite zeigt bis zu 90).
const ROHDATEN_STUNDEN = 48;
const STUNDENWERTE_TAGE = 92;

export function getDb() {
  if (!db) {
    throw new Error('Database not initialized');
  }
  return db;
}

export function initDatabase() {
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  // Standard sind magere 2 MB Seiten-Cache — fuer eine DB mit Verlaufstabellen
  // (uptime_checks, metrics_history) zu wenig, dann liest SQLite dieselben
  // Index-Seiten bei jeder Aggregat-Abfrage neu von der Platte. 32 MB kostet
  // auf dem Pi nichts und haelt die Statusseiten-Queries im RAM.
  db.pragma('cache_size = -32000');

  legeSchemaAn(db);
  ausfuehren(db);

  // Ensure local server exists
  const localServer = db.prepare('SELECT id FROM servers WHERE id = ?').get('local');
  if (!localServer) {
    const glancesUrl = process.env.GLANCES_URL || 'http://host.docker.internal:61208';
    db.prepare(
      'INSERT INTO servers (id, name, host, is_local, glances_url, docker_socket) VALUES (?, ?, ?, ?, ?, ?)'
    ).run('local', 'Raspberry Pi 5', '192.168.2.103', 1, glancesUrl, '/var/run/docker.sock');
  }

  // Migrate mail credentials to multi-account table
  migrateMailCredentials();

  purgeLegacyUptimeHistory(db);
  initUptimeRollup(db);
  // Aus den Rohdaten übernehmen, bevor diese gekürzt werden.
  if (!db.prepare('SELECT 1 FROM uptime_http LIMIT 1').get()) {
    db.exec('INSERT OR IGNORE INTO uptime_http (server_id, service_id) SELECT DISTINCT server_id, service_id FROM uptime_checks WHERE status_code > 0');
  }
  kuerzeRohdatenEinmalig(db);

  return db;
}

export async function migrateFromConfigJson() {
  if (!existsSync(CONFIG_PATH)) return;

  try {
    const data = await readFile(CONFIG_PATH, 'utf8');
    const config = JSON.parse(data);

    if (!config.services || config.services.length === 0) return;

    const insert = db.prepare(
      'INSERT OR IGNORE INTO manual_services (id, server_id, name, url, icon, description, category) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );

    const insertMany = db.transaction((services) => {
      for (const s of services) {
        insert.run(
          `migrated-${s.id}`,
          'local',
          s.name,
          s.url,
          s.icon || 'link',
          s.description || '',
          'Allgemein'
        );
      }
    });

    insertMany(config.services);
    await rename(CONFIG_PATH, CONFIG_PATH + '.migrated');
    console.log(`Migrated ${config.services.length} services from config.json to SQLite`);
  } catch (error) {
    console.error('Error migrating config.json:', error.message);
  }
}

export function migrateMailCredentials() {
  // Check if migration already ran
  const migrated = db.prepare("SELECT value FROM settings WHERE key = 'mail_migration_v1'").get();
  if (migrated?.value === 'true') return;

  console.log('Running mail credentials migration...');

  try {
    // Migrate existing credentials to new table
    const existing = db.prepare('SELECT * FROM mail_credentials').all();

    if (existing.length > 0) {
      const insert = db.prepare(`
        INSERT OR IGNORE INTO mail_accounts (user_id, email, password_encrypted, account_id, is_active, sort_order)
        VALUES (?, ?, ?, ?, 1, 0)
      `);

      db.transaction(() => {
        for (const cred of existing) {
          insert.run(cred.user_id, cred.email, cred.password_encrypted, cred.account_id);
        }
        // Mark migration complete
        db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('mail_migration_v1', 'true')").run();
      })();

      console.log(`✓ Migrated ${existing.length} mail account(s) to new schema`);
    } else {
      // No data to migrate, just mark as complete
      db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('mail_migration_v1', 'true')").run();
      console.log('✓ No mail accounts to migrate');
    }
  } catch (error) {
    console.error('Failed to migrate mail credentials:', error.message);
  }
}

// Verlauf begrenzen. 90 Tage reichen weit über die Fenster hinaus, aus denen die
// Alarme ihren Zustand lesen (höchstens 30 Tage); Audit-Einträge bleiben ein Jahr.
export function cleanupVerlaeufe({ alarmTage = 90, auditTage = 365 } = {}) {
  const alarme = db.prepare("DELETE FROM alert_history WHERE sent_at < datetime('now', ?)").run(`-${alarmTage} days`).changes;
  const audit = db.prepare("DELETE FROM audit_log WHERE created_at < datetime('now', ?)").run(`-${auditTage} days`).changes;
  if (alarme || audit) console.log(`Verlauf aufgeräumt: ${alarme} Alarme, ${audit} Audit-Einträge`);
  return { alarme, audit };
}

export function cleanupOldUptimeData() {
  const rohGrenze = new Date(Date.now() - ROHDATEN_STUNDEN * 3600 * 1000).toISOString();
  const result = db.prepare('DELETE FROM uptime_checks WHERE checked_at < ?').run(rohGrenze);
  loescheRollupVor(db, new Date(Date.now() - STUNDENWERTE_TAGE * 86400000).toISOString());
  if (result.changes > 0) {
    console.log(`Cleaned up ${result.changes} old uptime records`);
  }
  // Query-Planer-Statistiken frisch halten, damit die Aggregat-Abfragen der
  // Statusseite den richtigen Index waehlen (Kosten: vernachlaessigbar).
  try { db.pragma('optimize'); } catch { /* nicht kritisch */ }
}
