/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Ausgangsschema und die älteren, idempotenten Spalten-Nachrüstungen.
// Alles Neue kommt als nummerierte Migration nach db/migrations/.

export function legeSchemaAn(db) {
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

  // Zentrale: Projekte, Buchungen, eigene Rechnungen.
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

}
