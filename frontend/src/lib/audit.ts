/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import type { LucideIcon } from 'lucide-react';
import {
  LogIn, LogOut, KeyRound, ShieldAlert, Play, Square, RotateCw, Boxes,
  Plus, Pencil, Trash2, Server, HardDriveDownload, Bell, Activity,
} from 'lucide-react';

export interface FormattedAudit {
  label: string;      // Lesbare Aktion, z. B. "Anmeldung"
  detail?: string;    // Ziel/Zusatz (Container-Name, Nutzer …)
  Icon: LucideIcon;
  tint: string;       // Text-Farbklasse fürs Icon
  group: 'auth' | 'container' | 'service' | 'server' | 'backup' | 'alert' | 'system';
}

/** Filtert Platzhalter-Werte ("null"/"undefined") aus alten Datensätzen heraus. */
export function cleanAuditValue(v?: string | null): string | undefined {
  if (v == null) return undefined;
  let s = String(v).trim();
  if (!s || s === 'null' || s === 'undefined' || s === '{}') return undefined;
  // Einfache JSON-Details lesbar machen: {"url":"…"} → url: …
  if (s.startsWith('{') && s.endsWith('}')) {
    try {
      const obj = JSON.parse(s);
      const parts = Object.entries(obj)
        .filter(([, val]) => val != null && val !== '')
        .map(([k, val]) => `${k}: ${val}`);
      s = parts.join(' · ');
    } catch { /* roh lassen */ }
  }
  return s || undefined;
}

const MAP: Record<string, Omit<FormattedAudit, 'detail'>> = {
  'auth.login': { label: 'Anmeldung', Icon: LogIn, tint: 'text-indigo-400', group: 'auth' },
  'auth.logout': { label: 'Abmeldung', Icon: LogOut, tint: 'text-white/40', group: 'auth' },
  'auth.login.failed': { label: 'Fehlgeschlagene Anmeldung', Icon: ShieldAlert, tint: 'text-red-400', group: 'auth' },
  'auth.failed': { label: 'Fehlgeschlagene Anmeldung', Icon: ShieldAlert, tint: 'text-red-400', group: 'auth' },
  'auth.login_failed': { label: 'Fehlgeschlagene Anmeldung', Icon: ShieldAlert, tint: 'text-red-400', group: 'auth' },
  'auth.password_change': { label: 'Passwort geändert', Icon: KeyRound, tint: 'text-amber-400', group: 'auth' },
  'terminal.host': { label: 'Root-Shell geöffnet', Icon: ShieldAlert, tint: 'text-amber-400', group: 'server' },
  'ssh.hostkey_pinned': { label: 'SSH-Schlüssel gemerkt', Icon: KeyRound, tint: 'text-emerald-400', group: 'server' },
  'ssh.hostkey_mismatch': { label: 'SSH-Schlüssel geändert', Icon: ShieldAlert, tint: 'text-red-400', group: 'server' },
  'auth.passkey_added': { label: 'Passkey angelegt', Icon: KeyRound, tint: 'text-emerald-400', group: 'auth' },
  'auth.passkey_removed': { label: 'Passkey entfernt', Icon: KeyRound, tint: 'text-red-400', group: 'auth' },
  'auth.passkey_codes': { label: 'Neue Notfallcodes', Icon: KeyRound, tint: 'text-amber-400', group: 'auth' },
  'auth.sessions_revoked': { label: 'Geräte abgemeldet', Icon: LogOut, tint: 'text-amber-400', group: 'auth' },
  'money.add': { label: 'Buchung angelegt', Icon: Plus, tint: 'text-emerald-400', group: 'system' },
  'money.update': { label: 'Buchung geändert', Icon: Pencil, tint: 'text-white/60', group: 'system' },
  'money.delete': { label: 'Buchung gelöscht', Icon: Trash2, tint: 'text-amber-400', group: 'system' },
  'money.paid': { label: 'Rechnung als bezahlt markiert', Icon: Pencil, tint: 'text-emerald-400', group: 'system' },
  'money.settings': { label: 'Steuerrücklage geändert', Icon: Pencil, tint: 'text-white/60', group: 'system' },
  'project.add': { label: 'Projekt angelegt', Icon: Plus, tint: 'text-emerald-400', group: 'system' },
  'project.update': { label: 'Projekt geändert', Icon: Pencil, tint: 'text-white/60', group: 'system' },
  'project.delete': { label: 'Projekt gelöscht', Icon: Trash2, tint: 'text-amber-400', group: 'system' },
  'morning.settings': { label: 'Morgenbericht geändert', Icon: Pencil, tint: 'text-white/60', group: 'system' },
  'morning.send': { label: 'Morgenbericht verschickt', Icon: Bell, tint: 'text-sky-400', group: 'system' },
  'docker.cleanup_auto': { label: 'Automatisch aufgeräumt', Icon: Trash2, tint: 'text-emerald-400', group: 'container' },
  'docker.cleanup_schedule': { label: 'Aufräum-Zeitplan geändert', Icon: Pencil, tint: 'text-white/60', group: 'container' },
  'ssh.hostkey_accepted': { label: 'SSH-Schlüssel angenommen', Icon: KeyRound, tint: 'text-amber-400', group: 'server' },
  'terminal.container': { label: 'Container-Terminal geöffnet', Icon: Boxes, tint: 'text-amber-400', group: 'container' },
  'docker.cleanup': { label: 'Aufgeräumt', Icon: Trash2, tint: 'text-amber-400', group: 'container' },
  'docker.prune.images': { label: 'Images aufgeräumt', Icon: Trash2, tint: 'text-amber-400', group: 'container' },
  'docker.prune.volumes': { label: 'Volumes aufgeräumt', Icon: Trash2, tint: 'text-red-400', group: 'container' },
  'docker.prune.system': { label: 'Docker aufgeräumt', Icon: Trash2, tint: 'text-amber-400', group: 'container' },
  'volume.delete': { label: 'Volume gelöscht', Icon: Trash2, tint: 'text-red-400', group: 'container' },
  'image.delete': { label: 'Image gelöscht', Icon: Trash2, tint: 'text-red-400', group: 'container' },
  'image.pull': { label: 'Image aktualisiert', Icon: HardDriveDownload, tint: 'text-cyan-400', group: 'container' },
  'compose.start': { label: 'Projekt gestartet', Icon: Play, tint: 'text-emerald-400', group: 'container' },
  'compose.stop': { label: 'Projekt gestoppt', Icon: Square, tint: 'text-amber-400', group: 'container' },
  'compose.restart': { label: 'Projekt neu gestartet', Icon: RotateCw, tint: 'text-cyan-400', group: 'container' },
  'api.post': { label: 'Aktion ausgeführt', Icon: Activity, tint: 'text-white/50', group: 'system' },
  'api.put': { label: 'Einstellung geändert', Icon: Pencil, tint: 'text-cyan-400', group: 'system' },
  'api.patch': { label: 'Einstellung geändert', Icon: Pencil, tint: 'text-cyan-400', group: 'system' },
  'api.delete': { label: 'Eintrag gelöscht', Icon: Trash2, tint: 'text-red-400', group: 'system' },
  'auth.password': { label: 'Passwort geändert', Icon: KeyRound, tint: 'text-amber-400', group: 'auth' },
  'container.start': { label: 'Container gestartet', Icon: Play, tint: 'text-emerald-400', group: 'container' },
  'container.stop': { label: 'Container gestoppt', Icon: Square, tint: 'text-amber-400', group: 'container' },
  'container.restart': { label: 'Container neu gestartet', Icon: RotateCw, tint: 'text-cyan-400', group: 'container' },
  'container.remove': { label: 'Container entfernt', Icon: Trash2, tint: 'text-red-400', group: 'container' },
  'service.add': { label: 'Dienst hinzugefügt', Icon: Plus, tint: 'text-emerald-400', group: 'service' },
  'service.update': { label: 'Dienst geändert', Icon: Pencil, tint: 'text-cyan-400', group: 'service' },
  'service.delete': { label: 'Dienst entfernt', Icon: Trash2, tint: 'text-red-400', group: 'service' },
  'server.reboot': { label: 'Server neu gestartet', Icon: RotateCw, tint: 'text-amber-400', group: 'server' },
  'server.updates': { label: 'System-Updates gestartet', Icon: RotateCw, tint: 'text-cyan-400', group: 'server' },
  'service.start': { label: 'Dienst gestartet', Icon: Play, tint: 'text-emerald-400', group: 'server' },
  'service.stop': { label: 'Dienst gestoppt', Icon: Square, tint: 'text-amber-400', group: 'server' },
  'service.restart': { label: 'Dienst neu gestartet', Icon: RotateCw, tint: 'text-cyan-400', group: 'server' },
  'server.add': { label: 'Server hinzugefügt', Icon: Plus, tint: 'text-emerald-400', group: 'server' },
  'server.update': { label: 'Server geändert', Icon: Pencil, tint: 'text-cyan-400', group: 'server' },
  'server.delete': { label: 'Server entfernt', Icon: Trash2, tint: 'text-red-400', group: 'server' },
  'backup.run': { label: 'Backup erstellt', Icon: HardDriveDownload, tint: 'text-violet-400', group: 'backup' },
  'backup.restore': { label: 'Backup wiederhergestellt', Icon: HardDriveDownload, tint: 'text-amber-400', group: 'backup' },
};

const PREFIX: Record<string, Omit<FormattedAudit, 'detail'>> = {
  auth: { label: 'Konto-Aktion', Icon: KeyRound, tint: 'text-indigo-400', group: 'auth' },
  container: { label: 'Container-Aktion', Icon: Boxes, tint: 'text-cyan-400', group: 'container' },
  service: { label: 'Dienst-Aktion', Icon: Activity, tint: 'text-emerald-400', group: 'service' },
  server: { label: 'Server-Aktion', Icon: Server, tint: 'text-white/50', group: 'server' },
  backup: { label: 'Backup-Aktion', Icon: HardDriveDownload, tint: 'text-violet-400', group: 'backup' },
};

export function formatAudit(action: string, target?: string | null, details?: string | null): FormattedAudit {
  const act = (action || '').toLowerCase();
  const base = MAP[act] || PREFIX[act.split('.')[0]] || {
    label: action || 'Aktion', Icon: Activity, tint: 'text-white/50', group: 'system' as const,
  };
  const detail = cleanAuditValue(target) ?? cleanAuditValue(details);
  return { ...base, detail };
}

/** Für Alarm-Ereignisse (kind === 'alert') im Ereignis-Widget. */
export function alertMeta(): Pick<FormattedAudit, 'Icon' | 'tint'> {
  return { Icon: Bell, tint: 'text-amber-400' };
}
