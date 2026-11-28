/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import Database from 'better-sqlite3';
import { initUptimeRollup, loescheRollupVor } from './uptimeRollup.js';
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

  db.exec(`
    CREATE TABLE IF NOT EXISTS servers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      host TEXT NOT NULL,
      is_local INTEGER DEFAULT 0,
      glances_url TEXT,
      docker_socket TEXT,
      docker_host TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS manual_services (
      id TEXT PRIMARY KEY,
      server_id TEXT REFERENCES servers(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      icon TEXT DEFAULT 'link',
      description TEXT DEFAULT '',
      category TEXT DEFAULT 'Extern',
      sort_order INTEGER DEFAULT 999,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS service_overrides (
      service_id TEXT NOT NULL,
      server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      name TEXT,
      icon TEXT,
      url TEXT,
      description TEXT,
      category TEXT,
      sort_order INTEGER,
      hidden INTEGER DEFAULT 0,
      PRIMARY KEY (service_id, server_id)
    );

    CREATE TABLE IF NOT EXISTS uptime_checks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_id TEXT NOT NULL,
      server_id TEXT NOT NULL,
      online INTEGER NOT NULL,
      response_time INTEGER DEFAULT 0,
      status_code INTEGER,
      checked_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_uptime_service_time ON uptime_checks(service_id, checked_at);
    CREATE INDEX IF NOT EXISTS idx_uptime_server_time ON uptime_checks(server_id, checked_at);

    -- Dienst-Register: merkt sich JEDEN je entdeckten Dienst mit erstem und
    -- letztem Sichtkontakt. Daraus weiß die Statusseite ohne Zutun, was frisch
    -- deployt ist ("Neu") und was vom Server verschwunden ist — und ab wann ein
    -- Dienst samt Historie endgültig aufgeräumt werden darf.
    CREATE TABLE IF NOT EXISTS service_registry (
      service_id TEXT NOT NULL,
      server_id TEXT NOT NULL,
      name TEXT,
      category TEXT,
      url TEXT,
      project TEXT,
      container_name TEXT,
      first_seen TEXT DEFAULT (datetime('now')),
      last_seen TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (service_id, server_id)
    );

    CREATE INDEX IF NOT EXISTS idx_service_registry_server ON service_registry(server_id, last_seen);

    CREATE TABLE IF NOT EXISTS metrics_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id TEXT NOT NULL,
      cpu REAL,
      mem REAL,
      disk REAL,
      rx REAL,
      tx REAL,
      ts TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_metrics_server_time ON metrics_history(server_id, ts);

    -- Tages-Zusammenfassung der Plattenbelegung, EINE Zeile je Server und Tag.
    -- metrics_history wird nach 48 Stunden aufgeräumt — daraus lässt sich keine
    -- Prognose rechnen, weil die normale Tagesschwankung den echten Trend
    -- überdeckt. Diese Tabelle bleibt ein Jahr stehen und kostet dabei fast
    -- nichts (4 Server × 365 Tage = 1460 Zeilen).
    CREATE TABLE IF NOT EXISTS disk_daily (
      server_id TEXT NOT NULL,
      day TEXT NOT NULL,
      used_bytes INTEGER,
      total_bytes INTEGER,
      percent REAL,
      samples INTEGER DEFAULT 1,
      updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (server_id, day)
    );

    CREATE INDEX IF NOT EXISTS idx_disk_daily_server ON disk_daily(server_id, day);

    -- Dasselbe je Einhängepunkt: in der Summe geht eine volle Einzelplatte unter.
    CREATE TABLE IF NOT EXISTS disk_mount_daily (
      server_id TEXT NOT NULL,
      mount TEXT NOT NULL,
      day TEXT NOT NULL,
      used_bytes INTEGER,
      total_bytes INTEGER,
      percent REAL,
      PRIMARY KEY (server_id, mount, day)
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS favorites (
      service_id TEXT NOT NULL,
      server_id TEXT NOT NULL DEFAULT 'local',
      sort_order INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (service_id, server_id)
    );

    CREATE TABLE IF NOT EXISTS speedtest_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      download REAL NOT NULL,
      upload REAL NOT NULL,
      ping REAL NOT NULL,
      server TEXT,
      tested_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS alert_channels (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      webhook_url TEXT NOT NULL,
      enabled INTEGER DEFAULT 1,
      events TEXT DEFAULT '["container_crash","service_offline","cpu_high"]',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS alert_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id TEXT,
      event_type TEXT NOT NULL,
      message TEXT NOT NULL,
      sent_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bookmarks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      icon TEXT DEFAULT 'link',
      category TEXT DEFAULT 'Allgemein',
      sort_order INTEGER DEFAULT 999,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Seite „Zugänge": Absprungziele zu allen Diensten. Bewusst ohne Passwortfeld,
    -- Passwörter gehören in den Passwort-Manager.
    CREATE TABLE IF NOT EXISTS zugaenge (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      kategorie TEXT NOT NULL DEFAULT 'Sonstiges',
      beschreibung TEXT DEFAULT '',
      benutzer TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 999,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT DEFAULT '',
      pinned INTEGER DEFAULT 0,
      color TEXT DEFAULT 'default',
      updated_at TEXT DEFAULT (datetime('now')),
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Aufgaben-Tracker (Todos mit Priorität, Fälligkeit, Projekt und Checkliste)
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      notes TEXT DEFAULT '',
      status TEXT DEFAULT 'open',
      priority TEXT DEFAULT 'medium',
      project TEXT DEFAULT '',
      due_date TEXT,
      sort_order INTEGER DEFAULT 0,
      completed_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_status_order ON tasks(status, sort_order);
    CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date);

    CREATE TABLE IF NOT EXISTS task_subtasks (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      done INTEGER DEFAULT 0,
      sort_order INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_task_subtasks_task ON task_subtasks(task_id);

    -- Zeiterfassung: ein Eintrag je Arbeitsabschnitt. Ein leeres ended_at heißt,
    -- die Uhr läuft gerade. Die Dauer wird beim Stoppen festgeschrieben, damit
    -- ein nachträglich korrigierter Eintrag nicht wieder überschrieben wird.
    CREATE TABLE IF NOT EXISTS time_entries (
      id TEXT PRIMARY KEY,
      task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
      project TEXT DEFAULT '',
      description TEXT DEFAULT '',
      started_at TEXT NOT NULL,
      ended_at TEXT,
      seconds INTEGER DEFAULT 0,
      billable INTEGER DEFAULT 1,
      invoiced_at TEXT,
      source TEXT DEFAULT 'timer',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_time_entries_start ON time_entries(started_at);
    CREATE INDEX IF NOT EXISTS idx_time_entries_task ON time_entries(task_id);
    CREATE INDEX IF NOT EXISTS idx_time_entries_project ON time_entries(project, started_at);
    -- Höchstens eine laufende Uhr — verhindert Doppelbuchungen, wenn der Timer
    -- auf zwei Geräten gleichzeitig gestartet wird. Als Ausdrucks-Index: laufende
    -- Zeilen tragen alle die 1 und kollidieren, beendete tragen NULL und sind in
    -- SQLite untereinander verschieden (ein WHERE-Index auf ended_at griffe nicht).
    CREATE UNIQUE INDEX IF NOT EXISTS idx_time_entries_running
      ON time_entries((CASE WHEN ended_at IS NULL THEN 1 END));

    -- Abrechnungs-Stammdaten je Projekt: Kunde, Stundensatz, Währung.
    CREATE TABLE IF NOT EXISTS billing_rates (
      project TEXT PRIMARY KEY,
      customer TEXT DEFAULT '',
      hourly_rate REAL DEFAULT 0,
      currency TEXT DEFAULT 'EUR',
      rounding_minutes INTEGER DEFAULT 0,
      notes TEXT DEFAULT '',
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      date TEXT NOT NULL,
      time TEXT,
      color TEXT DEFAULT 'indigo',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS container_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      image TEXT NOT NULL,
      ports TEXT DEFAULT '[]',
      env TEXT DEFAULT '[]',
      volumes TEXT DEFAULT '[]',
      restart_policy TEXT DEFAULT 'unless-stopped',
      category TEXT DEFAULT 'Allgemein',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_hash ON refresh_tokens(token_hash);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expiry ON refresh_tokens(expires_at);

    -- Mail: Credentials per dashboard user (DEPRECATED - use mail_accounts)
    CREATE TABLE IF NOT EXISTS mail_credentials (
      user_id INTEGER PRIMARY KEY,
      email TEXT NOT NULL,
      password_encrypted TEXT NOT NULL,
      account_id TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Mail: Multi-account support
    CREATE TABLE IF NOT EXISTS mail_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      password_encrypted TEXT NOT NULL,
      account_id TEXT,
      display_name TEXT,
      sort_order INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 0,
      added_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(user_id, email)
    );

    CREATE INDEX IF NOT EXISTS idx_mail_accounts_user ON mail_accounts(user_id);
    CREATE INDEX IF NOT EXISTS idx_mail_accounts_active ON mail_accounts(user_id, is_active);
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      target TEXT,
      details TEXT,
      user_id INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS backups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      status TEXT DEFAULT 'running',
      size INTEGER,
      path TEXT,
      error TEXT,
      started_at TEXT DEFAULT (datetime('now')),
      completed_at TEXT
    );
  `);

  // Business-Anfragen (SaleNet/Portfolio) lokal als "erledigt" markieren —
  // die Quell-DBs sind readonly bzw. extern, daher wird nur hier ausgeblendet.
  db.exec(`
    CREATE TABLE IF NOT EXISTS dismissed_requests (
      ref TEXT PRIMARY KEY,
      dismissed_at TEXT DEFAULT (datetime('now'))
    );
  `);

  // Zentrale: Projekte, Buchungen, eigene Rechnungen und der Zustand im Posteingang.
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      color TEXT DEFAULT '#6366f1',
      compose TEXT DEFAULT '[]',
      repos TEXT DEFAULT '[]',
      links TEXT DEFAULT '[]',
      sources TEXT DEFAULT '[]',
      sort_order INTEGER DEFAULT 999,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS money_entries (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      category TEXT DEFAULT 'Sonstiges',
      project_id TEXT,
      interval TEXT NOT NULL DEFAULT 'einmalig',
      date TEXT NOT NULL,
      end_date TEXT,
      notes TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS own_invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number TEXT NOT NULL,
      project TEXT DEFAULT '',
      customer TEXT DEFAULT '',
      gross_cents INTEGER NOT NULL,
      currency TEXT DEFAULT 'EUR',
      issued_at TEXT NOT NULL,
      due_at TEXT,
      paid_at TEXT,
      entry_ids TEXT DEFAULT '[]'
    );
    CREATE TABLE IF NOT EXISTS inbox_state (
      ref TEXT PRIMARY KEY,
      state TEXT NOT NULL,
      until TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);

  // Freigabelinks (Dateien > Teilen): öffentlicher Download per unratbarem Token.
  db.exec(`
    CREATE TABLE IF NOT EXISTS shares (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT UNIQUE NOT NULL,
      server_id TEXT NOT NULL,
      path TEXT NOT NULL,
      name TEXT NOT NULL,
      size INTEGER,
      password_hash TEXT,
      expires_at TEXT,
      max_downloads INTEGER,
      downloads INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      created_by INTEGER,
      last_download_at TEXT,
      revoked INTEGER DEFAULT 0
    );
  `);

  // Migration: SSH-Spalten für sicheren Remote-Docker-Zugriff (ohne offenen Port)
  const serverCols = db.prepare('PRAGMA table_info(servers)').all().map(c => c.name);
  const sshCols = [
    ['ssh_host', 'TEXT'],
    ['ssh_port', 'INTEGER'],
    ['ssh_user', 'TEXT'],
    ['ssh_key_path', 'TEXT'],
  ];
  for (const [col, type] of sshCols) {
    if (!serverCols.includes(col)) {
      db.exec(`ALTER TABLE servers ADD COLUMN ${col} ${type}`);
    }
  }

  // Migration: Betriebs-/Kosten-Metadaten je Server (Fleet-Betriebskarte)
  const metaCols = [
    ['provider', 'TEXT'],
    ['location', 'TEXT'],
    ['monthly_cost', 'REAL'],
    ['currency', 'TEXT'],
    ['expires_at', 'TEXT'],
    ['tunnel_name', 'TEXT'],
    ['notes', 'TEXT'],
  ];
  for (const [col, type] of metaCols) {
    if (!serverCols.includes(col)) {
      db.exec(`ALTER TABLE servers ADD COLUMN ${col} ${type}`);
    }
  }

  // Migration: Mail-Anbieter je Konto ('jmap' = Stalwart, 'gmail' = IMAP/SMTP-Adapter)
  const mailAccCols = db.prepare('PRAGMA table_info(mail_accounts)').all().map(c => c.name);
  if (!mailAccCols.includes('provider')) {
    db.exec("ALTER TABLE mail_accounts ADD COLUMN provider TEXT DEFAULT 'jmap'");
  }

  // Migration: geschätzter Aufwand je Aufgabe (Soll/Ist-Vergleich der Zeiterfassung)
  const taskCols = db.prepare('PRAGMA table_info(tasks)').all().map(c => c.name);
  if (!taskCols.includes('estimate_minutes')) {
    db.exec('ALTER TABLE tasks ADD COLUMN estimate_minutes INTEGER');
  }

  // Migration: Stichzeit, ab der Access-Token eines Benutzers gültig sind.
  // Ein Passwortwechsel widerrief bisher nur die Refresh-Token — ein bereits
  // gestohlenes Access-Token blieb volle 24 Stunden gültig. Beim Wechsel wird
  // dieser Wert hochgesetzt, die Middleware verwirft dann alles Ältere.
  const userCols = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
  if (!userCols.includes('tokens_valid_after')) {
    db.exec('ALTER TABLE users ADD COLUMN tokens_valid_after TEXT');
  }

  // Angaben zum angemeldeten Gerät. Altbestand: jedes Token ist eine eigene Sitzung.
  const tokenCols = db.prepare('PRAGMA table_info(refresh_tokens)').all().map(c => c.name);
  for (const col of ['sitzung', 'geraet', 'ip', 'begonnen', 'zuletzt']) {
    if (!tokenCols.includes(col)) db.exec(`ALTER TABLE refresh_tokens ADD COLUMN ${col} TEXT`);
  }
  db.exec("UPDATE refresh_tokens SET sitzung = 'alt-' || id WHERE sitzung IS NULL");
  db.exec('CREATE INDEX IF NOT EXISTS idx_refresh_tokens_sitzung ON refresh_tokens(sitzung)');

  // Dienste, die sich gerade nicht prüfen lassen (weder online noch offline), und
  // zurückgehaltene Meldungen für Ruhezeit und Tagesübersicht.
  db.exec(`
    CREATE TABLE IF NOT EXISTS uptime_unchecked (
      server_id TEXT NOT NULL,
      service_id TEXT NOT NULL,
      reason TEXT,
      since TEXT NOT NULL,
      PRIMARY KEY (server_id, service_id)
    );
    -- Dienste, die je per HTTP geantwortet haben: schweigen sie, hängen sie.
    CREATE TABLE IF NOT EXISTS uptime_http (
      server_id TEXT NOT NULL,
      service_id TEXT NOT NULL,
      PRIMARY KEY (server_id, service_id)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS alert_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id TEXT NOT NULL,
      event_type TEXT,
      title TEXT NOT NULL,
      message TEXT,
      created_at TEXT NOT NULL,
      due_at TEXT NOT NULL
    );
  `);

  // Gemerkte SSH-Hostschlüssel (siehe sshHostKeys.js)
  db.exec(`
    CREATE TABLE IF NOT EXISTS ssh_host_keys (
      host TEXT NOT NULL,
      port INTEGER NOT NULL,
      key_type TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      first_seen TEXT NOT NULL,
      pending_fingerprint TEXT,
      pending_type TEXT,
      pending_since TEXT,
      PRIMARY KEY (host, port)
    )
  `);

  // Index für die Zustandsabfragen der Alarme (laufen alle 30 s je Server und Kanal).
  db.exec('CREATE INDEX IF NOT EXISTS idx_alert_history_state ON alert_history(channel_id, event_type, sent_at)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_alert_history_sent ON alert_history(sent_at)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at)');

  // Hinweise und Restore-Test je Backup
  const backupCols = db.prepare('PRAGMA table_info(backups)').all().map(c => c.name);
  for (const [col, type] of [['note', 'TEXT'], ['tested_at', 'TEXT'], ['test_ok', 'INTEGER'], ['test_detail', 'TEXT']]) {
    if (!backupCols.includes(col)) db.exec(`ALTER TABLE backups ADD COLUMN ${col} ${type}`);
  }

  // Einmalig: Kanäle, die Ausfälle melden sollen, bekommen den neuen Alarm
  // „Server nicht erreichbar" dazu — sonst bliebe er stumm.
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'alert_server_offline_v1'").get()) {
    for (const c of db.prepare('SELECT id, events FROM alert_channels').all()) {
      let events;
      try { events = JSON.parse(c.events || '[]'); } catch { continue; }
      if (!events.includes('server_offline') && (events.includes('service_offline') || events.includes('container_crash'))) {
        db.prepare('UPDATE alert_channels SET events = ? WHERE id = ?').run(JSON.stringify([...events, 'server_offline']), c.id);
      }
    }
    db.prepare("INSERT INTO settings (key, value) VALUES ('alert_server_offline_v1', 'true')").run();
  }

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

  purgeLegacyUptimeHistory();
  initUptimeRollup(db);
  // Aus den Rohdaten übernehmen, bevor diese gekürzt werden.
  if (!db.prepare('SELECT 1 FROM uptime_http LIMIT 1').get()) {
    db.exec('INSERT OR IGNORE INTO uptime_http (server_id, service_id) SELECT DISTINCT server_id, service_id FROM uptime_checks WHERE status_code > 0');
  }
  kuerzeRohdatenEinmalig();

  return db;
}

/**
 * Einmalige Bereinigung verwaister Uptime-Historie.
 *
 * Bis zur Umstellung auf die stabile Dienst-Kennung (`svc:<server>:<projekt>/<dienst>`)
 * lief die Historie unter der container-gebundenen Kennung `docker-<id>`. Diese
 * Zeilen gehoeren zu laengst geloeschten Containern, tauchen in keiner Ansicht
 * mehr auf und machten ~56 % der Tabelle aus (DB ~190 MB). Die frueher im
 * 30-s-Discovery-Job laufende Live-Migration suchte nach der *aktuellen*
 * Container-ID, lief damit ins Leere und scannte trotzdem bei jedem Durchlauf
 * die komplette Server-Partition — genau das waren die CPU-Spitzen.
 *
 * Ebenfalls weg: Historie von Servern, die es nicht mehr gibt (z. B. `masons-vps`).
 */
function purgeLegacyUptimeHistory() {
  const done = db.prepare("SELECT value FROM settings WHERE key = 'legacy_uptime_purge_v1'").get();
  if (done) return;

  try {
    const orphanChecks = db.prepare(
      'DELETE FROM uptime_checks WHERE service_id LIKE ? OR server_id NOT IN (SELECT id FROM servers)'
    ).run('docker-%');
    const orphanOverrides = db.prepare(
      'DELETE FROM service_overrides WHERE service_id LIKE ?'
    ).run('docker-%');
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('legacy_uptime_purge_v1', 'true')").run();

    console.log(`✓ Verwaiste Uptime-Historie entfernt: ${orphanChecks.changes} Pruefzeilen, ${orphanOverrides.changes} Overrides`);

    // Platz zurueckgeben und dem Query-Planer frische Statistiken geben — ohne
    // sqlite_stat1 waehlte er fuer die Aggregat-Abfragen den falschen Index.
    db.exec('VACUUM');
    db.exec('ANALYZE');
    console.log('✓ VACUUM + ANALYZE nach Bereinigung abgeschlossen');
  } catch (error) {
    console.error('Legacy-Uptime-Bereinigung fehlgeschlagen:', error.message);
  }
}

// Rohmessungen werden nur noch 48 Stunden gebraucht (ältere Zeiträume liefern die
// Stundenwerte). Einmalig den Altbestand entfernen und den Platz zurückgeben.
function kuerzeRohdatenEinmalig() {
  if (db.prepare("SELECT 1 FROM settings WHERE key = 'uptime_raw_48h_v1'").get()) return;
  try {
    const grenze = new Date(Date.now() - ROHDATEN_STUNDEN * 3600 * 1000).toISOString();
    const weg = db.prepare('DELETE FROM uptime_checks WHERE checked_at < ?').run(grenze).changes;
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('uptime_raw_48h_v1', 'true')").run();
    if (weg > 0) {
      db.exec('VACUUM');
      db.exec('ANALYZE');
      console.log(`✓ ${weg} alte Rohmessungen entfernt und Datenbank verkleinert`);
    }
  } catch (error) {
    console.error('Kürzen der Rohmessungen fehlgeschlagen:', error.message);
  }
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
