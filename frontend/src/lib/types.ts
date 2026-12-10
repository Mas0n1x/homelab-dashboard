/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
export interface SystemStats {
  cpu: {
    total: number
    user: number
    system: number
    idle: number
  }
  memory: {
    total: number
    used: number
    free: number
    percent: number
  }
  disk: DiskInfo[]
  network: NetworkInterface[]
  temperature: TempSensor[]
  uptime: string
  /** Teilabfragen, die diesmal ausfielen (z. B. ['fs']). Ein leeres Feld
   *  darunter bedeutet dann „nicht gemessen", nicht „null". */
  fehlend?: string[]
}

export interface DiskInfo {
  mountPoint: string
  device: string
  total: number
  used: number
  free: number
  percent: number
}

export interface NetworkInterface {
  interface: string
  rxBytes: number
  txBytes: number
  rxRate: number
  txRate: number
}

export interface TempSensor {
  label: string
  value: number
}

export interface Container {
  id: string
  shortId: string
  name: string
  image: string
  state: string
  status: string
  created: number
  ports: PortMapping[]
  project: string | null
  service: string | null
  labels: Record<string, string>
}

export interface PortMapping {
  private: number
  public: number | null
  type: string
}

export interface DockerInfo {
  containers: number
  containersRunning: number
  containersPaused: number
  containersStopped: number
  images: number
  dockerVersion: string
  os: string
  architecture: string
  memTotal: number
  cpus: number
}

export interface Service {
  id: string
  containerId?: string
  source: 'docker' | 'manual'
  serverId: string
  name: string
  icon: string
  url: string | null
  description: string
  category: string
  order: number
  state?: string
  status?: string
  image?: string
  project?: string
  uptime?: {
    uptime24h: number | null
    uptime7d: number | null
    avgResponseTime: number
  } | null
}

export interface Server {
  id: string
  name: string
  host: string
  is_local: number
  glances_url: string | null
  docker_socket: string | null
  docker_host: string | null
  ssh_host?: string | null
  ssh_port?: number | null
  ssh_user?: string | null
  ssh_key_path?: string | null
  provider?: string | null
  location?: string | null
  monthly_cost?: number | null
  currency?: string | null
  expires_at?: string | null
  tunnel_name?: string | null
  notes?: string | null
  status: string
  lastSeen: string | null
}

export interface MetricSample {
  cpu: number | null
  mem: number | null
  disk: number | null
  rx: number | null
  tx: number | null
  ts: string
}

export interface TunnelInfo {
  id: string
  name: string
  status: string
  connections: number
}

export interface ServiceStatusEntry {
  uptime24h: number | null
  uptime7d: number | null
  avgResponseTime: number
  current: boolean | null
  lastCheck: string | null
  timeline: { date: string; uptime: number | null; checks: number }[]
  /** Grund, falls sich der Dienst gerade nicht prüfen lässt (dann weder online noch offline). */
  unchecked?: string
  /** Läuft ein Wartungsfenster für den Server, ist „offline" geplant. */
  wartung?: { until: string; reason: string } | null
}

export interface PortfolioData {
  stats: {
    projects: number
    customers: number
    openRequests: number
    totalRevenue: number
    paidRevenue: number
    openRevenue: number
    overdueRevenue: number
  }
  activities: PortfolioActivity[]
  timestamp: string
}

export interface PortfolioActivity {
  id: number
  type: string
  description: string
  created_at: string
}

export interface PortfolioRequest {
  id: number
  name: string
  email: string
  project_type: string
  budget: string
  status: string
  created_at: string
  message?: string
}

export interface PortfolioInvoice {
  id: number
  invoice_number: string
  customer_name: string
  amount: number
  total?: number
  status: string
  due_date: string
  created_at: string
}

export interface PortfolioCustomer {
  id: number
  name: string
  email: string
  company?: string
  phone?: string
  created_at: string
}

export interface Notification {
  id: string
  type: string
  title: string
  message: string
  timestamp: string
  read: boolean
}

export interface ContainerDetails {
  id: string
  shortId: string
  name: string
  image: string
  state: string
  running: boolean
  paused: boolean
  restarting: boolean
  pid: number
  exitCode: number
  startedAt: string
  finishedAt: string
  restartCount: number
  platform: string
  created: string
  ports: { container: string; host: string | null }[]
  mounts: { type: string; source: string; destination: string; mode: string; rw: boolean }[]
  env: string[]
  networks: string[]
  labels: Record<string, string>
}

export interface UptimeCheck {
  online: number
  response_time: number
  checked_at: string
}

export interface Favorite {
  service_id: string
  sort_order: number
}

export interface ContainerStats {
  id: string
  name: string
  cpu: number
  memUsage: number
  memLimit: number
  memPercent: number
}

export interface SpeedtestResult {
  id?: number
  download: number
  upload: number
  ping: number
  server: string
  tested_at?: string
}

export interface ComposeProject {
  name: string
  workingDir: string | null
  configFiles: string | null
  containers: {
    id: string
    name: string
    service: string
    state: string
    image: string
  }[]
}

export interface DiskUsage {
  containers: { id: string; name: string; size: number; rootFs: number; state: string }[]
  images: { id: string; repo: string; size: number; shared: number; unique: number }[]
  volumes: { name: string; size: number; refCount: number }[]
  buildCache: number
}

export interface AlertChannel {
  id: string
  type: 'discord' | 'telegram'
  name: string
  webhook_url: string
  enabled: boolean
  events: string[]
  created_at?: string
}

export interface ImageUpdate {
  containerId: string
  containerName: string
  image: string
  currentId: string
  latestId: string
  hasUpdate: boolean
}

// ─── Mail ───

export interface MailFolder {
  id: string
  name: string
  role: string | null
  parentId: string | null
  totalEmails: number
  unreadEmails: number
  sortOrder: number
}

export interface MailAddress {
  name: string | null
  email: string
}

export interface MailBodyPart {
  partId: string
  blobId: string
  type: string
}

export interface MailEmail {
  id: string
  threadId: string
  blobId: string
  mailboxIds: Record<string, boolean>
  from: MailAddress[]
  to: MailAddress[]
  cc: MailAddress[]
  bcc: MailAddress[]
  replyTo: MailAddress[]
  subject: string
  receivedAt: string
  sentAt: string
  preview: string
  size: number
  hasAttachment: boolean
  keywords: Record<string, boolean>
  htmlBody: MailBodyPart[]
  textBody: MailBodyPart[]
  attachments: MailAttachment[]
  bodyValues?: Record<string, { value: string; isEncodingProblem: boolean }>
}

export interface MailAttachment {
  partId: string
  blobId: string
  name: string | null
  type: string
  size: number
  cid: string | null
}

export interface MailAccount {
  name: string
  description: string
  emails: string[]
  type: string
}

export interface MailCredentials {
  email: string | null
  password: string | null
  accountId: string | null
}

// ─── Maintenance ───

export interface Process {
  pid: number
  name: string
  username: string
  cpuPercent: number
  memPercent: number
  memRss: number
  status: string
  numThreads: number
  cmdline: string
  nice: number
  ioRead: number
  ioWrite: number
}

export interface NetworkConfig {
  interfaces: NetworkInterfaceDetail[]
  publicIp: string | null
  publicIpv6: string | null
}

export interface NetworkInterfaceDetail {
  name: string
  isUp: boolean
  speed: number
  rxBytes: number
  txBytes: number
  rxRate: number
  txRate: number
}

export interface DiskHealthInfo {
  disks: DiskDetail[]
  io: DiskIO[]
}

export interface DiskDetail {
  mountPoint: string
  device: string
  fsType: string
  total: number
  used: number
  free: number
  percent: number
}

export interface DiskIO {
  name: string
  readBytes: number
  writeBytes: number
  readRate: number
  writeRate: number
}

export interface SystemdService {
  name: string
  status: string
  cpu: number
  mem: number
}

export interface UpdateStatus {
  available: boolean
  packages: { name: string; version: string }[]
  count?: number
  lastCheck: string | null
  error: string | null
}

// ─── Aufgaben-Tracker ───

export type TaskStatus = 'open' | 'doing' | 'done'
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'

export interface TaskSubtask {
  id: string
  task_id: string
  title: string
  done: number
  sort_order: number
  created_at: string
}

export interface Task {
  id: string
  title: string
  notes: string
  status: TaskStatus
  priority: TaskPriority
  project: string
  due_date: string | null
  sort_order: number
  completed_at: string | null
  created_at: string
  updated_at: string
  subtasks: TaskSubtask[]
  /** Geschätzter Aufwand in Minuten (Soll), null = keine Schätzung. */
  estimate_minutes: number | null
  /** Bereits erfasste Zeit in Sekunden (Ist), inkl. laufender Uhr. */
  tracked_seconds: number
  /** Läuft die Uhr gerade auf DIESER Aufgabe? */
  timer_running: boolean
}

export interface TaskInput {
  title: string
  notes?: string
  status?: TaskStatus
  priority?: TaskPriority
  project?: string
  dueDate?: string | null
  estimateMinutes?: number | null
}

// ─── Zeiterfassung & Abrechnung ───

export interface TimeEntry {
  id: string
  taskId: string | null
  taskTitle: string | null
  project: string
  description: string
  startedAt: string
  endedAt: string | null
  seconds: number
  running: boolean
  billable: boolean
  invoicedAt: string | null
  source: 'timer' | 'manual'
}

export interface BillingRate {
  project: string
  customer: string
  hourlyRate: number
  currency: string
  roundingMinutes: number
  notes: string
}

export interface TimeSummaryProject {
  project: string
  customer: string
  hourlyRate: number
  currency: string
  roundingMinutes: number
  seconds: number
  billableSeconds: number
  billedSeconds: number
  uninvoicedSeconds: number
  amount: number
  entries: number
}

export interface TimeSummary {
  from: string
  to: string
  totalSeconds: number
  totalAmount: number
  projects: TimeSummaryProject[]
  days: { date: string; seconds: number }[]
}

export interface BillingProfile {
  issuerName: string
  issuerAddress: string
  issuerEmail: string
  taxId: string
  vatRate: number
  smallBusiness: boolean
  paymentTermsDays: number
  invoicePrefix: string
  nextInvoiceNumber: number
}

export interface InvoicePosition {
  label: string
  hours: number
  hourlyRate: number
  amount: number
  entries: number
  dates: string[]
}

export interface InvoiceDraft {
  invoiceNumber: string
  issuedAt: string
  dueAt: string
  project: string
  customer: string
  currency: string
  period: { from: string; to: string }
  issuer: { name: string; address: string; email: string; taxId: string }
  positions: InvoicePosition[]
  totals: { net: number; vatRate: number; vat: number; gross: number }
  smallBusiness: boolean
  note: string
  entryIds: string[]
  committed: boolean
}

// ─── Status-Board ───

export interface StatusService extends ServiceStatusEntry {
  id: string
  name: string
  /** Prüfziel des Uptime-Checks (i. d. R. LAN-IP:Port). */
  url: string | null
  /** Adresse zum Anklicken — öffentlicher Hostname, sonst = url. */
  publicUrl?: string | null
  category: string
  icon?: string | null
  description?: string | null
  project?: string
  source: 'docker' | 'manual'
  state?: string
  /** Seit weniger als 24 Stunden bekannt — frisch deployt. */
  isNew: boolean
  /** Steht im Register, taucht auf dem Server aber nicht mehr auf. */
  vanished: boolean
  firstSeen?: string | null
}

export interface StatusGroup {
  server: { id: string; name: string; status: string }
  services: StatusService[]
  /** Letzte Erkennung liegt über 5 Minuten zurück — Daten womöglich veraltet. */
  stale: boolean
  lastDiscovery: string | null
}

// ─── Image-Updates, Platten-Prognose, Shop ───

export interface ImageUpdateEntry {
  containerId: string
  containerName: string
  project: string | null
  image: string
  state: string
  localDigest: string
  remoteDigest: string | null
  hasUpdate: boolean
  error: string | null
}

export interface ImageUpdateSummary {
  servers: { serverId: string; serverName: string; containers: ImageUpdateEntry[]; localBuilds: string[]; skipped: string | null }[]
  outdated: ImageUpdateEntry[]
  /** `localBuilds` = selbst gebaute Images, für die es nichts zu vergleichen gibt. */
  counts: { outdated: number; checked: number; failed: number; localBuilds: number }
  /** Registry-Limit erreicht — das Ergebnis ist dann unvollständig. */
  rateLimited: boolean
  checkedAt: string | null
  /** Noch kein Durchlauf seit dem Start. */
  pending: boolean
}

export interface DiskForecastServer {
  serverId: string
  serverName: string
  /** Einhängepunkt der Prognose; `null` = Summe aller Platten. */
  mountPoint?: string | null
  usedBytes: number | null
  totalBytes: number | null
  percent: number | null
  historyDays: number
  bytesPerDay: number | null
  /** `null` heißt bewusst „keine Aussage möglich" — siehe `reason`. */
  daysUntilFull: number | null
  fullAt: string | null
  /** Bestimmtheitsmaß der Regression, 0–1. */
  confidence: number | null
  trend: 'steigend' | 'fallend' | 'stabil' | 'unbekannt'
  reason?: string
  /** Tag der letzten großen Aufräumaktion — der Trend zählt erst ab da. */
  aufgeraeumtAm?: string | null
}

export interface DiskForecast {
  servers: DiskForecastServer[]
  windowDays: number
  minDays: number
}

export interface EtsyStatus {
  configured: boolean
  connected: boolean
  shopId: number | null
  shopName: string | null
  redirectUri: string | null
  scopes: string[]
}

export interface EtsyOrder {
  receiptId: number
  buyer: string
  total: number
  currency: string
  createdAt: string | null
  itemCount: number
  isShipped: boolean
  country: string | null
}

export interface EtsyOrders {
  connected: boolean
  shopId?: number
  shopName?: string | null
  openCount: number
  orders: EtsyOrder[]
  revenue30d?: number
  orders30d?: number
  currency?: string
  fetchedAt?: string
  error?: string
}

/** Ein Zu- oder Abgang auf der Flotte. */
export interface FleetChange {
  type: 'neu' | 'entfernt'
  id: string
  name: string
  server: string
  at: string
}

export interface StatusBoard {
  groups: StatusGroup[]
  summary: { up: number; down: number; maintenance?: number; unknown?: number; total: number; servers: number }
  generatedAt: string
}

// ─── Mail: Übersicht über alle Postfächer ───

export interface MailOverviewFolder {
  id: string
  name: string
  role: string | null
  unread: number
  total: number
}

export interface MailOverviewAccount {
  id: number
  email: string
  accountId: string | null
  displayName: string
  sortOrder: number
  folders: MailOverviewFolder[]
  unread: number
  total: number
  error: string | null
}

export interface MailOverview {
  accounts: MailOverviewAccount[]
  totalUnread: number
}

/** Mail aus dem Sammel-Eingang — trägt ihr Herkunfts-Konto mit. */
export interface UnifiedEmail {
  id: string
  threadId: string
  subject: string
  from: { name?: string | null; email: string }[]
  to: { name?: string | null; email: string }[]
  receivedAt: string
  preview: string
  keywords: Record<string, boolean>
  hasAttachment: boolean
  mailboxIds: Record<string, boolean>
  accountEmail: string
  accountId: string
  accountDisplayName: string
  mailboxId: string
}


// ── Alarme, Aufmerksamkeit, Langzeit-Metriken ──────────────────────────────

export type AttentionSeverity = 'critical' | 'warning' | 'info'

export interface AttentionItem {
  id: string
  severity: AttentionSeverity
  kind: string
  title: string
  detail: string
  href: string
  serverId: string | null
}

export interface AttentionBoard {
  status: 'ok' | 'warning' | 'critical'
  counts: Record<AttentionSeverity, number>
  items: AttentionItem[]
  generatedAt: string
}

export interface ActiveAlert {
  metric: 'cpu' | 'ram' | 'disk' | 'temp'
  label: string
  subject: string | null
  value: number
  limit: number
  since: string | null
}

export interface MaintenanceWindow {
  id: string
  serverId: string
  until: string
  reason: string
  createdAt?: string
}

export interface ServerAlertState {
  name: string
  alerts: ActiveAlert[]
  /** Wirksame „high"-Schwellen; null = Metrik für diesen Server abgeschaltet. */
  limits: { cpu: number | null; ram: number | null; disk: number | null; temp: number | null }
  maintenance: { id: string; until: string; reason: string } | null
}

export interface AlertOverview {
  servers: Record<string, ServerAlertState>
  maintenance: MaintenanceWindow[]
}

export type AlertOverrides = Record<string, Partial<Record<'cpu' | 'ram' | 'disk' | 'temp', number | null>>>

export interface MetricRangePoint {
  ts: string
  cpu: number | null
  mem: number | null
  disk: number | null
  rx: number | null
  tx: number | null
  temp: number | null
  cpuMax: number | null
  memMax: number | null
}

export type MetricRange = '1h' | '6h' | '24h' | '7d' | '30d' | '90d'

export interface MemoryTrend {
  serverId: string
  serverName: string
  days: number
  current: number | null
  slopePerDay: number | null
  r2: number | null
  daysUntilFull: number | null
  status: 'unbekannt' | 'stabil' | 'steigend' | 'fallend'
  series: { day: string; value: number }[]
}
