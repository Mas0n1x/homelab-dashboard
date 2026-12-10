/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Einmalige Bereinigungen alter Datenbestände (jeweils per settings-Flag geschützt).

// Rohmessungen 48 Stunden (ältere Zeiträume liefern die Stundenwerte).
const ROHDATEN_STUNDEN = 48;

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
export function purgeLegacyUptimeHistory(db) {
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
export function kuerzeRohdatenEinmalig(db) {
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
