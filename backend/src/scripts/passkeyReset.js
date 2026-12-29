/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Letzter Ausweg, wenn Gerät und Notfallcodes weg sind: schaltet den zweiten Faktor ab.
//   docker exec homelab-backend node src/scripts/passkeyReset.js
import { initDatabase } from '../services/database.js';

const db = initDatabase();
const { changes } = db.prepare('DELETE FROM passkeys').run();
db.prepare('DELETE FROM passkey_codes').run();
console.log(`${changes} Passkey(s) entfernt. Anmeldung jetzt wieder nur mit Passwort.`);
db.close();
