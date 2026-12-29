/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { useAuthStore } from '@/stores/authStore';
import { erneuereSitzung } from '@/lib/session';
import type {
  MetricSample, TunnelInfo,
  Task, TaskInput, TaskStatus, TaskSubtask,
  StatusBoard, FleetChange, TimeEntry, TimeSummary, BillingRate, BillingProfile, InvoiceDraft,
  ImageUpdateSummary, DiskForecast, EtsyStatus, EtsyOrders,
  MailOverview, UnifiedEmail,
  AttentionBoard, AlertOverview, AlertOverrides, MaintenanceWindow, MetricRange, MetricRangePoint, MemoryTrend,
} from './types';

const API_BASE = typeof window !== 'undefined'
  ? `${window.location.protocol}//${window.location.hostname}:${window.location.port}/api`
  : 'http://localhost:3001/api';

// Hier bedeutet 401 etwas anderes als ein abgelaufenes Zugriffs-Token.
const OHNE_ERNEUERUNG = /^\/auth\/(login|refresh|logout|password)/;

let isRefreshing = false;
let refreshPromise: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  const { setAccessToken, logout } = useAuthStore.getState();

  try {
    const res = await erneuereSitzung(API_BASE);

    if (res.ok) {
      const data = await res.json();
      setAccessToken(data.accessToken);
      if (data.user) {
        localStorage.setItem('user', JSON.stringify(data.user));
      }
      return true;
    }

    // Nur ein ausdrückliches „Token ungültig" beendet die Sitzung. Ein 500er
    // oder ein kurz nicht erreichbares Backend darf das NICHT — genau daran lag
    // das ständige Neuanmelden am Handy: jeder Funklochmoment flog raus.
    if (res.status === 401 || res.status === 403) {
      logout();
      window.location.href = '/login';
    }
    return false;
  } catch {
    // Netzfehler (Funkloch, WLAN-Wechsel, Backend startet neu): Anmeldung
    // behalten, der nächste Aufruf versucht es erneut.
    return false;
  }
}

async function fetchApi<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const { accessToken } = useAuthStore.getState();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(options?.headers as Record<string, string> || {}),
  };

  let res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });

  if (res.status === 401 && !OHNE_ERNEUERUNG.test(endpoint)) {
    if (!isRefreshing) {
      isRefreshing = true;
      refreshPromise = refreshAccessToken().finally(() => { isRefreshing = false; });
    }
    const success = await refreshPromise;
    if (success) {
      const newToken = useAuthStore.getState().accessToken;
      headers.Authorization = `Bearer ${newToken}`;
      res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
    }
  }

  if (!res.ok) {
    throw new Error(`API error: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

// Wie fetchApi, gibt aber die rohe Response zurück (kein throw), damit Aufrufer
// Status + Fehler-Body selbst auswerten können — inkl. automatischem 401-Refresh.
export async function authedFetch(endpoint: string, options?: RequestInit): Promise<Response> {
  const { accessToken } = useAuthStore.getState();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(options?.headers as Record<string, string> || {}),
  };

  let res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });

  if (res.status === 401 && !OHNE_ERNEUERUNG.test(endpoint)) {
    if (!isRefreshing) {
      isRefreshing = true;
      refreshPromise = refreshAccessToken().finally(() => { isRefreshing = false; });
    }
    const success = await refreshPromise;
    if (success) {
      headers.Authorization = `Bearer ${useAuthStore.getState().accessToken}`;
      res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
    }
  }

  return res;
}

// System
export const getSystemStats = () => fetchApi('/system/stats');
export const getCpu = () => fetchApi('/system/cpu');
export const getMemory = () => fetchApi('/system/memory');

// Docker — alle Aufrufe tragen serverId (Default: lokaler Server), damit
// Container-Aktionen auf dem korrekten Server (z. B. VPS) landen.
export const getDockerInfo = (serverId = 'local') => fetchApi(`/docker/info?serverId=${serverId}`);
export const getContainers = (serverId = 'local') => fetchApi(`/docker/containers?serverId=${serverId}`);
export const getContainerStats = (id: string, serverId = 'local') => fetchApi(`/docker/containers/${id}/stats?serverId=${serverId}`);
export const getContainerDetails = (id: string, serverId = 'local') => fetchApi(`/docker/containers/${id}/details?serverId=${serverId}`);
export const getContainerLogs = (id: string, tail = 100, serverId = 'local') => fetchApi<{ logs: string }>(`/docker/containers/${id}/logs?tail=${tail}&serverId=${serverId}`);
export const containerAction = (id: string, action: string, serverId = 'local') => fetchApi(`/docker/containers/${id}/${action}?serverId=${serverId}`, { method: 'POST' });
export const updateRestartPolicy = (id: string, policy: string, serverId = 'local') =>
  fetchApi(`/docker/containers/${id}/restart-policy?serverId=${serverId}`, { method: 'PUT', body: JSON.stringify({ policy }) });
export const getImages = (serverId = 'local') => fetchApi(`/docker/images?serverId=${serverId}`);
export const deleteImage = (id: string, force = false, serverId = 'local') => fetchApi(`/docker/images/${encodeURIComponent(id)}?force=${force}&serverId=${serverId}`, { method: 'DELETE' });
export const pruneImages = (serverId = 'local') => fetchApi(`/docker/images/prune?serverId=${serverId}`, { method: 'POST' });
export const getVolumes = (serverId = 'local') => fetchApi(`/docker/volumes?serverId=${serverId}`);
export const deleteVolume = (name: string, force = false, serverId = 'local') => fetchApi(`/docker/volumes/${name}?force=${force}&serverId=${serverId}`, { method: 'DELETE' });
export const pruneVolumes = (serverId = 'local') => fetchApi(`/docker/volumes/prune?serverId=${serverId}`, { method: 'POST' });
export const getNetworks = (serverId = 'local') => fetchApi(`/docker/networks?serverId=${serverId}`);
export const getPorts = (serverId = 'local') => fetchApi(`/docker/ports?serverId=${serverId}`);
export const systemPrune = (options: Record<string, boolean>, serverId = 'local') => fetchApi(`/docker/system/prune?serverId=${serverId}`, { method: 'POST', body: JSON.stringify(options) });

// Services
export const getServices = (serverId = 'local') => fetchApi(`/services?serverId=${serverId}`);
export const getManagedServices = (serverId = 'local') =>
  fetchApi<{ services: any[] }>(`/services?serverId=${serverId}&includeHidden=1`);
export const addService = (data: { name: string; url: string; icon?: string; description?: string; category?: string; serverId?: string }) =>
  fetchApi('/services', { method: 'POST', body: JSON.stringify(data) });
export const updateService = (id: string, data: Record<string, unknown>) =>
  fetchApi(`/services/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteService = (id: string) =>
  fetchApi(`/services/${id}`, { method: 'DELETE' });
export const updateServiceOverride = (serviceId: string, data: Record<string, unknown>) =>
  fetchApi(`/services/override/${serviceId}`, { method: 'PUT', body: JSON.stringify(data) });

// Servers
export const getServers = () => fetchApi('/servers');
export const addServer = (data: { name: string; host: string; glancesUrl?: string; dockerHost?: string; sshHost?: string; sshPort?: number; sshUser?: string; sshKeyPath?: string }) =>
  fetchApi('/servers', { method: 'POST', body: JSON.stringify(data) });
export const updateServer = (id: string, data: Record<string, unknown>) =>
  fetchApi(`/servers/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteServer = (id: string) =>
  fetchApi(`/servers/${id}`, { method: 'DELETE' });

// Metrik-Verlauf (Sparklines/Charts)
export const getMetrics = (serverId = 'local', minutes = 60) =>
  fetchApi<MetricSample[]>(`/metrics/${serverId}?minutes=${minutes}`);

export const getMetricsRange = (serverId: string, range: MetricRange) =>
  fetchApi<{ range: MetricRange; points: MetricRangePoint[] }>(`/metrics/${serverId}/range?range=${range}`);
export const getMemoryTrends = () => fetchApi<MemoryTrend[]>('/metrics/memory-trends');

// Aufmerksamkeit + Alarme
export const getAttention = () => fetchApi<AttentionBoard>('/status/attention');
export const getAlertOverview = () => fetchApi<AlertOverview>('/alerts/active');
export const getAlertOverrides = () => fetchApi<AlertOverrides>('/alerts/overrides');
export const setAlertOverrides = (data: AlertOverrides) =>
  fetchApi<AlertOverrides>('/alerts/overrides', { method: 'PUT', body: JSON.stringify(data) });
export const addMaintenanceWindow = (data: { serverId: string; minutes: number; reason?: string }) =>
  fetchApi<MaintenanceWindow>('/alerts/maintenance', { method: 'POST', body: JSON.stringify(data) });
export const removeMaintenanceWindow = (id: string) =>
  fetchApi(`/alerts/maintenance/${id}`, { method: 'DELETE' });
export const getVapidKey = () => fetchApi<{ publicKey: string }>('/alerts/vapid-key');
export const subscribePush = (data: { subscription: unknown; name?: string }) =>
  fetchApi<{ id: string; updated: boolean }>('/alerts/push/subscribe', { method: 'POST', body: JSON.stringify(data) });

// Cloudflare-Tunnel-Status
export const getTunnels = () => fetchApi<TunnelInfo[]>('/tunnels');

// Uptime
export const getUptimeSummary = (serverId = 'local') => fetchApi(`/uptime/summary?serverId=${serverId}`);
export const getUptimeHistory = (serviceId: string, hours = 24) => fetchApi(`/uptime/${serviceId}?hours=${hours}`);
export const getUptimeTimeline = (serviceId: string, days = 30) => fetchApi(`/uptime/timeline/${serviceId}?days=${days}`);

// Angemeldete Geräte
export interface Session { id: string; geraet: string | null; ip: string | null; begonnen: string | null; zuletzt: string | null; aktuell: boolean }
export const getSessions = () => fetchApi<Session[]>('/auth/sessions');
export const endSession = (id: string) => fetchApi(`/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const endOtherSessions = () => fetchApi('/auth/sessions/others', { method: 'POST' });

// Passkeys (zweiter Faktor). Eigener Weg, damit die Fehlertexte des Servers ankommen.
export interface Passkey { id: string; name: string; adresse: string; angelegt: string; genutzt: string | null }
async function mitMeldung<T>(endpoint: string, body?: unknown): Promise<T> {
  const res = await authedFetch(endpoint, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const daten = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(daten.error || `Fehler ${res.status}`);
  return daten as T;
}
export const getPasskeys = () => mitMeldung<{ passkeys: Passkey[]; codes: number }>('/auth/passkeys');
export const passkeyStart = (password: string) => mitMeldung<{ ticket: string; options: any }>('/auth/passkeys/start', { password });
export const passkeyFertig = (ticket: string, response: unknown, name: string) => mitMeldung<{ codes: string[] | null }>('/auth/passkeys/finish', { ticket, response, name });
export const passkeyCodes = (password: string) => mitMeldung<{ codes: string[] }>('/auth/passkeys/codes', { password });
export const passkeyEntfernen = (id: string, password: string) => mitMeldung(`/auth/passkeys/${encodeURIComponent(id)}/entfernen`, { password });

// Zustellung der Meldungen
export type DeliveryMode = 'dringend' | 'sofort' | 'gesammelt';
export interface AlertDelivery { quiet: { enabled: boolean; from: string; to: string }; digestAt: string; modes: Record<string, DeliveryMode> }
export const getAlertDelivery = () => fetchApi<AlertDelivery>('/alerts/delivery');
export const setAlertDelivery = (cfg: AlertDelivery) => fetchApi<AlertDelivery>('/alerts/delivery', { method: 'PUT', body: JSON.stringify(cfg) });

// Wöchentliches Aufräumen
export interface CleanupSchedule {
  enabled: boolean; weekday: number; time: string;
  letzter: { lauf: string; server: { name: string; ok: boolean; freigegeben: number; fehler?: string }[] } | null;
}
export const getCleanupSchedule = () => fetchApi<CleanupSchedule>('/docker/cleanup/schedule');
export const setCleanupSchedule = (p: Partial<CleanupSchedule>) => fetchApi<CleanupSchedule>('/docker/cleanup/schedule', { method: 'PUT', body: JSON.stringify(p) });

// SSH-Hostschlüssel
export interface HostKey {
  host: string; port: number; servers: string[]; keyType: string; fingerprint: string; firstSeen: string;
  pending: { fingerprint: string; keyType: string; since: string } | null;
}
export const getHostKeys = () => fetchApi<HostKey[]>('/servers/hostkeys');
export const acceptHostKey = (host: string, port: number, fingerprint: string) =>
  fetchApi('/servers/hostkeys/accept', { method: 'POST', body: JSON.stringify({ host, port, fingerprint }) });

// Portfolio
export const getPortfolioDashboard = () => fetchApi('/portfolio/dashboard');
export const getPortfolioRequests = () => fetchApi('/portfolio/requests');
export const getPortfolioInvoices = () => fetchApi('/portfolio/invoices');
export const getPortfolioCustomers = () => fetchApi('/portfolio/customers');
export const getPortfolioAppointments = () => fetchApi('/portfolio/appointments');
export const getNotifications = () => fetchApi('/portfolio/notifications');
export const markNotificationRead = (id: string) => fetchApi(`/portfolio/notifications/${id}/read`, { method: 'PUT' });
export const clearNotifications = () => fetchApi('/portfolio/notifications', { method: 'DELETE' });

// --- Proxmox (Cerberus) ---
export interface ProxmoxGast {
  typ: 'qemu' | 'lxc'; vmid: number; name: string; status: string;
  cpu: number; maxcpu: number; mem: number; maxmem: number; disk: number; maxdisk: number;
  uptime: number; vorlage: boolean; node: string;
}
export interface ProxmoxStatus {
  konfiguriert: boolean;
  version?: string;
  node?: {
    name: string; status: string; cpu: number; maxcpu: number; cpuModell: string;
    mem: number; maxmem: number; disk: number; maxdisk: number; swap: number; maxswap: number;
    uptime: number; last: number[]; kernel: string;
  };
  gaeste?: ProxmoxGast[];
  speicher?: { name: string; art: string; inhalt: string; status: string; disk: number; maxdisk: number }[];
}
export interface ProxmoxAufgabe {
  upid: string; art: string; vmid: string | null; benutzer: string;
  start: number; ende: number | null; status: string;
}
export interface ProxmoxSnapshot { name: string; beschreibung: string; zeit: number | null; eltern: string | null }

export const getProxmoxStatus = () => fetchApi<ProxmoxStatus>('/proxmox/status');
export const getProxmoxTasks = () => fetchApi<ProxmoxAufgabe[]>('/proxmox/tasks');
export const getProxmoxSnapshots = (typ: string, vmid: number) =>
  fetchApi<ProxmoxSnapshot[]>(`/proxmox/gast/${typ}/${vmid}/snapshots`);

// Mutationen: Fehlertext des Backends durchreichen statt nur „API error: 502".
async function proxmoxAnfrage(endpoint: string, methode: 'POST' | 'DELETE', body?: unknown): Promise<void> {
  const res = await authedFetch(endpoint, { method: methode, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) {
    const daten = await res.json().catch(() => ({}));
    throw new Error(daten.error || `Fehler ${res.status}`);
  }
}
export const proxmoxGastAktion = (typ: string, vmid: number, aktion: string) =>
  proxmoxAnfrage(`/proxmox/gast/${typ}/${vmid}/${aktion}`, 'POST');
export const proxmoxSnapshotErstellen = (typ: string, vmid: number, name: string, beschreibung: string) =>
  proxmoxAnfrage(`/proxmox/gast/${typ}/${vmid}/snapshots`, 'POST', { name, beschreibung });
export const proxmoxSnapshotRollback = (typ: string, vmid: number, name: string) =>
  proxmoxAnfrage(`/proxmox/gast/${typ}/${vmid}/snapshots/${encodeURIComponent(name)}/rollback`, 'POST');
export const proxmoxSnapshotLoeschen = (typ: string, vmid: number, name: string) =>
  proxmoxAnfrage(`/proxmox/gast/${typ}/${vmid}/snapshots/${encodeURIComponent(name)}`, 'DELETE');
export const proxmoxNodeAktion = (aktion: 'reboot' | 'shutdown') =>
  proxmoxAnfrage(`/proxmox/node/${aktion}`, 'POST', { bestaetigt: true });

// Business (SaleNet + Portfolio zusammengeführt, mit lokalem "erledigt")
export interface BusinessItem {
  ref: string;
  source: 'SaleNet' | 'Portfolio';
  kind: 'order' | 'contact' | 'request';
  title: string;
  sub: string;
  email?: string | null;
  message?: string | null;
  amount?: string | null;
  status: string;
  time: string;
  isNew: boolean;
}
export const getBusinessRequests = () =>
  fetchApi<{ items: BusinessItem[]; total: number; dismissedCount: number }>('/business/requests');
export const dismissBusinessRequest = (ref: string) =>
  fetchApi('/business/requests/dismiss', { method: 'POST', body: JSON.stringify({ ref }) });
export const restoreBusinessRequests = (ref?: string) =>
  fetchApi('/business/requests/restore', { method: 'POST', body: JSON.stringify(ref ? { ref } : {}) });

// Favorites
export const getFavorites = (serverId = 'local') => fetchApi(`/favorites?serverId=${serverId}`);
export const addFavorite = (serviceId: string, serverId = 'local') =>
  fetchApi('/favorites', { method: 'POST', body: JSON.stringify({ serviceId, serverId }) });
export const removeFavorite = (serviceId: string, serverId = 'local') =>
  fetchApi(`/favorites/${serviceId}?serverId=${serverId}`, { method: 'DELETE' });

// Speedtest
export const getSpeedtestLatest = () => fetchApi('/speedtest/latest');
export const getSpeedtestHistory = (limit = 50) => fetchApi(`/speedtest/history?limit=${limit}`);
export const runSpeedtest = () => fetchApi('/speedtest/run', { method: 'POST' });
export const getSpeedtestStatus = () => fetchApi<{ running: boolean }>('/speedtest/status');

// Docker Compose
export const getComposeProjects = (serverId = 'local') => fetchApi(`/docker/compose/projects?serverId=${serverId}`);
export const composeAction = (project: string, action: string, serverId = 'local') =>
  fetchApi(`/docker/compose/${encodeURIComponent(project)}/${action}?serverId=${serverId}`, { method: 'POST' });
export const getComposeFile = (project: string, serverId = 'local') =>
  fetchApi<{ content: string; path: string; workingDir: string; remote?: boolean }>(`/docker/compose/${encodeURIComponent(project)}/file?serverId=${serverId}`);
export const saveComposeFile = (project: string, content: string, serverId = 'local') =>
  fetchApi(`/docker/compose/${encodeURIComponent(project)}/file?serverId=${serverId}`, { method: 'PUT', body: JSON.stringify({ content }) });

// Docker Disk Usage
export type BackupStand = 'ok' | 'ueberfaellig' | 'fehlt' | 'fehler' | 'ohne-zeitplan' | 'ungesichert';
export interface BackupZentrale {
  dashboard: {
    status: BackupStand; letzte: string | null; letzteId: number | null; groesse: number | null; hinweis: string | null; botDatenbanken: number;
    test: { am: string; ok: boolean; detail: string; stand: string } | null;
    offsite: { aktiv: boolean; letzte: { am: string; ok: boolean; error?: string; dateien?: number; entfernt?: number } | null };
  };
  host: { status: BackupStand; letzte: string; mb: number | null; ziel: string | null } | null;
  proxmox: {
    konfiguriert: boolean; fehler?: string;
    gaeste: { vmid: number; name: string; typ: string; status: BackupStand; letzte: string | null; groesse: number | null; anzahl: number; ziel: string | null; zeitplan: string | null }[];
  };
}
export const getBackupZentrale = () => fetchApi<BackupZentrale>('/backup/zentrale');
export const testBackup = (id: number) => fetchApi<{ ok: boolean; detail: string }>(`/backup/${id}/test`, { method: 'POST' });

export const getDiskUsage = (serverId = 'local') => fetchApi(`/docker/disk-usage?serverId=${serverId}`);

export type CleanupKey = 'buildCache' | 'danglingImages' | 'unusedImages' | 'containers';
export interface CleanupGroup { count: number; size: number; items: { name: string; size: number }[] }
export type CleanupPreview = Record<CleanupKey, CleanupGroup>;
export interface CleanupResult { freigegeben: number; ergebnis: Record<string, { ok: boolean; freigegeben: number; error?: string }> }
export const getCleanupPreview = (serverId = 'local') => fetchApi<CleanupPreview>(`/docker/cleanup/preview?serverId=${serverId}`);
export const runCleanup = (auswahl: Partial<Record<CleanupKey, boolean>>, serverId = 'local') =>
  fetchApi<CleanupResult>(`/docker/cleanup?serverId=${serverId}`, { method: 'POST', body: JSON.stringify(auswahl) });

// Container Stats (batch)
export const getAllContainerStats = (serverId = 'local') => fetchApi(`/docker/stats/all?serverId=${serverId}`);

// Image Updates
export const checkImageUpdates = (serverId = 'local') => fetchApi(`/docker/updates/check?serverId=${serverId}`);
export interface UpdateErgebnis { success: boolean; newId: string; name: string; image: string; gesundheit: 'gesund' | 'laeuft' | 'gestoppt' }
// Update-Assistent: Image holen, austauschen, auf Start/Health-Check warten, sonst zurückrollen.
// Die Fehlermeldung des Servers bleibt erhalten („… alter Container wiederhergestellt").
export async function pullAndRecreate(containerId: string, serverId = 'local'): Promise<UpdateErgebnis> {
  const res = await authedFetch(`/docker/updates/pull/${containerId}?serverId=${serverId}`, { method: 'POST' });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error || `Fehler ${res.status}`);
  return body as UpdateErgebnis;
}

// Alerts
export const getAlertChannels = () => fetchApi('/alerts/channels');
export const addAlertChannel = (data: { type: string; name: string; webhookUrl: string; events: string[] }) =>
  fetchApi('/alerts/channels', { method: 'POST', body: JSON.stringify(data) });
export const updateAlertChannel = (id: string, data: Record<string, unknown>) =>
  fetchApi(`/alerts/channels/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteAlertChannel = (id: string) =>
  fetchApi(`/alerts/channels/${id}`, { method: 'DELETE' });
export const testAlertChannel = (id: string) =>
  fetchApi(`/alerts/channels/${id}/test`, { method: 'POST' });
export const getAlertHistory = (limit = 50) => fetchApi(`/alerts/history?limit=${limit}`);
export const getAlertThresholds = () => fetchApi<{ cpu: number; ram: number; disk: number; temp: number }>('/alerts/thresholds');
export const setAlertThresholds = (data: { cpu: number; ram: number; disk: number; temp: number }) =>
  fetchApi('/alerts/thresholds', { method: 'PUT', body: JSON.stringify(data) });

// Audit
export const getAuditLog = (limit = 50) => fetchApi(`/audit?limit=${limit}`);

// Backups
export const getBackups = (limit = 20) => fetchApi(`/backup?limit=${limit}`);
export const getBackupStatus = () => fetchApi<{ running: boolean; latest: any }>('/backup/status');
export const runBackup = (type = 'database') => fetchApi('/backup/run', { method: 'POST', body: JSON.stringify({ type }) });
export const deleteBackup = (id: number | string) => fetchApi(`/backup/${id}`, { method: 'DELETE' });
export type BackupSchedule = { enabled: boolean; type: 'database' | 'full'; intervalHours: number; retentionDays: number };
export const getBackupSchedule = () => fetchApi<BackupSchedule>('/backup/schedule');
export const setBackupSchedule = (cfg: Partial<BackupSchedule>) =>
  fetchApi<BackupSchedule>('/backup/schedule', { method: 'PUT', body: JSON.stringify(cfg) });
export const restoreBackup = (id: number | string) => fetchApi(`/backup/${id}/restore`, { method: 'POST' });
export type OffsiteConfig = { enabled: boolean; serverId: string; path: string };
export const getOffsiteConfig = () => fetchApi<OffsiteConfig>('/backup/offsite');
export const setOffsiteConfig = (cfg: OffsiteConfig) =>
  fetchApi<OffsiteConfig>('/backup/offsite', { method: 'PUT', body: JSON.stringify(cfg) });

// Backup-Datei herunterladen (Blob über authedFetch, damit der Bearer-Token mitgeht)
export async function downloadBackup(id: number | string): Promise<void> {
  const res = await authedFetch(`/backup/${id}/download`);
  if (!res.ok) throw new Error(`Download fehlgeschlagen: ${res.status}`);
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/);
  const filename = match ? match[1] : `backup-${id}`;
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

// Bookmarks
export const getBookmarks = () => fetchApi('/bookmarks');
export const addBookmark = (data: { name: string; url: string; icon?: string; category?: string }) =>
  fetchApi('/bookmarks', { method: 'POST', body: JSON.stringify(data) });
export const updateBookmark = (id: string, data: Record<string, unknown>) =>
  fetchApi(`/bookmarks/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteBookmark = (id: string) =>
  fetchApi(`/bookmarks/${id}`, { method: 'DELETE' });

// Zugänge (Seite „Zugänge") — siehe backend/src/routes/zugaenge.js
export interface Zugang { id: string; name: string; url: string; kategorie: string; beschreibung: string; benutzer: string }
export type ZugangEingabe = Omit<Zugang, 'id'>;
export const getZugaenge = () => fetchApi<Zugang[]>('/zugaenge');
// Fehlertext des Backends durchreichen, damit im Formular steht, was falsch ist.
async function zugangAnfrage(endpoint: string, methode: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<void> {
  const res = await authedFetch(endpoint, { method: methode, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) {
    const daten = await res.json().catch(() => ({}));
    throw new Error(daten.error || `Fehler ${res.status}`);
  }
}
export const addZugang = (data: ZugangEingabe) => zugangAnfrage('/zugaenge', 'POST', data);
export const updateZugang = (id: string, data: ZugangEingabe) => zugangAnfrage(`/zugaenge/${id}`, 'PUT', data);
export const deleteZugang = (id: string) => zugangAnfrage(`/zugaenge/${id}`, 'DELETE');

// Notes
export const getNotes = () => fetchApi('/notes');
export const addNote = (data: { title: string; content?: string; color?: string }) =>
  fetchApi('/notes', { method: 'POST', body: JSON.stringify(data) });
export const updateNote = (id: string, data: Record<string, unknown>) =>
  fetchApi(`/notes/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteNote = (id: string) =>
  fetchApi(`/notes/${id}`, { method: 'DELETE' });

// Calendar
export const getCalendarEvents = (month?: number, year?: number) =>
  fetchApi(`/calendar${month && year ? `?month=${month}&year=${year}` : ''}`);
export const addCalendarEvent = (data: { title: string; date: string; time?: string; description?: string; color?: string }) =>
  fetchApi('/calendar', { method: 'POST', body: JSON.stringify(data) });
export const updateCalendarEvent = (id: string, data: Record<string, unknown>) =>
  fetchApi(`/calendar/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteCalendarEvent = (id: string) =>
  fetchApi(`/calendar/${id}`, { method: 'DELETE' });

// Aufgaben-Tracker
export const getTasks = () => fetchApi<{ tasks: Task[]; projects: string[] }>('/tasks');
export const addTask = (data: TaskInput) =>
  fetchApi<Task>('/tasks', { method: 'POST', body: JSON.stringify(data) });
export const updateTask = (id: string, data: Partial<TaskInput> & { sortOrder?: number }) =>
  fetchApi<Task>(`/tasks/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteTask = (id: string) =>
  fetchApi<{ ok: boolean }>(`/tasks/${id}`, { method: 'DELETE' });
export const reorderTasks = (items: { id: string; status?: TaskStatus; sortOrder: number }[]) =>
  fetchApi<{ ok: boolean; updated: number }>('/tasks/reorder', { method: 'POST', body: JSON.stringify({ items }) });
export const clearDoneTasks = () =>
  fetchApi<{ ok: boolean; deleted: number }>('/tasks/clear-done', { method: 'POST' });
export const addSubtask = (taskId: string, title: string) =>
  fetchApi<TaskSubtask>(`/tasks/${taskId}/subtasks`, { method: 'POST', body: JSON.stringify({ title }) });
export const updateSubtask = (subId: string, data: { title?: string; done?: boolean }) =>
  fetchApi<TaskSubtask>(`/tasks/subtasks/${subId}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteSubtask = (subId: string) =>
  fetchApi<{ ok: boolean }>(`/tasks/subtasks/${subId}`, { method: 'DELETE' });

// Container Templates
export const getTemplates = () => fetchApi('/templates');
export const addTemplate = (data: Record<string, unknown>) =>
  fetchApi('/templates', { method: 'POST', body: JSON.stringify(data) });
export const deleteTemplate = (id: string) =>
  fetchApi(`/templates/${id}`, { method: 'DELETE' });
export const deployTemplate = (id: string, data: Record<string, unknown>) =>
  fetchApi(`/templates/${id}/deploy`, { method: 'POST', body: JSON.stringify(data) });

// Auth
export const changePassword = (currentPassword: string, newPassword: string) =>
  fetchApi('/auth/password', { method: 'PUT', body: JSON.stringify({ currentPassword, newPassword }) });

// ─── Mail ───

function mailHeaders(email?: string): Record<string, string> {
  if (!email) return {};
  return { 'X-Mail-Account': email };
}

// JMAP Session
export interface JmapSession {
  primaryAccounts?: Record<string, string>;
  accounts?: Record<string, unknown>;
  capabilities?: Record<string, unknown>;
  apiUrl?: string;
  uploadUrl?: string;
  downloadUrl?: string;
}

export const getMailSession = (email: string) =>
  fetchApi<JmapSession>('/mail/session', { headers: mailHeaders(email) });

// Generic JMAP proxy
export const jmapCall = (email: string, methodCalls: unknown[][]) =>
  fetchApi<{ methodResponses: unknown[][] }>('/mail/jmap', {
    method: 'POST',
    headers: mailHeaders(email),
    body: JSON.stringify({ methodCalls }),
  });

// Credentials
export const getMailCredentials = () => fetchApi<{ email: string | null; password: string | null; accountId: string | null }>('/mail/credentials');
export const saveMailCredentials = (email: string, password: string, accountId?: string | null) =>
  fetchApi('/mail/credentials', { method: 'POST', body: JSON.stringify({ email, password, accountId }) });
export const deleteMailCredentials = () =>
  fetchApi('/mail/credentials', { method: 'DELETE' });

// Upload attachment
export const uploadMailAttachment = async (email: string, accountId: string, file: File) => {
  const { accessToken } = useAuthStore.getState();
  const buffer = await file.arrayBuffer();
  return fetch(`${API_BASE}/mail/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      Authorization: `Bearer ${accessToken}`,
      'X-Mail-Account': email,
      'X-Mail-Account-Id': accountId,
    },
    body: buffer,
  }).then(r => r.json());
};

// Anhang herunterladen: ein normaler Link sendet weder Token noch Mail-Konto mit.
export async function downloadMailAttachment(email: string, accountId: string, blobId: string, name: string): Promise<void> {
  const res = await authedFetch(
    `/mail/download/${accountId}/${encodeURIComponent(blobId)}/${encodeURIComponent(name)}`,
    { headers: { 'X-Mail-Account': email } },
  );
  if (!res.ok) throw new Error(`Download fehlgeschlagen: ${res.status}`);
  const url = window.URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

// Multi-Account Management
export interface MailAccount {
  id: number;
  email: string;
  accountId: string | null;
  displayName: string | null;
  sortOrder: number;
  isActive: boolean;
  unreadCount?: number;
  provider?: 'jmap' | 'gmail';
}

export const getUserMailAccounts = () => fetchApi<MailAccount[]>('/mail/accounts');
export const addUserMailAccount = (data: { email: string; displayName?: string; provider?: 'jmap' | 'gmail'; password?: string }) =>
  fetchApi<MailAccount>('/mail/accounts', { method: 'POST', body: JSON.stringify(data) });
export const activateUserMailAccount = (id: number) =>
  fetchApi<{ ok: boolean; email: string }>(`/mail/accounts/${id}/activate`, { method: 'PUT' });
export const deleteUserMailAccount = (id: number) =>
  fetchApi<{ ok: boolean }>(`/mail/accounts/${id}`, { method: 'DELETE' });

// Admin (Stalwart Server Management)
export const getMailAccounts = () => fetchApi('/mail/admin/accounts');
export const createMailAccount = (data: { username: string; displayName?: string; domain?: string }) =>
  fetchApi('/mail/admin/accounts', { method: 'POST', body: JSON.stringify(data) });
export const deleteMailAccount = (username: string) =>
  fetchApi(`/mail/admin/accounts/${encodeURIComponent(username)}`, { method: 'DELETE' });
export const updateMailAccountPassword = (username: string, password: string) =>
  fetchApi(`/mail/admin/accounts/${encodeURIComponent(username)}/password`, { method: 'PUT', body: JSON.stringify({ password }) });
export const getMailDomains = () => fetchApi('/mail/admin/domains');
export const getMailDkim = (domain: string) => fetchApi(`/mail/admin/dkim/${encodeURIComponent(domain)}`);

// ─── Maintenance ───

import type { Process, NetworkConfig, DiskHealthInfo } from '@/lib/types';

export const getProcesses = (serverId: string) => fetchApi<Process[]>(`/maintenance/${serverId}/processes`);
export const getNetworkConfig = (serverId: string) => fetchApi<NetworkConfig>(`/maintenance/${serverId}/network`);
export const getDiskHealth = (serverId: string) => fetchApi<DiskHealthInfo>(`/maintenance/${serverId}/disk-health`);
export interface ServerSteuerung {
  pakete: { name: string; version: string }[];
  neustartNoetig: boolean;
  updateLaeuft: boolean;
  protokoll: string;
  dienste: { name: string; aktiv: string; unter: string; text: string }[];
}
export type SteuerungUebersicht = Record<string, { updates: number; neustartNoetig: boolean }>;
export const getSteuerungUebersicht = () => fetchApi<SteuerungUebersicht>('/servers/steuerung');
export const getSteuerung = (serverId: string) => fetchApi<ServerSteuerung>(`/servers/${serverId}/steuerung`);
export const serverNeustart = (serverId: string) => fetchApi(`/servers/${serverId}/neustart`, { method: 'POST' });
export const serverUpdates = (serverId: string) => fetchApi(`/servers/${serverId}/updates`, { method: 'POST' });
export const dienstAktion = (serverId: string, name: string, aktion: 'start' | 'stop' | 'restart') =>
  fetchApi(`/servers/${serverId}/dienste`, { method: 'POST', body: JSON.stringify({ name, aktion }) });

// ─── Discord-Bots (Steuerzentrale) ───
// Übersicht aller Bots (Portfolio, SaleNet) inkl. Status.
export const getBots = () => fetchApi<{ bots: BotOverviewEntry[] }>('/bots');

// Generischer, statusbewusster Aufruf an einen Bot (proxyt zur Bot-Runtime).
export async function botCall<T = any>(
  bot: string,
  path: string,
  options?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await authedFetch(`/bots/${bot}${path}`, options);
  const data = await res.json().catch(() => ({} as T));
  return { ok: res.ok, status: res.status, data: data as T };
}

export interface BotOverviewEntry {
  id: string;
  name: string;
  description: string;
  external?: boolean;
  status: {
    connected: boolean;
    guild?: { id: string; name: string; icon?: string | null } | null;
    memberCount?: number;
    uptime?: number;
    ping?: number;
    username?: string | null;
    avatar?: string | null;
    error?: string;
  } | null;
}

// ─── Status-Board ───
// EIN Aufruf für alle Server. Vorher lud die Statusseite pro Server zwei
// Endpunkte, von denen jeder eine frische Docker-Abfrage über SSH auslöste —
// daher die langen Wartezeiten.
export const getStatusBoard = (days = 30) =>
  fetchApi<StatusBoard>(`/status/board?days=${days}`);

/** Neu aufgetauchte und verschwundene Dienste der letzten Tage. */
export const getFleetChanges = (days = 7) =>
  fetchApi<{ changes: FleetChange[]; days: number }>(`/status/changes?days=${days}`);

// ─── Image-Updates über die ganze Flotte ───
// Liest das Ergebnis des 6-Stunden-Hintergrundlaufs. `refreshImageUpdates`
// stößt eine neue Prüfung an — die dauert, weil sie mit den Registries spricht.
export const getImageUpdateSummary = () =>
  fetchApi<ImageUpdateSummary>('/docker/updates/summary');

export const refreshImageUpdates = () =>
  fetchApi<ImageUpdateSummary>('/docker/updates/refresh', { method: 'POST' });

// ─── Füllstand-Prognose ───
export const getDiskForecast = (days = 30) =>
  fetchApi<DiskForecast>(`/metrics/disk-forecast?days=${days}`);

// ─── Etsy (PrintOasis3D) ───
export const getEtsyStatus = () => fetchApi<EtsyStatus>('/etsy/status');

export const getEtsyOrders = (refresh = false) =>
  fetchApi<EtsyOrders>(`/etsy/orders${refresh ? '?refresh=1' : ''}`);

export const connectEtsy = () =>
  fetchApi<{ url: string }>('/etsy/connect', { method: 'POST' });

export const disconnectEtsy = () =>
  fetchApi<{ ok: boolean }>('/etsy/disconnect', { method: 'POST' });

// ─── Zeiterfassung ───

export const getRunningTimer = () => fetchApi<TimeEntry | null>('/time/running');

export const startTimer = (data: { taskId?: string; project?: string; description?: string }) =>
  fetchApi<{ entry: TimeEntry; stopped: { id: string; seconds: number } | null }>('/time/start', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const stopTimer = () => fetchApi<TimeEntry | null>('/time/stop', { method: 'POST' });

export const getTimeEntries = (params: {
  from?: string; to?: string; project?: string; taskId?: string; uninvoiced?: boolean;
} = {}) => {
  const q = new URLSearchParams();
  if (params.from) q.set('from', params.from);
  if (params.to) q.set('to', params.to);
  if (params.project) q.set('project', params.project);
  if (params.taskId) q.set('taskId', params.taskId);
  if (params.uninvoiced) q.set('uninvoiced', '1');
  return fetchApi<TimeEntry[]>(`/time/entries?${q.toString()}`);
};

export const addTimeEntry = (data: {
  taskId?: string | null; project?: string; description?: string;
  startedAt: string; endedAt?: string; minutes?: number; billable?: boolean;
}) => fetchApi<TimeEntry>('/time/entries', { method: 'POST', body: JSON.stringify(data) });

export const updateTimeEntry = (id: string, data: Record<string, unknown>) =>
  fetchApi<TimeEntry>(`/time/entries/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const deleteTimeEntry = (id: string) =>
  fetchApi<{ ok: boolean }>(`/time/entries/${id}`, { method: 'DELETE' });

export const getTimeSummary = (from: string, to: string) =>
  fetchApi<TimeSummary>(`/time/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);

export const getBillingRates = () => fetchApi<BillingRate[]>('/time/rates');

export const setBillingRate = (project: string, data: Partial<BillingRate>) =>
  fetchApi<{ ok: boolean }>(`/time/rates/${encodeURIComponent(project)}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const deleteBillingRate = (project: string) =>
  fetchApi<{ ok: boolean }>(`/time/rates/${encodeURIComponent(project)}`, { method: 'DELETE' });

export const getBillingProfile = () => fetchApi<BillingProfile>('/time/profile');

export const setBillingProfile = (data: Partial<BillingProfile>) =>
  fetchApi<BillingProfile>('/time/profile', { method: 'PUT', body: JSON.stringify(data) });

export const buildInvoiceDraft = (data: {
  project: string; from: string; to: string; commit?: boolean; onlyUninvoiced?: boolean; note?: string;
}) => fetchApi<InvoiceDraft>('/time/invoice', { method: 'POST', body: JSON.stringify(data) });

export const revertInvoice = (entryIds: string[]) =>
  fetchApi<{ ok: boolean; reverted: number }>('/time/invoice/revert', {
    method: 'POST',
    body: JSON.stringify({ entryIds }),
  });

// ─── Mail: alle Postfächer auf einmal ───

export const getMailOverview = () => fetchApi<MailOverview>('/mail/overview');

export const getMailUnread = () =>
  fetchApi<{ total: number; accounts: { id: number; email: string; unread: number }[] }>('/mail/unread');

export const getUnifiedInbox = (limit = 40) =>
  fetchApi<{ emails: UnifiedEmail[] }>(`/mail/unified?limit=${limit}`);

// ─── Datei-Explorer ───

export interface FileEntry {
  name: string;
  type: 'file' | 'dir' | 'link';
  size: number;
  mtime: number | null;
}

export const listFiles = (serverId: string, path: string) =>
  fetchApi<{ path: string; entries: FileEntry[] }>(`/files/list?serverId=${serverId}&path=${encodeURIComponent(path)}`);

export const readFile = (serverId: string, path: string) =>
  fetchApi<{ path: string; binary: boolean; content?: string; size: number }>(`/files/read?serverId=${serverId}&path=${encodeURIComponent(path)}`);

export const writeFile = (serverId: string, path: string, content: string) =>
  fetchApi<{ ok: boolean; path: string }>('/files/write', { method: 'PUT', body: JSON.stringify({ serverId, path, content }) });

export const mkdirFile = (serverId: string, path: string, name: string) =>
  fetchApi<{ ok: boolean; path: string }>('/files/mkdir', { method: 'POST', body: JSON.stringify({ serverId, path, name }) });

export const deleteFile = (serverId: string, path: string, isDir: boolean) =>
  fetchApi<{ ok: boolean }>(`/files/delete?serverId=${serverId}&path=${encodeURIComponent(path)}&isDir=${isDir}`, { method: 'DELETE' });

// Download über authedFetch (Blob), damit der Bearer-Token mitgeht — analog downloadBackup.
export async function downloadFile(serverId: string, path: string): Promise<void> {
  const res = await authedFetch(`/files/download?serverId=${serverId}&path=${encodeURIComponent(path)}`);
  if (!res.ok) throw new Error(`Download fehlgeschlagen: ${res.status}`);
  const blob = await res.blob();
  const name = path.split('/').pop() || 'download';
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

// Upload als Roh-Body (wie uploadMailAttachment) — Dateiname geht über den Header.
export async function uploadFile(serverId: string, dirPath: string, file: File): Promise<{ ok: boolean; path: string; size: number }> {
  const { accessToken } = useAuthStore.getState();
  const buffer = await file.arrayBuffer();
  const res = await fetch(`${API_BASE}/files/upload?serverId=${serverId}&path=${encodeURIComponent(dirPath)}`, {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      Authorization: `Bearer ${accessToken}`,
      'X-File-Name': encodeURIComponent(file.name),
    },
    body: buffer,
  });
  if (!res.ok) throw new Error(`Upload fehlgeschlagen: ${res.status}`);
  return res.json();
}



// ─── Freigabelinks (Dateien > Teilen) ───

export interface ShareInfo {
  id: number; token: string; serverId: string; path: string; name: string; size: number | null;
  passwort: boolean; expiresAt: string | null; maxDownloads: number | null; downloads: number;
  createdAt: string; lastDownloadAt: string | null; status: 'aktiv' | 'beendet' | 'widerrufen';
}

export const createShare = (body: { serverId: string; path: string; expiresInHours: number | null; password?: string; maxDownloads?: number | null }) =>
  fetchApi<ShareInfo>('/shares', { method: 'POST', body: JSON.stringify(body) });

export const listShares = () => fetchApi<ShareInfo[]>('/shares');

export const revokeShare = (id: number) => fetchApi<{ ok: boolean }>(`/shares/${id}`, { method: 'DELETE' });

// Öffentlicher Link: Basis-URL der Freigabeseite. Im LAN/lokal steht der Hostname nicht öffentlich
// bereit, dann die öffentliche Dashboard-Adresse nehmen.
export function shareUrl(token: string): string {
  const { origin, hostname } = window.location;
  const intern = hostname === 'localhost' || /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.endsWith('.local');
  return `${intern ? 'https://dash.mas0n1x.site' : origin}/s/${token}`;
}

// Ein-Klick-Admin-Zugänge (Portfolio, SaleNet) — siehe backend/src/routes/sso.js
export interface SsoTarget { id: string; name: string; beschreibung: string; url: string; konfiguriert: boolean }
export const getSsoTargets = () => fetchApi<SsoTarget[]>('/sso/targets');
export const createSsoLink = (id: string) => fetchApi<{ url: string }>(`/sso/${id}`, { method: 'POST' });

// Pi-hole (Kachel „DNS-Schutz")
export interface PiholeStand {
  enabled: boolean;
  blocking?: boolean; pausedUntil?: string | null;
  total?: number; blocked?: number; percentBlocked?: number; cached?: number; forwarded?: number;
  uniqueDomains?: number; clientsActive?: number; gravity?: number;
  topBlocked?: { name: string; count: number }[];
  topClients?: { name: string; ip: string; count: number }[];
}
export const getPihole = (neu = false) => fetchApi<PiholeStand>(`/pihole${neu ? '?neu=1' : ''}`);
export const setPiholeBlocking = (enabled: boolean, minutes?: number) =>
  fetchApi<PiholeStand>('/pihole/blocking', { method: 'POST', body: JSON.stringify({ enabled, minutes }) });
