/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Die Glances-URL kann Benutzer und Passwort enthalten. Der Browser bekommt statt
// des Passworts einen Platzhalter; kommt er beim Speichern zurück, bleibt das alte.
export const PLATZHALTER = '***';
const MUSTER = /^([a-z][a-z0-9+.-]*:\/\/[^/:@]*:)([^/]*)@(.*)$/i;

export function ohnePasswort(server) {
  if (!server?.glances_url) return server;
  return { ...server, glances_url: server.glances_url.replace(MUSTER, `$1${PLATZHALTER}@$3`) };
}

export function mitAltemPasswort(neu, alt) {
  const n = MUSTER.exec(neu || '');
  if (!n || n[2] !== PLATZHALTER) return neu;
  const a = MUSTER.exec(alt || '');
  return a ? `${n[1]}${a[2]}@${n[3]}` : neu;
}
