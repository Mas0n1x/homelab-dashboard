/*
 * Mas0n1x Portfolio
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Alle Rechte vorbehalten.
 */
const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, PermissionsBitField,
  ChannelType, Events, Partials, MessageFlags,
  ContainerBuilder, TextDisplayBuilder, SeparatorBuilder,
  SectionBuilder, ThumbnailBuilder, AuditLogEvent } = require('discord.js');
const crypto = require('crypto');

// ── Components V2 Flag ──────────────────────────────────────────
const CV2_FLAGS = MessageFlags.IsComponentsV2 || (1 << 15);

// ── Audit-Log-Metadaten: Aktion → Titel + Farbe ─────────────────
// Deckt praktisch jede administrative Server-Aktion ab. Aktionen mit
// eigenem, hübscherem Handler (Ban, Channel create/delete, Rollen/Timeout
// am Member) werden im Handler bewusst übersprungen (kein Doppel-Log).
const AUDIT_META = {
  [AuditLogEvent.GuildUpdate]:               { t: '⚙️ Server bearbeitet', c: 0x00d4ff },
  [AuditLogEvent.ChannelUpdate]:             { t: '✏️ Channel bearbeitet', c: 0x00d4ff },
  [AuditLogEvent.ChannelOverwriteCreate]:    { t: '🔐 Channel-Recht hinzugefügt', c: 0x00d4ff },
  [AuditLogEvent.ChannelOverwriteUpdate]:    { t: '🔐 Channel-Recht geändert', c: 0x00d4ff },
  [AuditLogEvent.ChannelOverwriteDelete]:    { t: '🔓 Channel-Recht entfernt', c: 0xffaa00 },
  [AuditLogEvent.MemberKick]:                { t: '👢 Gekickt', c: 0xffaa00 },
  [AuditLogEvent.MemberPrune]:               { t: '🧹 Inaktive entfernt (Prune)', c: 0xffaa00 },
  [AuditLogEvent.MemberMove]:                { t: '🔀 In Sprachkanal verschoben', c: 0x00d4ff },
  [AuditLogEvent.MemberDisconnect]:          { t: '🔌 Aus Sprachkanal getrennt', c: 0xffaa00 },
  [AuditLogEvent.BotAdd]:                    { t: '🤖 Bot hinzugefügt', c: 0x00ff88 },
  [AuditLogEvent.RoleCreate]:                { t: '➕ Rolle erstellt', c: 0x00ff88 },
  [AuditLogEvent.RoleUpdate]:                { t: '🎭 Rolle bearbeitet', c: 0x00d4ff },
  [AuditLogEvent.RoleDelete]:                { t: '🗑️ Rolle gelöscht', c: 0xff4444 },
  [AuditLogEvent.InviteCreate]:              { t: '📨 Einladung erstellt', c: 0x00ff88 },
  [AuditLogEvent.InviteUpdate]:              { t: '📨 Einladung geändert', c: 0x00d4ff },
  [AuditLogEvent.InviteDelete]:              { t: '📭 Einladung gelöscht', c: 0xff4444 },
  [AuditLogEvent.WebhookCreate]:             { t: '🪝 Webhook erstellt', c: 0x00ff88 },
  [AuditLogEvent.WebhookUpdate]:             { t: '🪝 Webhook geändert', c: 0x00d4ff },
  [AuditLogEvent.WebhookDelete]:             { t: '🪝 Webhook gelöscht', c: 0xff4444 },
  [AuditLogEvent.EmojiCreate]:               { t: '😀 Emoji erstellt', c: 0x00ff88 },
  [AuditLogEvent.EmojiUpdate]:               { t: '😀 Emoji geändert', c: 0x00d4ff },
  [AuditLogEvent.EmojiDelete]:               { t: '😀 Emoji gelöscht', c: 0xff4444 },
  [AuditLogEvent.MessageDelete]:             { t: '🗑️ Nachricht gelöscht (durch Mod)', c: 0xff4444 },
  [AuditLogEvent.MessageBulkDelete]:         { t: '🗑️ Nachrichten massenhaft gelöscht', c: 0xff4444 },
  [AuditLogEvent.MessagePin]:                { t: '📌 Nachricht angepinnt', c: 0x00d4ff },
  [AuditLogEvent.MessageUnpin]:              { t: '📌 Nachricht losgelöst', c: 0xffaa00 },
  [AuditLogEvent.IntegrationCreate]:         { t: '🔗 Integration hinzugefügt', c: 0x00ff88 },
  [AuditLogEvent.IntegrationUpdate]:         { t: '🔗 Integration geändert', c: 0x00d4ff },
  [AuditLogEvent.IntegrationDelete]:         { t: '🔗 Integration entfernt', c: 0xff4444 },
  [AuditLogEvent.StageInstanceCreate]:       { t: '🎤 Bühne gestartet', c: 0x00ff88 },
  [AuditLogEvent.StageInstanceUpdate]:       { t: '🎤 Bühne geändert', c: 0x00d4ff },
  [AuditLogEvent.StageInstanceDelete]:       { t: '🎤 Bühne beendet', c: 0xffaa00 },
  [AuditLogEvent.StickerCreate]:             { t: '🏷️ Sticker erstellt', c: 0x00ff88 },
  [AuditLogEvent.StickerUpdate]:             { t: '🏷️ Sticker geändert', c: 0x00d4ff },
  [AuditLogEvent.StickerDelete]:             { t: '🏷️ Sticker gelöscht', c: 0xff4444 },
  [AuditLogEvent.GuildScheduledEventCreate]: { t: '📅 Event erstellt', c: 0x00ff88 },
  [AuditLogEvent.GuildScheduledEventUpdate]: { t: '📅 Event geändert', c: 0x00d4ff },
  [AuditLogEvent.GuildScheduledEventDelete]: { t: '📅 Event gelöscht', c: 0xff4444 },
  [AuditLogEvent.ThreadCreate]:              { t: '🧵 Thread erstellt', c: 0x00ff88 },
  [AuditLogEvent.ThreadUpdate]:              { t: '🧵 Thread bearbeitet', c: 0x00d4ff },
  [AuditLogEvent.ThreadDelete]:              { t: '🧵 Thread gelöscht', c: 0xff4444 },
  [AuditLogEvent.ApplicationCommandPermissionUpdate]:      { t: '⌨️ Command-Rechte geändert', c: 0x00d4ff },
  [AuditLogEvent.AutoModerationRuleCreate]:                { t: '🛡️ AutoMod-Regel erstellt', c: 0x00ff88 },
  [AuditLogEvent.AutoModerationRuleUpdate]:                { t: '🛡️ AutoMod-Regel geändert', c: 0x00d4ff },
  [AuditLogEvent.AutoModerationRuleDelete]:                { t: '🛡️ AutoMod-Regel gelöscht', c: 0xff4444 },
  [AuditLogEvent.AutoModerationBlockMessage]:              { t: '🛡️ AutoMod: Nachricht blockiert', c: 0xffaa00 },
  [AuditLogEvent.AutoModerationFlagToChannel]:             { t: '🛡️ AutoMod: markiert', c: 0xffaa00 },
  [AuditLogEvent.AutoModerationUserCommunicationDisabled]: { t: '🛡️ AutoMod: Timeout gesetzt', c: 0xffaa00 },
};

// Schlüssel aus dem Audit-Log-"changes"-Array → lesbare deutsche Labels.
const KEY_LABELS = {
  name: 'Name', topic: 'Thema', nsfw: 'NSFW', rate_limit_per_user: 'Slowmode (Sek.)',
  bitrate: 'Bitrate', user_limit: 'Nutzerlimit', color: 'Farbe', hoist: 'Separat anzeigen',
  mentionable: 'Erwähnbar', position: 'Position', nick: 'Nickname', deaf: 'Server-taub',
  mute: 'Server-stumm', channel_id: 'Channel', parent_id: 'Kategorie', permissions: 'Berechtigungen',
  allow: 'Erlaubt', deny: 'Verweigert', region: 'Region', afk_channel_id: 'AFK-Channel',
  afk_timeout: 'AFK-Timeout', icon_hash: 'Server-Icon', splash_hash: 'Splash-Bild',
  owner_id: 'Inhaber', vanity_url_code: 'Vanity-URL', verification_level: 'Verifizierungsstufe',
  explicit_content_filter: 'Inhaltsfilter', default_message_notifications: 'Standard-Benachrichtigungen',
  mfa_level: 'MFA-Stufe', system_channel_id: 'System-Channel', code: 'Einladungscode',
  max_uses: 'Max. Nutzungen', uses: 'Nutzungen', max_age: 'Gültigkeit (Sek.)', temporary: 'Temporär',
  inviter_id: 'Ersteller', archived: 'Archiviert', locked: 'Gesperrt',
  auto_archive_duration: 'Auto-Archivierung (Min.)', application_id: 'Anwendung',
  avatar_hash: 'Avatar', description: 'Beschreibung', type: 'Typ', enabled: 'Aktiviert',
};

// Anzeige der Projekt-Zustände. completed/in_progress/planned kommen aus dem
// Portfolio-Admin, live/dev/building stammen aus der alten Notfallliste unten.
const PROJECT_STATUS = {
  completed:   { dot: '🟢', label: 'Aktiv' },
  in_progress: { dot: '🟡', label: 'In Arbeit' },
  planned:     { dot: '🔵', label: 'Geplant' },
  live:        { dot: '🟢', label: 'Live' },
  dev:         { dot: '🟡', label: 'In Entwicklung' },
  building:    { dot: '🔵', label: 'Im Aufbau' },
};

// Höchstzahl der Projekte insgesamt und je Nachricht (Discord erlaubt 40 Komponenten pro Nachricht).
const MAX_PROJECTS = 24;
const MAX_SINGLE_PROJECTS = 7; // einzeln gezeigte Einträge neben der LawNet-Familie

const DAY_MS = 24 * 60 * 60 * 1000;
const TRANSCRIPT_BYTES = 9.5 * 1024 * 1024; // Upload-Grenze ohne Server-Boost
const TICKET_REMINDER_TITLE = '⏳ Ist dein Anliegen erledigt?';
const DIGEST_STATUS = /^✅ .*(backup|sicherung|image-update)/i;

function digestLines(kind, items) {
  if (kind === 'github') {
    const repos = new Map();
    for (const p of items) {
      const r = repos.get(p.repo) || { commits: [], compare: null };
      r.commits.push(...p.commits);
      r.compare = p.compare || r.compare;
      repos.set(p.repo, r);
    }
    return [...repos].map(([repo, r]) => [
      `**${repo}** — ${r.commits.length} Commit${r.commits.length === 1 ? '' : 's'}`,
      ...r.commits.slice(-5).map(c => `• ${c.slice(0, 120)}`),
      ...(r.commits.length > 5 ? [`-# +${r.commits.length - 5} weitere${r.compare ? ` · [letzter Vergleich](${r.compare})` : ''}`] : []),
    ].join('\n'));
  }
  return items.map(p => {
    const title = String(p.title || 'Ohne Titel').replace(/[\[\]]/g, '').slice(0, 110);
    const text = p.url ? `[${title}](${p.url})` : title;
    return kind === 'status' ? `${text} · <t:${Math.floor(p.at / 1000)}:t>` : `• ${text}`;
  });
}

// Zeilen auf Embeds verteilen (Beschreibung höchstens 4096 Zeichen).
function digestPages(lines) {
  const pages = [''];
  for (const line of lines) {
    const part = line.slice(0, 3900);
    if (pages.at(-1) && pages.at(-1).length + part.length > 3900) pages.push('');
    pages[pages.length - 1] += `${pages.at(-1) ? '\n' : ''}${part}`;
  }
  return pages;
}

// Notfallliste: greift nur, wenn das Portfolio keine Projekte liefert.
// status: 'live' (grün), 'dev' (gelb), 'building' (blau). since/stack: Freitext.
// url + cta ergeben den Button rechts; ohne url wird er ausgegraut (Label = private).
const CURATED_PROJECTS = [
  {
    name: 'LawNet', status: 'live', since: '2024', stack: 'TypeScript · Node · MySQL',
    desc: 'CAD/MDT-Plattform für FiveM-Roleplay — Akten, Fahndung, Streifen und Personal in einem modularen „…Net"-Ökosystem.',
    note: 'Im Einsatz auf zwei Servern mit zusammen über 2.300 Spielern.',
    url: 'https://lawnet.sale', cta: 'Zum Shop',
  },
  {
    name: 'Jarvis', status: 'dev', since: '2025', stack: 'Python · Ollama · CUDA',
    desc: 'Lokaler KI-Sprachassistent im Iron-Man-Stil — Spracherkennung, Antwort und Stimme laufen komplett auf der eigenen Hardware.',
    note: 'Kein Cloud-Dienst im Spiel, der Fokus liegt auf niedriger Latenz.',
    url: null, private: 'Privat',
  },
  {
    name: 'Homelab Dashboard', status: 'live', since: 'Dez 2025', stack: 'Next.js · Express · Docker',
    desc: 'Kommandozentrale für meine Server: Monitoring, Docker-Steuerung, Terminal, Uptime und Discord-Bots an einer Stelle.',
    note: 'Läuft im eigenen Homelab und verwaltet mehrere Server.',
    url: 'https://github.com/Mas0n1x/homelab-dashboard', cta: 'Auf GitHub',
  },
  {
    name: 'Aurora', status: 'live', since: 'Juli 2026', stack: 'Go · SQLite · FTS5',
    desc: 'Selbst gehostete Cloud für kleine Hardware — Dateien, Notizen, Kalender und Kontakte in einem einzigen Container.',
    note: 'Braucht im Leerlauf rund 5 MB Arbeitsspeicher.',
    url: null, private: 'Privat',
  },
];

// ── Default Content ─────────────────────────────────────────────

const DEFAULT_RULES_SECTIONS = [
  {
    title: '§1 Allgemeines',
    rules: [
      'Dieser Server dient als offizielle Plattform für Support, Projektanfragen und den Austausch rund um Softwareentwicklung.',
      'Es gelten die offiziellen Discord [Nutzungsbedingungen](https://discord.com/terms) sowie die Discord [Community-Richtlinien](https://discord.com/guidelines).',
      'Unwissenheit über die Regeln schützt nicht vor Konsequenzen.',
      'Jeder Nutzer ist für sein eigenes Verhalten auf diesem Server verantwortlich.',
      'Das Serverteam behält sich das Recht vor, Regeln jederzeit anzupassen.',
    ]
  },
  {
    title: '§2 Verhalten & Respekt',
    rules: [
      'Behandle alle Mitglieder respektvoll – kein Mobbing, keine Diskriminierung, kein Hass.',
      'Provokationen, Beleidigungen oder absichtliche Störungen sind verboten.',
      'Diskriminierende oder beleidigende Inhalte werden nicht toleriert.',
      'Toxisches Verhalten, Trolling oder passiv-aggressives Auftreten ist unerwünscht.',
      'Respektiere die Meinungen anderer, auch wenn du anderer Ansicht bist.',
    ]
  },
  {
    title: '§3 Sprache & Inhalte',
    rules: [
      'Inhalte müssen jugendfreundlich und gesetzeskonform sein.',
      'Kein NSFW-/18+ Material, keine extremistischen oder illegalen Inhalte.',
      'Werbung oder Spam sind nur mit ausdrücklicher Erlaubnis der Serverleitung erlaubt.',
      'Keine Kettenbriefe, Pyramid-Schemes oder dubiose Angebote.',
      'Die Serversprache ist Deutsch und Englisch.',
    ]
  },
  {
    title: '§4 Sicherheit & Datenschutz',
    rules: [
      'Veröffentliche keine privaten Daten (eigene oder fremde) ohne Einverständnis.',
      'Betrug, Phishing oder das Teilen schadhafter Dateien ist strengstens untersagt.',
      'Screenshots oder Aufnahmen von privaten Gesprächen dürfen nur mit Erlaubnis geteilt werden.',
      'Teile niemals Passwörter, API-Keys oder andere sensible Daten in öffentlichen Kanälen.',
      'Melde verdächtige Accounts oder Nachrichten sofort dem Serverteam.',
    ]
  },
  {
    title: '§5 Kanäle & Themen',
    rules: [
      'Nutze die Kanäle nur für ihren vorgesehenen Zweck.',
      'Achte auf die Kanalbeschreibungen und halte dich an vorgegebene Themen.',
      'Spam, Flooding oder unnötiges Pingen anderer Nutzer ist zu unterlassen.',
      'Vermeide Off-Topic Diskussionen – nutze dafür den passenden Kanal.',
      'Keine übermäßige Verwendung von Caps-Lock, Emojis oder Stickern.',
    ]
  },
  {
    title: '§6 Support & Projekte',
    rules: [
      'Beschreibe dein Anliegen im Ticket so genau wie möglich, damit wir dir schnell helfen können.',
      'Hab Geduld – unser Team bearbeitet Anfragen so schnell wie möglich.',
      'Spam in DMs an Teammitglieder ist verboten. Nutze das Ticketsystem.',
      'Öffne pro Anliegen nur ein Ticket. Doppelte Tickets werden geschlossen.',
      'Lies dir die FAQ und bestehende Informationen durch, bevor du ein Ticket erstellst.',
      'Bezahlte Projekte unterliegen separaten Vereinbarungen und AGB.',
    ]
  },
  {
    title: '§7 Geistiges Eigentum',
    rules: [
      'Respektiere das geistige Eigentum anderer – kein Kopieren oder Weitergeben fremder Arbeiten.',
      'Teile keinen Code, Designs oder Dateien, die du nicht besitzt oder weitergeben darfst.',
      'Von uns erstellte Projekte unterliegen unseren Lizenzbedingungen.',
      'Bei Open-Source-Projekten sind die jeweiligen Lizenzen zu beachten.',
    ]
  },
  {
    title: '§8 Voice-Kanäle',
    rules: [
      'Kein Soundboard-Spam, Stimmverzerrer-Missbrauch oder absichtliche Störgeräusche.',
      'Respektiere laufende Gespräche und frag bevor du mitmachst.',
      'Streame keine urheberrechtlich geschützten Inhalte.',
    ]
  },
  {
    title: '§9 Team & Entscheidungen',
    rules: [
      'Den Anweisungen des Serverteams ist Folge zu leisten.',
      'Entscheidungen des Teams sind bindend und nicht öffentlich zu diskutieren.',
      'Bei Problemen kann jederzeit ein Teammitglied per Ticket kontaktiert werden.',
      'Impersonation von Teammitgliedern oder anderen Nutzern ist verboten.',
    ]
  },
  {
    title: '§10 Sanktionen',
    rules: [
      'Regelverstöße können zu Verwarnungen, Mutes, Kicks oder permanenten Bans führen.',
      'Die Art der Sanktion liegt im Ermessen des Serverteams.',
      'Wiederholte Verstöße führen zu einer dauerhaften Entfernung vom Server.',
      'Umgehung von Sanktionen (z.B. mit Alt-Accounts) führt zu einem permanenten Ban.',
      'Falsche Anschuldigungen gegenüber anderen Nutzern oder dem Team werden ebenfalls sanktioniert.',
    ]
  },
];

const DEFAULT_SERVICES = [
  {
    emoji: '💻',
    name: 'Web-Entwicklung',
    description: 'Moderne, responsive Websites und Web-Applikationen mit aktuellen Technologien und Best Practices. Von einfachen Landing Pages bis zu komplexen Web-Applikationen mit Admin-Dashboards und Kundenportalen.',
    features: '➜ Responsive Design für alle Geräte\n➜ SEO-Optimierung & Performance\n➜ Moderne Frameworks & sauberer Code\n➜ Admin-Dashboards & CMS-Integration',
    price: 'ab 499€',
    color: '#00ff88',
  },
  {
    emoji: '📱',
    name: 'App-Entwicklung',
    description: 'Native und Cross-Platform Apps mit intuitiver User Experience. Individuell entwickelte Anwendungen für Desktop und Mobile, zugeschnitten auf deine Bedürfnisse.',
    features: '➜ Cross-Platform Kompatibilität\n➜ Intuitive Benutzeroberfläche\n➜ Offline-Funktionalität\n➜ Push-Benachrichtigungen & Updates',
    price: 'ab 799€',
    color: '#00d4ff',
  },
  {
    emoji: '🤖',
    name: 'Discord Bots',
    description: 'Maßgeschneiderte Discord Bot Entwicklung für Moderation, Unterhaltung und Verwaltung. Von einfachen Utility-Bots bis zu komplexen Systemen mit Datenbank-Anbindung.',
    features: '➜ Moderation & Auto-Moderation\n➜ Ticket- & Supportsysteme\n➜ Custom Commands & Interaktionen\n➜ Dashboard & Web-Interface',
    price: 'ab 199€',
    color: '#a855f7',
  },
  {
    emoji: '⚙️',
    name: 'Backend-Systeme',
    description: 'Skalierbare APIs, Datenbanken und Server-Infrastruktur. Robuste Backend-Lösungen die zuverlässig und performant arbeiten.',
    features: '➜ REST & GraphQL APIs\n➜ Datenbank-Design & Optimierung\n➜ Docker & Server-Setup\n➜ Monitoring & Wartung',
    price: 'ab 599€',
    color: '#ffaa00',
  },
  {
    emoji: '🎨',
    name: 'Frontend-Systeme',
    description: 'Interaktive Benutzeroberflächen mit modernen Frameworks und sauberem Code. Pixel-perfektes Design mit flüssigen Animationen und optimaler User Experience.',
    features: '➜ Moderne UI/UX Design\n➜ Animationen & Micro-Interactions\n➜ Barrierefreiheit & Accessibility\n➜ Performance-Optimierung',
    price: 'ab 399€',
    color: '#00ff88',
  },
  {
    emoji: '🐧',
    name: 'Linux Server Setup',
    description: 'Professionelle Einrichtung und Konfiguration von Linux-Servern für Hosting, Gameserver und Entwicklungsumgebungen. Sicher, performant und auf deine Anforderungen zugeschnitten.',
    features: '➜ Server-Installation & Härtung\n➜ Docker & Container-Setup\n➜ Nginx, Apache & Reverse Proxy\n➜ Monitoring, Backups & Wartung',
    price: 'ab 149€',
    color: '#f97316',
  },
];

const DEFAULT_SOCIALS = {
  title: '🌐 Meine Kanäle',
  description: 'Alles von mir an einem Ort — Software, 3D-Druck und der direkte Draht.',
  links: [
    { emoji: '🌍', name: 'Portfolio & Anfragen', url: 'https://mas0n1x.online', description: 'Meine Arbeit, meine Leistungen und der Weg zu einer Projektanfrage.' },
    { emoji: '✨', name: 'Alle Links auf einen Blick', url: 'https://socials.mas0n1x.online', description: 'Meine Link-Seite — jeder Kanal von mir auf einer Seite.' },
    { emoji: '🛒', name: 'LawNet.Sale', url: 'https://lawnet.sale', description: 'Mein Shop für das LawNet-Ökosystem — inklusive Demo zum Ausprobieren.' },
    { emoji: '🖨️', name: 'PrintOasis3D', url: 'https://www.etsy.com/shop/PrintOasis3D', description: '3D-Druck auf Etsy: Simracing-Teile und Zubehör fürs Setup.' },
    { emoji: '🐙', name: 'GitHub', url: 'https://github.com/Mas0n1x', description: 'Code, Open Source und der Stand meiner Projekte.' },
    { emoji: '🏛️', name: 'LawNet Community', url: 'https://discord.gg/mM9szM84qt', description: 'Support, Updates und Austausch rund um LawNet.' },
    { emoji: '💬', name: 'Direktkontakt', url: 'https://discord.com/users/388425445793857559', description: 'Kurzer Draht zu mir auf Discord.' },
    { emoji: '📧', name: 'Geschäftlich', url: 'mailto:support@mas0n1x.online', description: 'Anfragen per E-Mail' },
  ]
};

const DEFAULT_TICKET_CATEGORIES = [
  { name: 'Allgemeine Frage', emoji: '❓', description: 'Allgemeine Fragen zum Server oder zu Services' },
  { name: 'Projektanfrage', emoji: '📩', description: 'Neue Projektanfrage oder Auftragsarbeit' },
  { name: 'Tech-Support', emoji: '🔧', description: 'Technische Hilfe bei bestehendem Projekt' },
  { name: 'Bug-Report', emoji: '🐛', description: 'Fehler in einem bestehenden Projekt melden' },
];

// ── Bot Class ───────────────────────────────────────────────────

class DiscordBot {
  constructor(dbHelpers) {
    this.client = null;
    this.dbGet = dbHelpers.dbGet;
    this.dbAll = dbHelpers.dbAll;
    this.dbRun = dbHelpers.dbRun;
    this.isConnected = false;
    this.startTime = null;
    this._serversInterval = null;
    // Altlast: hier lag das Admin-Passwort des Dashboards im Klartext.
    this.dbRun("DELETE FROM discord_config WHERE key IN ('homelab_user', 'homelab_password')");
    this._minecraftInterval = null;
  }

  // ── Config Helpers ──────────────────────────────────────────────

  getConfig(key) {
    const row = this.dbGet('SELECT value FROM discord_config WHERE key = ?', [key]);
    return row ? row.value : null;
  }

  setConfig(key, value) {
    const existing = this.dbGet('SELECT key FROM discord_config WHERE key = ?', [key]);
    if (existing) {
      this.dbRun("UPDATE discord_config SET value = ?, updated_at = datetime('now') WHERE key = ?", [value, key]);
    } else {
      this.dbRun('INSERT INTO discord_config (key, value) VALUES (?, ?)', [key, value]);
    }
  }

  getAllConfig() {
    const rows = this.dbAll('SELECT key, value FROM discord_config');
    const config = {};
    rows.forEach(row => { config[row.key] = row.value; });
    return config;
  }

  saveAllConfig(configObj) {
    for (const [key, value] of Object.entries(configObj)) {
      if (value !== undefined && value !== null) {
        this.setConfig(key, String(value));
      }
    }
  }

  // ── Logging ─────────────────────────────────────────────────────

  log(type, channelId, messageId, userId, details) {
    this.dbRun(
      'INSERT INTO discord_logs (type, channel_id, message_id, user_id, details) VALUES (?, ?, ?, ?, ?)',
      [type, channelId || null, messageId || null, userId || null, typeof details === 'object' ? JSON.stringify(details) : details || null]
    );
  }

  getLogs(limit = 50, offset = 0, type = null) {
    if (type) {
      return this.dbAll('SELECT * FROM discord_logs WHERE type = ? ORDER BY created_at DESC LIMIT ? OFFSET ?', [type, limit, offset]);
    }
    return this.dbAll('SELECT * FROM discord_logs ORDER BY created_at DESC LIMIT ? OFFSET ?', [limit, offset]);
  }

  clearLogs() {
    this.dbRun('DELETE FROM discord_logs');
  }

  // ── Bot Lifecycle ───────────────────────────────────────────────

  async start() {
    if (this.client) {
      await this.stop();
    }

    const token = process.env.DISCORD_BOT_TOKEN || this.getConfig('bot_token');
    if (!token) {
      throw new Error('Kein Bot-Token konfiguriert');
    }

    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildModeration,
      ],
      partials: [Partials.Message, Partials.Reaction, Partials.User, Partials.GuildMember],
      // Presence schon beim IDENTIFY leeren. Ein späteres setPresence allein
      // reicht nicht: Discord hält die zuletzt gesetzte Aktivität serverseitig
      // fest und zeigt sie beim Verbinden sofort wieder an ("Spielt Minecraft").
      presence: { activities: [], status: 'online' },
    });

    this._registerEvents();

    await this.client.login(token);
    this.isConnected = true;
    this.startTime = Date.now();
    this.log('system', null, null, null, { action: 'bot_started' });
    console.log('Discord Bot connected');
  }

  async stop() {
    if (this.client) {
      this._stopServersRefresh();
      this._stopMinecraftRefresh();
      this._stopHousekeeping();
      this.log('system', null, null, null, { action: 'bot_stopped' });
      await this.client.destroy();
      this.client = null;
      this.isConnected = false;
      this.startTime = null;
      console.log('Discord Bot disconnected');
    }
  }

  // Generischer Admin-Alert in den Anfragen-Channel (für Bewertungen, Nachrichten, ...)
  async sendAlert(title, description) {
    const channelId = this.getConfig('channel_requests');
    if (!this.client || !this.isConnected || !channelId) return;
    try {
      const channel = await this.client.channels.fetch(channelId);
      if (!channel) return;
      const embed = new EmbedBuilder()
        .setTitle(String(title || 'Benachrichtigung').substring(0, 256))
        .setColor(0x00ffaa)
        .setTimestamp();
      if (description) embed.setDescription(String(description).substring(0, 4096));
      await channel.send({ embeds: [embed] });
    } catch (e) {
      console.error('Discord sendAlert error:', e.message);
    }
  }

  getStatus() {
    if (!this.client || !this.isConnected) {
      return { connected: false, guild: null, memberCount: 0, uptime: 0, ping: 0 };
    }

    const guildId = this.getConfig('guild_id');
    const guild = guildId ? this.client.guilds.cache.get(guildId) : this.client.guilds.cache.first();
    const allGuilds = this.client.guilds.cache.map(g => ({ id: g.id, name: g.name }));

    return {
      connected: true,
      guild: guild ? { id: guild.id, name: guild.name, icon: guild.iconURL() } : null,
      memberCount: guild ? guild.memberCount : 0,
      uptime: this.startTime ? Date.now() - this.startTime : 0,
      ping: this.client.ws.ping,
      username: this.client.user?.tag || null,
      avatar: this.client.user?.displayAvatarURL() || null,
      availableGuilds: allGuilds,
    };
  }

  // ── Verzeichnis: Kanäle & Rollen für die Auswahllisten im Dashboard ──

  /** Der Server, auf dem der Bot arbeitet (guild_id, sonst der erste). */
  _resolveGuild() {
    if (!this.client || !this.isConnected) return null;
    const guildId = this.getConfig('guild_id');
    return (guildId ? this.client.guilds.cache.get(guildId) : this.client.guilds.cache.first()) || null;
  }

  /**
   * Alle Kanäle inkl. Kategorien — das Dashboard zeigt daraus Auswahllisten,
   * damit niemand Channel-IDs aus Discord kopieren muss.
   */
  async listChannels() {
    const guild = this._resolveGuild();
    if (!guild) throw new Error('Bot ist nicht verbunden');

    const TYPES = {
      [ChannelType.GuildText]: 'text',
      [ChannelType.GuildAnnouncement]: 'announcement',
      [ChannelType.GuildVoice]: 'voice',
      [ChannelType.GuildStageVoice]: 'voice',
      [ChannelType.GuildForum]: 'forum',
      [ChannelType.GuildCategory]: 'category',
    };

    const fetched = await guild.channels.fetch();
    const list = [];
    fetched.forEach(c => {
      if (!c || !TYPES[c.type]) return;
      list.push({
        id: c.id,
        name: c.name,
        type: TYPES[c.type],
        parentId: c.parentId || null,
        position: c.rawPosition ?? 0,
      });
    });

    const parentName = (id) => (id ? (list.find(x => x.id === id)?.name || '') : '');
    return list.sort((a, b) => {
      const ka = `${parentName(a.parentId)} ${String(a.position).padStart(4, '0')}`;
      const kb = `${parentName(b.parentId)} ${String(b.position).padStart(4, '0')}`;
      return ka.localeCompare(kb, 'de');
    });
  }

  /** Alle Rollen (ohne @everyone) — höchste zuerst, mit Farbe für die Anzeige. */
  async listRoles() {
    const guild = this._resolveGuild();
    if (!guild) throw new Error('Bot ist nicht verbunden');

    const roles = await guild.roles.fetch();
    return roles
      .filter(r => r && r.id !== guild.id)
      .map(r => ({
        id: r.id,
        name: r.name,
        color: r.color ? `#${r.color.toString(16).padStart(6, '0')}` : null,
        position: r.position,
        managed: !!r.managed,
      }))
      .sort((a, b) => b.position - a.position);
  }

  // ── Event Registration ──────────────────────────────────────────

  _registerEvents() {
    this.client.once(Events.ClientReady, () => {
      console.log(`Discord Bot ready as ${this.client.user.tag}`);
      // Keine "Spielt ..."-Anzeige (Discord cached alte Presence serverseitig -> explizit leeren)
      try { this.client.user.setPresence({ activities: [], status: 'online' }); } catch (e) { console.error('Presence:', e.message); }
      // Slash-Commands registrieren + Auto-Refresh fortsetzen, falls konfiguriert
      this._registerSlashCommands();
      this._startServersRefresh();
      this._startMinecraftRefresh();
      this._warmMemberCache();
      this._startHousekeeping();
    });

    this.client.on(Events.GuildMemberAdd, (member) => this._onMemberJoin(member));
    this.client.on(Events.GuildMemberRemove, (member) => this._onMemberLeave(member));
    this.client.on(Events.MessageCreate, (message) => this._collectForDigest(message));
    this.client.on(Events.InteractionCreate, (interaction) => this._onInteraction(interaction));
    this.client.on(Events.GuildBanAdd, (ban) => this._onModAction('ban', ban));
    this.client.on(Events.GuildBanRemove, (ban) => this._onModAction('unban', ban));
    this.client.on(Events.GuildMemberUpdate, (oldMember, newMember) => this._onMemberUpdate(oldMember, newMember));
    this.client.on(Events.MessageDelete, (message) => this._onMessageDelete(message));
    this.client.on(Events.MessageUpdate, (oldMessage, newMessage) => this._onMessageUpdate(oldMessage, newMessage));
    this.client.on(Events.ChannelCreate, (channel) => this._onChannelChange('create', channel));
    this.client.on(Events.ChannelDelete, (channel) => this._onChannelChange('delete', channel));
    // Umfassendes Audit-Log: fängt alle übrigen administrativen Aktionen ab.
    this.client.on(Events.GuildAuditLogEntryCreate, (entry, guild) => this._onAuditLogEntry(entry, guild));
  }

  // Mitglieder einmalig in den Cache holen. Ohne warmen Cache liefert ein
  // Leave-Event nur ein Teil-Mitglied (kein „Dabei seit“, kein Nickname).
  async _warmMemberCache() {
    try {
      const guildId = this.getConfig('guild_id');
      const guild = guildId ? this.client.guilds.cache.get(guildId) : this.client.guilds.cache.first();
      if (!guild) return;
      const members = await guild.members.fetch();
      console.log(`Mitglieder-Cache geladen: ${members.size}`);
    } catch (e) {
      console.error('Mitglieder-Cache konnte nicht geladen werden:', e.message);
    }
  }

  // Neue Nachrichten posten und erst danach die vorherigen derselben Art löschen —
  // so bleibt der Kanal nie leer, wenn das Senden scheitert.
  _replacing(channel, key) {
    const prev = this._parseJSON(this.getConfig(key), []);
    const ids = [];
    return {
      send: async (payload) => { const m = await channel.send(payload); ids.push(m.id); return m; },
      finish: async () => {
        for (const id of Array.isArray(prev) ? prev : []) {
          try { await (await channel.messages.fetch(id)).delete(); } catch { /* schon weg */ }
        }
        this.setConfig(key, JSON.stringify(ids));
      },
    };
  }

  // ── Welcome (Components V2) ────────────────────────────────────

  _buildWelcomeComponents({ userId, username, avatarUrl, guildName, memberCount, isTest }) {
    const msgConfig = this._parseJSON(this.getConfig('msg_welcome'), {
      title: 'Willkommen!',
      description: 'Willkommen auf dem Server, {user}!',
      color: '#00ff88',
      footer: 'Mitglied #{memberCount}'
    });

    const userMention = isTest ? '@TestUser' : `<@${userId}>`;
    const count = isTest ? '???' : String(memberCount);

    const description = (msgConfig.description || '')
      .replace(/{user}/g, userMention)
      .replace(/{username}/g, username)
      .replace(/{server}/g, guildName)
      .replace(/{memberCount}/g, count);

    const footer = (msgConfig.footer || '')
      .replace(/{memberCount}/g, count);

    const rulesChannelId = this.getConfig('channel_rules');
    const productsChannelId = this.getConfig('channel_products');
    const socialChannelId = this.getConfig('channel_social');

    const container = new ContainerBuilder()
      .setAccentColor(this._parseColor(msgConfig.color));

    // Welcome header with avatar
    const welcomeSection = new SectionBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `# 👋 ${msgConfig.title || 'Willkommen!'}\n` +
          `Hey ${userMention}!\n${description}`
        )
      );

    if (avatarUrl) {
      welcomeSection.setThumbnailAccessory(
        new ThumbnailBuilder().setURL(avatarUrl)
      );
    }

    container.addSectionComponents(welcomeSection);
    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

    // About
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '### 🖥️ Über diesen Server\n' +
        'Dies ist der offizielle **Mas0n1x Development** Discord Server.\n' +
        'Hier findest du Support, kannst Projekte anfragen und dich mit der Community austauschen.'
      )
    );

    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

    // Getting started
    let stepsText = '### 📌 Erste Schritte\n';

    if (rulesChannelId) {
      stepsText += `**1.** 📜 Lies dir die Regeln in <#${rulesChannelId}> durch und akzeptiere sie\n`;
    } else {
      stepsText += '**1.** 📜 Lies dir die Serverregeln durch und akzeptiere sie\n';
    }
    const communityChannelId = this.getConfig('channel_community');
    stepsText += communityChannelId
      ? `**2.** 💬 Stell dich gerne in <#${communityChannelId}> vor\n`
      : '**2.** 💬 Stell dich gerne in der Community vor\n';
    stepsText += '**3.** 🎫 Für Support oder Projektanfragen öffne ein **Ticket**\n';
    if (productsChannelId) {
      stepsText += `**4.** 🛒 Schau dir unsere Services & Preise in <#${productsChannelId}> an\n`;
    } else {
      stepsText += '**4.** 🛒 Schau dir unsere Services & Preise an\n';
    }
    if (socialChannelId) {
      stepsText += `**5.** 🌐 Folge uns auf Social Media — alle Links in <#${socialChannelId}>`;
    } else {
      stepsText += '**5.** 🌐 Folge uns auf Social Media für aktuelle Updates';
    }

    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(stepsText)
    );

    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

    // Footer
    let footerText = '';
    if (isTest) {
      footerText = `-# 🧪 Test-Nachricht · ${footer || `Du bist unser ${count}. Mitglied!`}`;
    } else {
      footerText = `-# ${footer || `Du bist unser ${count}. Mitglied!`} · Viel Spaß auf dem Server!`;
    }
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(footerText)
    );

    return [container];
  }

  async _onMemberJoin(member) {
    this._modlogMemberFlow('join', member).catch(() => {});

    const channelId = this.getConfig('channel_welcome');
    const enabled = this.getConfig('welcome_enabled');
    if (!channelId || enabled === 'false') return;

    try {
      const channel = await this.client.channels.fetch(channelId);
      if (!channel) return;

      const components = this._buildWelcomeComponents({
        userId: member.id,
        username: member.user.username,
        avatarUrl: member.user.displayAvatarURL({ size: 128 }),
        guildName: member.guild.name,
        memberCount: member.guild.memberCount,
        isTest: false,
      });

      const sent = await channel.send({
        components,
        flags: CV2_FLAGS,
      });

      this.log('welcome', channelId, sent.id, member.id, { username: member.user.username });
    } catch (e) {
      console.error('Welcome message error:', e.message);
    }
  }

  // ── Leave (Components V2) ──────────────────────────────────────

  async _onMemberLeave(member) {
    this._modlogMemberFlow('leave', member).catch(() => {});

    const channelId = this.getConfig('channel_welcome');
    const enabled = this.getConfig('leave_enabled');
    if (!channelId || enabled === 'false') return;

    try {
      const channel = await this.client.channels.fetch(channelId);
      if (!channel) return;

      const msgConfig = this._parseJSON(this.getConfig('msg_leave'), {
        title: 'Auf Wiedersehen!',
        description: '{username} hat den Server verlassen.',
        color: '#ff4444'
      });

      const description = (msgConfig.description || '')
        .replace(/{user}/g, `<@${member.id}>`)
        .replace(/{username}/g, member.user.username)
        .replace(/{server}/g, member.guild.name)
        .replace(/{memberCount}/g, String(member.guild.memberCount));

      // ── Container: Leave Message ──
      const container = new ContainerBuilder()
        .setAccentColor(this._parseColor(msgConfig.color));

      const leaveSection = new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `# 👋 ${msgConfig.title || 'Auf Wiedersehen!'}\n${description}`
          )
        );

      const avatarUrl = member.user.displayAvatarURL({ size: 128 });
      if (avatarUrl) {
        leaveSection.setThumbnailAccessory(
          new ThumbnailBuilder().setURL(avatarUrl)
        );
      }

      container.addSectionComponents(leaveSection);

      container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

      // Join date info
      const joinedAt = member.joinedAt;
      let durationText = '';
      if (joinedAt) {
        const days = Math.floor((Date.now() - joinedAt.getTime()) / (1000 * 60 * 60 * 24));
        if (days < 1) durationText = 'weniger als einen Tag';
        else if (days === 1) durationText = '1 Tag';
        else if (days < 30) durationText = `${days} Tage`;
        else if (days < 365) durationText = `${Math.floor(days / 30)} Monat(e)`;
        else durationText = `${Math.floor(days / 365)} Jahr(e)`;
      }

      let statsText = '### 📊 Mitglied-Info\n';
      if (durationText) {
        statsText += `➜ **Dabei seit:** ${durationText}\n`;
      }
      statsText += `➜ **Beigetreten:** <t:${Math.floor((joinedAt?.getTime() || Date.now()) / 1000)}:D>\n`;
      statsText += `➜ **Verbleibende Mitglieder:** ${member.guild.memberCount}`;

      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(statsText)
      );

      container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          '-# Wir wünschen dir alles Gute auf deinem weiteren Weg. Du bist jederzeit wieder willkommen! 💚'
        )
      );

      const sent = await channel.send({
        components: [container],
        flags: CV2_FLAGS,
      });

      this.log('leave', channelId, sent.id, member.id, { username: member.user.username });
    } catch (e) {
      console.error('Leave message error:', e.message);
    }
  }

  // ── Verifizierung per Button unter den Regeln ──────────────────

  _rulesAcceptRow() {
    const button = new ButtonBuilder().setCustomId('rules_accept').setLabel('Regeln akzeptieren').setStyle(ButtonStyle.Success);
    const emoji = this.getConfig('rules_reaction_emoji') || '✅';
    if (emoji) button.setEmoji(emoji);
    return new ActionRowBuilder().addComponents(button);
  }

  async _handleRulesAccept(interaction) {
    const roleId = this.getConfig('role_autorole') || '1412684258631356416';
    await interaction.deferReply({ flags: 64 });
    try {
      const member = await interaction.guild.members.fetch(interaction.user.id);
      if (member.roles.cache.has(roleId)) {
        return await interaction.editReply('Du bist bereits freigeschaltet.');
      }
      await member.roles.add(roleId);
      this.log('autorole', interaction.channelId, null, member.id, { role: roleId, username: member.user.username });
      const community = this.getConfig('channel_community');
      await interaction.editReply(`Willkommen! Der Server ist jetzt für dich freigeschaltet.${community ? ` Stell dich gern in <#${community}> vor.` : ''}`);
    } catch (e) {
      console.error('Auto-role error:', e.message);
      await interaction.editReply('Freischalten hat nicht geklappt. Bitte melde dich beim Team.').catch(() => {});
    }
  }

  // ── Ticket System ───────────────────────────────────────────────

  async _onInteraction(interaction) {
    // Slash-Commands
    if (interaction.isChatInputCommand?.()) {
      if (interaction.commandName === 'minecraft') {
        await this._handleMinecraftCommand(interaction);
      }
      return;
    }

    if (!interaction.isButton()) return;

    if (interaction.customId === 'rules_accept') {
      await this._handleRulesAccept(interaction);
    } else if (interaction.customId.startsWith('ticket_rate_')) {
      await this._handleTicketRating(interaction);
    } else if (interaction.customId.startsWith('ticket_create_')) {
      const category = interaction.customId.replace('ticket_create_', '');
      await this._handleTicketCreate(interaction, category);
    } else if (interaction.customId === 'ticket_close') {
      await this._handleTicketClose(interaction);
    }
  }

  async _handleTicketCreate(interaction, category) {
    const guild = interaction.guild;
    const ticketCategoryId = this.getConfig('channel_tickets');
    const supportRoleId = this.getConfig('role_support');

    if (!ticketCategoryId) {
      return interaction.reply({ content: 'Ticket-System nicht konfiguriert.', flags: 64 });
    }
    // Sofort bestätigen: Kanal anlegen und befüllen dauert oft länger als 3 Sekunden.
    await interaction.deferReply({ flags: 64 });
    this._ticketsCreating ||= new Set();
    if (this._ticketsCreating.has(interaction.user.id)) {
      return interaction.editReply('Dein Ticket wird gerade erstellt.');
    }

    const existingChannel = guild.channels.cache.find(
      ch => ch.parentId === ticketCategoryId && ch.topic?.includes(`ticket-owner:${interaction.user.id}`)
    );
    if (existingChannel) {
      return interaction.editReply(`Du hast bereits ein offenes Ticket: ${existingChannel}`);
    }

    this._ticketsCreating.add(interaction.user.id);
    try {
      const permissionOverwrites = [
        { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
        { id: interaction.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.AttachFiles] },
      ];

      if (supportRoleId) {
        permissionOverwrites.push({
          id: supportRoleId,
          allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.AttachFiles]
        });
      }

      const ticketChannel = await guild.channels.create({
        name: `ticket-${interaction.user.username}-${Date.now().toString(36)}`,
        type: ChannelType.GuildText,
        parent: ticketCategoryId,
        topic: `Ticket: ${category} · ticket-owner:${interaction.user.id}`,
        permissionOverwrites,
      });

      const welcomeMsg = this.getConfig('ticket_welcome_msg') || 'Beschreibe dein Anliegen so detailliert wie möglich.\nEin Teammitglied wird sich so schnell wie möglich bei dir melden.';

      // Ticket welcome with Components V2
      const ticketContainer = new ContainerBuilder()
        .setAccentColor(0x00ff88);

      const ticketSection = new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `# 🎫 Ticket: ${category}\n` +
            `**Erstellt von:** <@${interaction.user.id}>\n` +
            `**Kategorie:** ${category}`
          )
        );

      const userAvatar = interaction.user.displayAvatarURL({ size: 64 });
      if (userAvatar) {
        ticketSection.setThumbnailAccessory(
          new ThumbnailBuilder().setURL(userAvatar)
        );
      }

      ticketContainer.addSectionComponents(ticketSection);
      ticketContainer.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

      ticketContainer.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `### 📝 Beschreibung\n${welcomeMsg}`
        )
      );

      ticketContainer.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

      ticketContainer.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          '### ⏱️ Bearbeitungszeit\n' +
          'Unser Team bearbeitet Tickets in der Regel innerhalb von **24 Stunden**.\n' +
          'Bei dringenden Anfragen erwähne bitte ein Teammitglied.'
        )
      );

      // Close button
      const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('ticket_close')
          .setLabel('Ticket schließen')
          .setEmoji('🔒')
          .setStyle(ButtonStyle.Danger)
      );

      ticketContainer.addActionRowComponents(closeRow);

      const mentions = supportRoleId ? `<@${interaction.user.id}> <@&${supportRoleId}>` : `<@${interaction.user.id}>`;
      await ticketChannel.send({ content: mentions });
      await ticketChannel.send({
        components: [ticketContainer],
        flags: CV2_FLAGS,
      });

      await interaction.editReply(`Ticket erstellt: ${ticketChannel}`);
      this.log('ticket', ticketChannel.id, null, interaction.user.id, { category, action: 'created' });
    } catch (e) {
      console.error('Ticket create error:', e.message);
      await interaction.editReply('Fehler beim Erstellen des Tickets.').catch(() => {});
    } finally {
      this._ticketsCreating.delete(interaction.user.id);
    }
  }

  // Gesamten Ticket-Verlauf samt Anhängen laden (höchstens 1000 Nachrichten).
  async _ticketTranscript(channel) {
    const all = [];
    let before;
    for (let i = 0; i < 10; i++) {
      const batch = await channel.messages.fetch({ limit: 100, before });
      all.push(...batch.values());
      if (batch.size < 100) break;
      before = batch.last().id;
    }

    const files = [];
    const lines = [];
    for (const m of all.reverse()) {
      let notes = '';
      for (const a of m.attachments.values()) {
        const name = `${files.length + 1}-${a.name}`;
        if (a.size > TRANSCRIPT_BYTES) {
          notes += ` [Anhang zu groß, nicht gesichert: ${a.name}]`;
          continue;
        }
        const r = await fetch(a.url);
        if (!r.ok) throw new Error(`Anhang ${a.name}: HTTP ${r.status}`);
        files.push({ name, attachment: Buffer.from(await r.arrayBuffer()) });
        notes += ` [Anhang: ${name}]`;
      }
      const embeds = m.embeds.map(e => ` [Embed: ${e.title || e.description || ''}]`).join('');
      lines.push(`[${m.createdAt.toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })}] ${m.author.tag}: ${m.content}${notes}${embeds}`);
    }
    return { text: Buffer.from(lines.join('\n') || 'Keine Nachrichten.', 'utf8'), files };
  }

  // Verlauf sichern, Ersteller um Bewertung bitten, Kanal löschen.
  async _closeTicket(channel, closedBy) {
    const ownerId = channel.topic?.match(/ticket-owner:(\d+)/)?.[1];
    const logChannelId = this.getConfig('channel_ticket_logs');

    if (logChannelId) {
      // Schlägt das Sichern fehl, bleibt der Kanal bestehen.
      const { text, files } = await this._ticketTranscript(channel);
      const logChannel = await this.client.channels.fetch(logChannelId);
      const embed = new EmbedBuilder()
        .setTitle('Ticket geschlossen')
        .setDescription(`**Channel:** ${channel.name}\n**Ersteller:** ${ownerId ? `<@${ownerId}>` : 'unbekannt'}\n**Geschlossen von:** ${closedBy}`)
        .setColor(0xff4444)
        .setTimestamp();
      await logChannel.send({ embeds: [embed], files: [{ attachment: text, name: `${channel.name}.txt` }] });

      // Anhänge in Paketen nachreichen (höchstens 10 Dateien je Nachricht).
      let pack = [], bytes = 0;
      for (const f of files) {
        if (pack.length === 10 || bytes + f.attachment.length > TRANSCRIPT_BYTES) {
          await logChannel.send({ content: `Anhänge zu ${channel.name}`, files: pack });
          pack = []; bytes = 0;
        }
        pack.push(f); bytes += f.attachment.length;
      }
      if (pack.length) await logChannel.send({ content: `Anhänge zu ${channel.name}`, files: pack });
    }

    this.log('ticket', channel.id, null, ownerId || null, { action: 'closed', channelName: channel.name });
    if (ownerId) await this._askTicketRating(ownerId, channel);
    setTimeout(() => {
      channel.delete().catch(e => console.error('Ticket delete error:', e.message));
    }, 5000);
  }

  async _handleTicketClose(interaction) {
    const channel = interaction.channel;
    const supportRoleId = this.getConfig('role_support');

    const allowed = channel.topic?.includes(`ticket-owner:${interaction.user.id}`)
      || interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageChannels)
      || (supportRoleId && interaction.member?.roles?.cache.has(supportRoleId));
    if (!allowed) {
      return interaction.reply({ content: 'Dieses Ticket dürfen nur der Ersteller oder das Team schließen.', flags: 64 });
    }

    // Sofort bestätigen: das Sichern darf länger als 3 Sekunden dauern.
    await interaction.deferReply();
    this._ticketsClosing ||= new Set();
    if (this._ticketsClosing.has(channel.id)) return interaction.editReply('Das Ticket wird bereits geschlossen.');
    this._ticketsClosing.add(channel.id);
    try {
      await this._closeTicket(channel, `<@${interaction.user.id}>`);
      await interaction.editReply('Verlauf gesichert, das Ticket wird in 5 Sekunden geschlossen …');
    } catch (e) {
      console.error('Ticket close error:', e.message);
      await interaction.editReply('Ticket konnte nicht geschlossen werden — der Verlauf ließ sich nicht sichern.').catch(() => {});
    } finally {
      this._ticketsClosing.delete(channel.id);
    }
  }

  async _askTicketRating(userId, channel) {
    try {
      const user = await this.client.users.fetch(userId);
      const row = new ActionRowBuilder().addComponents([1, 2, 3, 4, 5].map(n => new ButtonBuilder()
        .setCustomId(`ticket_rate_${channel.id}_${n}`)
        .setLabel(`${n} ⭐`)
        .setStyle(n >= 4 ? ButtonStyle.Success : n === 3 ? ButtonStyle.Secondary : ButtonStyle.Danger)));
      const embed = new EmbedBuilder()
        .setColor(0x00ff88)
        .setTitle('Wie war der Support?')
        .setDescription(`Dein Ticket **${channel.name}** auf dem Mas0n1x DEV Server wurde geschlossen. Wie zufrieden warst du?`);
      await user.send({ embeds: [embed], components: [row] });
    } catch { /* DMs deaktiviert — dann ohne Bewertung */ }
  }

  async _handleTicketRating(interaction) {
    const [, , channelId, value] = interaction.customId.split('_');
    const n = Number(value);
    if (!(n >= 1 && n <= 5)) return;
    // Buttons verschwinden mit dem Update — pro Ticket nur eine Bewertung.
    await interaction.update({ content: `Danke für deine Bewertung: ${'⭐'.repeat(n)}`, embeds: [], components: [] });
    this.log('ticket', channelId, null, interaction.user.id, { action: 'rated', rating: n });
    try {
      const logChannel = await this.client.channels.fetch(this.getConfig('channel_ticket_logs'));
      await logChannel.send({ embeds: [new EmbedBuilder()
        .setColor(n >= 4 ? 0x22c55e : n === 3 ? 0xf59e0b : 0xdc2626)
        .setDescription(`${'⭐'.repeat(n)}${'☆'.repeat(5 - n)}  Bewertung von <@${interaction.user.id}>`)
        .setTimestamp()] });
    } catch (e) { console.error('Ticket rating log:', e.message); }
  }

  // Nach 7 Tagen Stille erinnern, nach 3 weiteren Tagen schließen. Der Zustand
  // steckt in der letzten Nachricht des Kanals — es braucht keine eigene Tabelle.
  async _checkInactiveTickets() {
    const categoryId = this.getConfig('channel_tickets');
    const guild = this.client?.guilds.cache.get(this.getConfig('guild_id'));
    if (!categoryId || !guild) return;

    const tickets = guild.channels.cache.filter(c => c.parentId === categoryId && c.topic?.includes('ticket-owner:'));
    for (const channel of tickets.values()) {
      try {
        const last = (await channel.messages.fetch({ limit: 1 })).first();
        const age = Date.now() - (last?.createdTimestamp ?? channel.createdTimestamp);
        const reminded = last?.author.id === this.client.user.id && last.embeds[0]?.title === TICKET_REMINDER_TITLE;
        if (reminded) {
          if (age >= 3 * DAY_MS) await this._closeTicket(channel, 'automatisch (Inaktivität)');
        } else if (age >= 7 * DAY_MS) {
          const ownerId = channel.topic.match(/ticket-owner:(\d+)/)[1];
          await channel.send({
            content: `<@${ownerId}>`,
            embeds: [new EmbedBuilder().setColor(0xf59e0b).setTitle(TICKET_REMINDER_TITLE)
              .setDescription('In diesem Ticket war seit 7 Tagen nichts mehr los. Antworte kurz, wenn du noch Hilfe brauchst — sonst wird es in 3 Tagen automatisch geschlossen.')],
            components: [new ActionRowBuilder().addComponents(
              new ButtonBuilder().setCustomId('ticket_close').setLabel('Jetzt schließen').setEmoji('🔒').setStyle(ButtonStyle.Secondary))],
          });
        }
      } catch (e) { console.error(`Ticket-Inaktivität ${channel.name}:`, e.message); }
    }
  }

  // ── Regelmäßige Aufgaben ───────────────────────────────────────

  _startHousekeeping() {
    this._stopHousekeeping();
    const run = (name, fn) => fn().catch(e => console.error(`${name}:`, e.message));
    this._housekeeping = [
      setInterval(() => run('Ticket-Inaktivität', () => this._checkInactiveTickets()), 60 * 60 * 1000),
      setInterval(() => run('Tagesbericht', () => this._digestIfDue()), 10 * 60 * 1000),
      setInterval(() => run('Projekte-Refresh', () => this._refreshProjectsMessage()), 6 * 60 * 60 * 1000),
    ];
    setTimeout(() => run('Projekte-Refresh', () => this._refreshProjectsMessage()), 60 * 1000);
  }

  _stopHousekeeping() {
    (this._housekeeping || []).forEach(clearInterval);
    this._housekeeping = [];
  }

  // ── Tagesberichte: Erfolgsmeldungen sammeln statt einzeln zeigen ──

  _queueDigest(kind, payload) {
    this.dbRun('INSERT INTO digest_queue (kind, payload) VALUES (?, ?)', [kind, JSON.stringify(payload)]);
  }

  // Webhook-Meldungen einsammeln: Etsy komplett, im Statuskanal nur Erfolge der
  // Sicherungen und Image-Updates. Fehler bleiben sofort sichtbar stehen.
  async _collectForDigest(message) {
    if (!message.webhookId) return;
    const embed = message.embeds[0];
    const title = embed?.title || '';
    let kind = null;
    if (message.channelId === this.getConfig('digest_etsy_channel')) kind = 'etsy';
    else if (message.channelId === this.getConfig('digest_status_channel') && DIGEST_STATUS.test(title)) kind = 'status';
    if (!kind) return;

    try {
      this._queueDigest(kind, {
        title: title || message.content.split('\n')[0],
        url: embed?.url || message.content.match(/https?:\/\/\S+/)?.[0] || null,
        at: message.createdTimestamp,
      });
      await message.delete();
    } catch (e) { console.error('Digest-Sammler:', e.message); }
  }

  async _digestIfDue() {
    const now = new Date();
    const today = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
    const hour = Number(now.toLocaleString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).slice(0, 2));
    if (hour < Number(this.getConfig('digest_hour') || 20) || this.getConfig('digest_last_date') === today) return;
    await this.sendDigests();
    this.setConfig('digest_last_date', today);
  }

  async sendDigests() {
    if (!this.client || !this.isConnected) throw new Error('Bot nicht verbunden');
    const targets = {
      github: { channel: this.getConfig('channel_github'), title: '👑 GitHub — Tagesbericht', color: 0x00ff88 },
      status: { channel: this.getConfig('digest_status_channel'), title: '✅ Sicherungen & Updates — Tagesbericht', color: 0x22c55e },
      etsy: { channel: this.getConfig('digest_etsy_channel'), title: '🛒 Etsy-Recherche — Tagesbericht', color: 0xf1641e },
    };
    const sentKinds = [];
    for (const [kind, t] of Object.entries(targets)) {
      const rows = this.dbAll('SELECT id, payload FROM digest_queue WHERE kind = ? ORDER BY id', [kind]);
      if (!rows.length || !t.channel) continue;
      const channel = await this.client.channels.fetch(t.channel);
      const pages = digestPages(digestLines(kind, rows.map(r => JSON.parse(r.payload))));
      for (const [i, page] of pages.entries()) {
        await channel.send({ embeds: [new EmbedBuilder().setColor(t.color).setDescription(page)
          .setTitle(pages.length > 1 ? `${t.title} (${i + 1}/${pages.length})` : t.title)] });
      }
      this.dbRun('DELETE FROM digest_queue WHERE kind = ? AND id <= ?', [kind, rows.at(-1).id]);
      sentKinds.push(kind);
    }
    return sentKinds;
  }

  // ── Moderation Logs (Embeds – internal messages) ───────────────

  // Liefert den Modlog-Channel, sofern aktiviert – sonst null.
  async _modlogChannel() {
    const channelId = this.getConfig('channel_modlog');
    const enabled = this.getConfig('modlog_enabled');
    if (!channelId || enabled === 'false' || !this.client || !this.isConnected) return null;
    try {
      const channel = await this.client.channels.fetch(channelId);
      return channel || null;
    } catch {
      return null;
    }
  }

  // Ermittelt den ausführenden Moderator über das Audit-Log.
  async _fetchAuditExecutor(guild, type, targetId) {
    try {
      const logs = await guild.fetchAuditLogs({ type, limit: 6 });
      const entry = logs.entries.find(e =>
        e.target?.id === targetId && (Date.now() - e.createdTimestamp) < 15000
      );
      if (!entry) return null;
      return { executor: entry.executor, reason: entry.reason || null };
    } catch {
      return null; // fehlende ViewAuditLog-Berechtigung o. Ä.
    }
  }

  // Account-Alter als lesbarer Discord-Timestamp.
  _userMeta(user) {
    const created = Math.floor(user.createdTimestamp / 1000);
    return `**User:** <@${user.id}> (${user.tag})\n**ID:** \`${user.id}\`\n**Account erstellt:** <t:${created}:R>`;
  }

  async _onModAction(type, ban) {
    const channel = await this._modlogChannel();
    if (!channel) return;

    // Optionale Einzel-Toggles
    if (type === 'ban' && this.getConfig('modlog_bans') === 'false') return;
    if (type === 'unban' && this.getConfig('modlog_bans') === 'false') return;

    try {
      const colors = { ban: 0xff4444, unban: 0x00ff88, kick: 0xffaa00, timeout: 0xffaa00 };
      const labels = { ban: '🔨 Gebannt', unban: '♻️ Entbannt', kick: '👢 Gekickt', timeout: '⏳ Timeout' };

      const auditType = type === 'ban' ? AuditLogEvent.MemberBanAdd
        : type === 'unban' ? AuditLogEvent.MemberBanRemove
        : null;
      const audit = auditType ? await this._fetchAuditExecutor(ban.guild, auditType, ban.user.id) : null;

      const embed = new EmbedBuilder()
        .setTitle(`Mod-Log: ${labels[type] || type}`)
        .setDescription(this._userMeta(ban.user))
        .setColor(colors[type] || 0xffffff)
        .setThumbnail(ban.user.displayAvatarURL({ size: 128 }))
        .setTimestamp();

      if (audit?.executor) embed.addFields({ name: 'Moderator', value: `<@${audit.executor.id}> (${audit.executor.tag})`, inline: true });
      const reason = audit?.reason || ban.reason;
      if (reason) embed.addFields({ name: 'Grund', value: String(reason).substring(0, 1024), inline: false });

      const sent = await channel.send({ embeds: [embed] });
      this.log('modlog', channel.id, sent.id, ban.user.id, { type, username: ban.user.tag, moderator: audit?.executor?.tag });
    } catch (e) {
      console.error('Mod log error:', e.message);
    }
  }

  async _onMemberUpdate(oldMember, newMember) {
    // Ist der Vorzustand nur teilweise bekannt, sind Rollen- und Nickname-Cache
    // leer — ein Vergleich würde falsche Änderungen melden. Dann lieber nichts.
    if (oldMember.partial) return;

    const channel = await this._modlogChannel();
    if (!channel) return;

    // Timeout gesetzt
    if (!oldMember.communicationDisabledUntilTimestamp && newMember.communicationDisabledUntilTimestamp
        && this.getConfig('modlog_timeouts') !== 'false') {
      try {
        const audit = await this._fetchAuditExecutor(newMember.guild, AuditLogEvent.MemberUpdate, newMember.id);
        const embed = new EmbedBuilder()
          .setTitle('Mod-Log: ⏳ Timeout')
          .setDescription(this._userMeta(newMember.user))
          .addFields({ name: 'Bis', value: `<t:${Math.floor(newMember.communicationDisabledUntilTimestamp / 1000)}:F>`, inline: true })
          .setColor(0xffaa00)
          .setThumbnail(newMember.user.displayAvatarURL({ size: 128 }))
          .setTimestamp();
        if (audit?.executor) embed.addFields({ name: 'Moderator', value: `<@${audit.executor.id}>`, inline: true });
        if (audit?.reason) embed.addFields({ name: 'Grund', value: String(audit.reason).substring(0, 1024) });
        await channel.send({ embeds: [embed] });
        this.log('modlog', channel.id, null, newMember.user.id, { type: 'timeout', username: newMember.user.tag });
      } catch (e) {
        console.error('Timeout log error:', e.message);
      }
    }

    // Timeout aufgehoben
    if (oldMember.communicationDisabledUntilTimestamp && !newMember.communicationDisabledUntilTimestamp
        && this.getConfig('modlog_timeouts') !== 'false') {
      try {
        const embed = new EmbedBuilder()
          .setTitle('Mod-Log: ✅ Timeout aufgehoben')
          .setDescription(this._userMeta(newMember.user))
          .setColor(0x00ff88)
          .setTimestamp();
        await channel.send({ embeds: [embed] });
      } catch (e) { console.error('Timeout-clear log error:', e.message); }
    }

    // Nickname-Änderung
    if (oldMember.nickname !== newMember.nickname && this.getConfig('modlog_nickname') !== 'false') {
      try {
        const embed = new EmbedBuilder()
          .setTitle('Mod-Log: ✏️ Nickname geändert')
          .setDescription(`**User:** <@${newMember.id}> (${newMember.user.tag})`)
          .addFields(
            { name: 'Vorher', value: oldMember.nickname || '*kein*', inline: true },
            { name: 'Nachher', value: newMember.nickname || '*kein*', inline: true },
          )
          .setColor(0x00d4ff)
          .setTimestamp();
        await channel.send({ embeds: [embed] });
      } catch (e) { console.error('Nickname log error:', e.message); }
    }

    // Rollenänderungen
    const addedRoles = newMember.roles.cache.filter(r => !oldMember.roles.cache.has(r.id));
    const removedRoles = oldMember.roles.cache.filter(r => !newMember.roles.cache.has(r.id));

    if ((addedRoles.size > 0 || removedRoles.size > 0) && this.getConfig('modlog_role_changes') !== 'false') {
      try {
        const audit = await this._fetchAuditExecutor(newMember.guild, AuditLogEvent.MemberRoleUpdate, newMember.id);
        const fields = [];
        if (addedRoles.size > 0) fields.push({ name: '➕ Hinzugefügt', value: addedRoles.map(r => `<@&${r.id}>`).join(', '), inline: false });
        if (removedRoles.size > 0) fields.push({ name: '➖ Entfernt', value: removedRoles.map(r => `<@&${r.id}>`).join(', '), inline: false });
        if (audit?.executor) fields.push({ name: 'Moderator', value: `<@${audit.executor.id}>`, inline: true });

        const embed = new EmbedBuilder()
          .setTitle('Mod-Log: 🎭 Rollenänderung')
          .setDescription(`**User:** <@${newMember.id}> (${newMember.user.tag})`)
          .addFields(fields)
          .setColor(0x00d4ff)
          .setTimestamp();
        await channel.send({ embeds: [embed] });
      } catch (e) {
        console.error('Role change log error:', e.message);
      }
    }
  }

  // Nachrichten aus internen Kategorien nie im Wortlaut ins Mod-Log kopieren.
  _isPrivateChannel(channel) {
    const ignored = this._parseJSON(this.getConfig('modlog_ignore_categories'), []);
    return Array.isArray(ignored) && ignored.includes(channel?.parentId);
  }

  async _onMessageDelete(message) {
    if (message.partial || message.author?.bot || this._isPrivateChannel(message.channel)) return;
    if (this.getConfig('modlog_message_delete') === 'false') return;

    const channel = await this._modlogChannel();
    if (!channel) return;

    try {
      const audit = message.guild
        ? await this._fetchAuditExecutor(message.guild, AuditLogEvent.MessageDelete, message.author?.id)
        : null;

      const embed = new EmbedBuilder()
        .setTitle('Mod-Log: 🗑️ Nachricht gelöscht')
        .setDescription(`**Autor:** <@${message.author?.id}> (${message.author?.tag || 'Unbekannt'})\n**Channel:** <#${message.channel.id}>`)
        .setColor(0xff4444)
        .setTimestamp();

      if (message.content) {
        embed.addFields({ name: 'Inhalt', value: message.content.substring(0, 1024) });
      }
      if (message.attachments && message.attachments.size > 0) {
        embed.addFields({ name: 'Anhänge', value: message.attachments.map(a => a.url).join('\n').substring(0, 1024) });
      }
      if (audit?.executor && audit.executor.id !== message.author?.id) {
        embed.addFields({ name: 'Gelöscht von', value: `<@${audit.executor.id}>`, inline: true });
      }

      await channel.send({ embeds: [embed] });
      this.log('modlog', channel.id, null, message.author?.id, { type: 'message_delete', channel: message.channel.id });
    } catch (e) {
      console.error('Message delete log error:', e.message);
    }
  }

  async _onMessageUpdate(oldMessage, newMessage) {
    if (newMessage.partial || newMessage.author?.bot || this._isPrivateChannel(newMessage.channel)) return;
    if (this.getConfig('modlog_message_edit') === 'false') return;
    if (oldMessage.content === newMessage.content) return; // z. B. nur Embed-Render

    const channel = await this._modlogChannel();
    if (!channel) return;

    try {
      const embed = new EmbedBuilder()
        .setTitle('Mod-Log: ✏️ Nachricht bearbeitet')
        .setDescription(`**Autor:** <@${newMessage.author?.id}> (${newMessage.author?.tag})\n**Channel:** <#${newMessage.channel.id}> · [Zur Nachricht](${newMessage.url})`)
        .addFields(
          { name: 'Vorher', value: (oldMessage.content || '*leer / unbekannt*').substring(0, 1024) },
          { name: 'Nachher', value: (newMessage.content || '*leer*').substring(0, 1024) },
        )
        .setColor(0xffaa00)
        .setTimestamp();
      await channel.send({ embeds: [embed] });
      this.log('modlog', channel.id, null, newMessage.author?.id, { type: 'message_edit', channel: newMessage.channel.id });
    } catch (e) {
      console.error('Message edit log error:', e.message);
    }
  }

  async _onChannelChange(type, ch) {
    if (this.getConfig('modlog_channels') === 'false') return;
    if (!ch.guild) return;
    const channel = await this._modlogChannel();
    if (!channel) return;

    try {
      const created = type === 'create';
      const audit = await this._fetchAuditExecutor(
        ch.guild,
        created ? AuditLogEvent.ChannelCreate : AuditLogEvent.ChannelDelete,
        ch.id
      );
      const embed = new EmbedBuilder()
        .setTitle(`Mod-Log: ${created ? '📂 Channel erstellt' : '🗑️ Channel gelöscht'}`)
        .setDescription(`**Channel:** ${created ? `<#${ch.id}>` : `#${ch.name}`}\n**Typ:** \`${ch.type}\``)
        .setColor(created ? 0x00ff88 : 0xff4444)
        .setTimestamp();
      if (audit?.executor) embed.addFields({ name: 'Von', value: `<@${audit.executor.id}>`, inline: true });
      await channel.send({ embeds: [embed] });
    } catch (e) {
      console.error('Channel log error:', e.message);
    }
  }

  // Beitritte/Verlassen im Modlog (zusätzlich zum Willkommens-System).
  async _modlogMemberFlow(type, member) {
    const key = type === 'join' ? 'modlog_member_join' : 'modlog_member_leave';
    if (this.getConfig(key) === 'false') return; // standardmäßig AN, im Panel abschaltbar
    const channel = await this._modlogChannel();
    if (!channel) return;

    try {
      const join = type === 'join';
      const embed = new EmbedBuilder()
        .setTitle(`Mod-Log: ${join ? '📥 Beigetreten' : '📤 Verlassen'}`)
        .setDescription(this._userMeta(member.user))
        .setColor(join ? 0x00ff88 : 0xff4444)
        .setThumbnail(member.user.displayAvatarURL({ size: 128 }))
        .setTimestamp();
      if (join) {
        embed.addFields({ name: 'Mitglieder', value: String(member.guild.memberCount), inline: true });
      } else if (member.joinedTimestamp) {
        embed.addFields({ name: 'War dabei seit', value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>`, inline: true });
      }
      await channel.send({ embeds: [embed] });
    } catch (e) {
      console.error('Member-flow modlog error:', e.message);
    }
  }

  // ── Umfassendes Audit-Log ─────────────────────────────────────
  // Dokumentiert praktisch jede administrative Server-Aktion in EINEM Handler.
  // Aktionen mit eigenem, hübscherem Handler werden übersprungen (kein Doppel-Log).
  // Reines Betreten/Verlassen von Sprachkanälen ist KEIN Audit-Event und wird
  // daher bewusst nicht erfasst (Mod-erzwungenes Move/Disconnect hingegen schon).
  async _onAuditLogEntry(entry, guild) {
    if (this.getConfig('modlog_audit') === 'false') return;

    // Von dedizierten Handlern bereits abgedeckt → hier ignorieren (kein Doppel-Log)
    const SKIP = new Set([
      AuditLogEvent.MemberBanAdd, AuditLogEvent.MemberBanRemove,
      AuditLogEvent.ChannelCreate, AuditLogEvent.ChannelDelete,
      AuditLogEvent.MemberRoleUpdate, AuditLogEvent.MemberUpdate,
    ]);
    if (SKIP.has(entry.action)) return;

    // Eigene Aktionen nie loggen — der Bot pflegt u. a. zyklisch Channel-Themen
    // (Minecraft-Status) und würde das Mod-Log sonst im Minutentakt zuspammen.
    if (entry.executorId && this.client?.user && entry.executorId === this.client.user.id) return;

    const channel = await this._modlogChannel();
    if (!channel) return;

    try {
      const meta = AUDIT_META[entry.action] || { t: `Aktion #${entry.action}`, c: 0x8888ff };

      // Ausführenden auflösen (kann fehlen, z. B. bei AutoMod-Automatik)
      let executor = entry.executor;
      if (!executor && entry.executorId) {
        executor = await this.client.users.fetch(entry.executorId).catch(() => null);
      }

      // Status-Bridges (z. B. Minecraft) aktualisieren Channel-Themen im Takt —
      // reine Bot-Channel-Updates sind kein Moderationsvorgang.
      if (entry.action === Number(AuditLogEvent.ChannelUpdate) && executor?.bot) return;

      const desc = [];
      const targetLabel = await this._auditTargetLabel(entry, guild);
      if (targetLabel) desc.push(`**Betrifft:** ${targetLabel}`);
      desc.push(executor
        ? `**Ausgeführt von:** <@${executor.id}> (${executor.tag})`
        : '**Ausgeführt von:** *System / unbekannt*');

      const embed = new EmbedBuilder()
        .setTitle(`Mod-Log: ${meta.t}`)
        .setDescription(desc.join('\n'))
        .setColor(meta.c)
        .setTimestamp();

      const extra = this._auditExtra(entry);
      if (extra) embed.addFields({ name: 'Details', value: extra.substring(0, 1024) });

      const changeFields = this._formatAuditChanges(entry);
      if (changeFields.length) embed.addFields(...changeFields.slice(0, 20));

      if (entry.reason) embed.addFields({ name: 'Grund', value: String(entry.reason).substring(0, 1024) });

      await channel.send({ embeds: [embed] });
      this.log('modlog', channel.id, null, entry.targetId || null,
        { type: 'audit', action: entry.action, executor: executor?.tag || null });
    } catch (e) {
      console.error('Audit-log modlog error:', e.message);
    }
  }

  // Lesbares Label für das Ziel der Aktion (User/Channel/Rolle/Server/…).
  async _auditTargetLabel(entry, guild) {
    const id = entry.targetId;
    try {
      switch (entry.targetType) {
        case 'User': {
          const u = entry.target || (id ? await this.client.users.fetch(id).catch(() => null) : null);
          return u?.tag ? `<@${u.id}> (${u.tag})` : (id ? `<@${id}>` : null);
        }
        case 'Channel':
        case 'Thread':
          return id ? `<#${id}>` : (entry.target?.name ? `#${entry.target.name}` : null);
        case 'Role':
          return id ? `<@&${id}>` : (entry.target?.name || null);
        case 'Guild':
          return guild?.name || 'Server';
        default:
          return entry.target?.name ? `\`${entry.target.name}\`` : (id ? `\`${id}\`` : null);
      }
    } catch {
      return id ? `\`${id}\`` : null;
    }
  }

  // Aktions-spezifische Zusatzinfos aus entry.extra (Anzahl, Ziel-Channel, …).
  _auditExtra(entry) {
    const x = entry.extra;
    if (!x) return null;
    const parts = [];
    try {
      const a = entry.action;
      if (a === AuditLogEvent.MemberPrune) {
        if (x.days) parts.push(`Inaktiv seit: ${x.days} Tagen`);
        if (x.removed) parts.push(`Entfernt: ${x.removed}`);
      } else if (a === AuditLogEvent.MessageDelete || a === AuditLogEvent.MessageBulkDelete
        || a === AuditLogEvent.MessagePin || a === AuditLogEvent.MessageUnpin) {
        if (x.channel?.id) parts.push(`Channel: <#${x.channel.id}>`);
        if (x.count) parts.push(`Anzahl: ${x.count}`);
      } else if (a === AuditLogEvent.MemberDisconnect) {
        if (x.count) parts.push(`Getrennt: ${x.count}`);
      } else if (a === AuditLogEvent.MemberMove) {
        if (x.channel?.id) parts.push(`Ziel-Channel: <#${x.channel.id}>`);
        if (x.count) parts.push(`Verschoben: ${x.count}`);
      } else if (a === AuditLogEvent.ChannelOverwriteCreate
        || a === AuditLogEvent.ChannelOverwriteUpdate
        || a === AuditLogEvent.ChannelOverwriteDelete) {
        // extra ist eine Rolle oder ein Mitglied, dessen Rechte betroffen sind
        if (x.name) parts.push(`Rolle: \`${x.name}\``);
        else if (x.id) parts.push(`Betrifft: <@${x.id}>`);
      }
    } catch { /* extra-Form variiert je Aktion – best effort */ }
    return parts.length ? parts.join(' · ') : null;
  }

  // Wandelt entry.changes in lesbare Embed-Felder (Vorher → Nachher) um.
  _formatAuditChanges(entry) {
    const changes = entry.changes;
    if (!Array.isArray(changes) || !changes.length) return [];
    const fields = [];
    for (const ch of changes) {
      if (fields.length >= 12) break;
      const label = String(KEY_LABELS[ch.key] || ch.key).substring(0, 256);

      // Berechtigungs-Bitfelder lesbar diffen
      if (['permissions', 'allow', 'deny'].includes(ch.key)) {
        const val = this._formatPermDiff(ch.old, ch.new);
        if (val) fields.push({ name: label, value: val.substring(0, 1024) });
        continue;
      }

      const before = this._fmtVal(ch.old);
      const after = this._fmtVal(ch.new);
      let value;
      if (before !== null && after !== null) value = `${before} → ${after}`;
      else if (after !== null) value = `${after}`;
      else if (before !== null) value = `~~${before}~~`;
      else continue;
      fields.push({ name: label, value: String(value).substring(0, 1024) });
    }
    return fields;
  }

  _fmtVal(v) {
    if (v === undefined || v === null || v === '') return null;
    if (typeof v === 'boolean') return v ? 'Ja' : 'Nein';
    if (Array.isArray(v)) {
      if (!v.length) return '*leer*';
      return v.map(e => (e && typeof e === 'object') ? (e.name || e.id || JSON.stringify(e)) : String(e)).join(', ');
    }
    if (typeof v === 'object') return (v.name || v.id || JSON.stringify(v));
    return String(v);
  }

  // Berechtigungs-Bitfeld-Differenz (welche Rechte kamen dazu / fielen weg).
  _formatPermDiff(oldRaw, newRaw) {
    try {
      const oldP = new PermissionsBitField(BigInt(oldRaw || 0)).toArray();
      const newP = new PermissionsBitField(BigInt(newRaw || 0)).toArray();
      const added = newP.filter(p => !oldP.includes(p));
      const removed = oldP.filter(p => !newP.includes(p));
      const lines = [];
      if (added.length) lines.push(`➕ ${added.join(', ')}`);
      if (removed.length) lines.push(`➖ ${removed.join(', ')}`);
      return lines.length ? lines.join('\n') : null;
    } catch {
      return null;
    }
  }

  // ══════════════════════════════════════════════════════════════════
  //  SEND ACTIONS (Components V2) — called from Admin API
  // ══════════════════════════════════════════════════════════════════

  // ── Welcome Test ──────────────────────────────────────────────

  async sendWelcomeTest(channelId) {
    if (!this.client || !this.isConnected) throw new Error('Bot nicht verbunden');

    const channel = await this.client.channels.fetch(channelId);
    if (!channel) throw new Error('Channel nicht gefunden');

    const guild = channel.guild;
    const botAvatar = this.client.user?.displayAvatarURL({ size: 128 });

    const components = this._buildWelcomeComponents({
      userId: this.client.user?.id,
      username: 'TestUser',
      avatarUrl: botAvatar,
      guildName: guild?.name || 'Test Server',
      memberCount: guild?.memberCount || 0,
      isTest: true,
    });

    const sent = await channel.send({
      components,
      flags: CV2_FLAGS,
    });

    this.log('welcome_test', channelId, sent.id, null, { test: true });
    return sent.id;
  }

  // ── Rules (Components V2) ────────────────────────────────────

  async sendRulesEmbed(channelId) {
    if (!this.client || !this.isConnected) throw new Error('Bot nicht verbunden');

    const channel = await this.client.channels.fetch(channelId);
    if (!channel) throw new Error('Channel nicht gefunden');
    const out = this._replacing(channel, 'rules_message_ids');

    const rulesData = this._parseJSON(this.getConfig('msg_rules'), null);
    const configColor = rulesData?.color || '#ff4444';
    const configTitle = rulesData?.title || '📜 Serverregeln';
    const configFooter = rulesData?.footer || 'Klicke auf den Button, um die Regeln zu akzeptieren und den Server freizuschalten.';

    // Determine sections: use config sections, convert flat rules, or use defaults
    let sections;
    if (rulesData?.sections && rulesData.sections.length > 0) {
      sections = rulesData.sections;
    } else if (rulesData?.rules && rulesData.rules.length > 0) {
      sections = [{ title: 'Regeln', rules: rulesData.rules }];
    } else {
      sections = DEFAULT_RULES_SECTIONS;
    }

    // Leerzeilen aus dem Formular-Editor verwerfen, sonst steht im Discord ein
    // nackter Aufzählungsstrich. Abschnitte ohne Regeln fallen ganz weg.
    sections = sections
      .map(s => ({ ...s, rules: (Array.isArray(s.rules) ? s.rules : []).filter(r => String(r ?? '').trim()) }))
      .filter(s => s.rules.length > 0);
    if (sections.length === 0) sections = DEFAULT_RULES_SECTIONS;

    const accentColor = this._parseColor(configColor);

    // ── Header message ──
    const headerContainer = new ContainerBuilder()
      .setAccentColor(accentColor);

    headerContainer.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `# ${configTitle}\n` +
        'Bitte lies dir die folgenden Regeln sorgfältig durch.\n' +
        'Mit dem Beitritt zum Server und dem Akzeptieren der Regeln erklärst du dich mit allen Punkten einverstanden.\n' +
        'Bei Fragen wende dich an das Serverteam.'
      )
    );

    await out.send({ components: [headerContainer], flags: CV2_FLAGS });

    // ── Rules messages (2 sections per message to stay within 4000 char limit) ──
    const chunkSize = 2;
    for (let i = 0; i < sections.length; i += chunkSize) {
      const chunk = sections.slice(i, i + chunkSize);
      const container = new ContainerBuilder()
        .setAccentColor(accentColor);

      chunk.forEach((section, idx) => {
        if (idx > 0) {
          container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
        }

        const rulesText = section.rules.map(r => `— ${r}`).join('\n');
        container.addTextDisplayComponents(
          new TextDisplayBuilder().setContent(`### ${section.title}\n${rulesText}`)
        );
      });

      await out.send({ components: [container], flags: CV2_FLAGS });
    }

    // ── Footer message with accept reaction ──
    const footerContainer = new ContainerBuilder()
      .setAccentColor(0x00ff88);

    footerContainer.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `### ✅ Regeln akzeptieren\n${configFooter}`
      )
    );

    footerContainer.addActionRowComponents(this._rulesAcceptRow());
    const sent = await out.send({ components: [footerContainer], flags: CV2_FLAGS });
    await out.finish();

    this.setConfig('rules_message_id', sent.id);
    this.log('rules', channelId, sent.id, null, { rulesCount: sections.length });
    return sent.id;
  }

  // ── Products / Services (Components V2) ───────────────────────

  async sendProductEmbeds(channelId) {
    if (!this.client || !this.isConnected) throw new Error('Bot nicht verbunden');

    const channel = await this.client.channels.fetch(channelId);
    if (!channel) throw new Error('Channel nicht gefunden');
    const out = this._replacing(channel, 'products_message_ids');

    const products = this._parseJSON(this.getConfig('msg_products'), null);
    // Namenlose Einträge (angefangene Zeilen im Editor) überspringen.
    const configured = Array.isArray(products) ? products.filter(p => p && String(p.name || '').trim()) : [];
    const productList = configured.length > 0 ? configured : DEFAULT_SERVICES;

    // Header container
    const headerContainer = new ContainerBuilder()
      .setAccentColor(0x00ff88);

    headerContainer.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '# 🛒 Services & Produkte\n' +
        'Professionelle Entwicklungsdienstleistungen für dein Projekt.\n' +
        'Jedes Projekt wird individuell auf deine Bedürfnisse zugeschnitten.'
      )
    );

    headerContainer.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

    headerContainer.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '**Technologien:** JavaScript · Node.js · Express · HTML/CSS · SQLite · Discord.js · Docker · Git\n' +
        '**Erfahrung:** Web-Apps · APIs · Dashboards · Discord Bots · Custom Tools'
      )
    );

    const sentMessages = [];

    // Send header
    const headerMsg = await out.send({
      components: [headerContainer],
      flags: CV2_FLAGS,
    });
    sentMessages.push(headerMsg.id);

    // Send each product as its own message with a container
    for (const product of productList) {
      const productContainer = new ContainerBuilder()
        .setAccentColor(this._parseColor(product.color || '#00ff88'));

      // Product header with name and price
      let titleLine = `## ${product.emoji || ''} ${product.name}`.trim();
      productContainer.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(titleLine)
      );

      // Description
      if (product.description) {
        productContainer.addTextDisplayComponents(
          new TextDisplayBuilder().setContent(product.description)
        );
      }

      productContainer.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

      // Features and price side by side
      let detailsText = '';
      if (product.features) {
        detailsText += `### 📋 Features\n${product.features}\n`;
      }
      if (product.price) {
        detailsText += `\n**💰 Preis:** ${product.price}`;
      }

      if (detailsText) {
        productContainer.addTextDisplayComponents(
          new TextDisplayBuilder().setContent(detailsText.trim())
        );
      }

      const sent = await out.send({
        components: [productContainer],
        flags: CV2_FLAGS,
      });
      sentMessages.push(sent.id);
    }

    // Closing container with CTA
    const ctaContainer = new ContainerBuilder()
      .setAccentColor(0x00d4ff);

    ctaContainer.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '### 💡 Interesse an einem Projekt?\n' +
        'Erstelle ein **Ticket** oder besuche das **[Portfolio](https://mas0n1x.online)** für weitere Informationen.\n' +
        'Wir freuen uns auf deine Anfrage!'
      )
    );

    const ctaMsg = await out.send({
      components: [ctaContainer],
      flags: CV2_FLAGS,
    });
    sentMessages.push(ctaMsg.id);

    await out.finish();
    this.log('products', channelId, null, null, { count: sentMessages.length });
    return sentMessages;
  }

  // ── Aktive Projekte (Components V2) ───────────────────────────

  // Quelle der Projektliste: der öffentliche Endpunkt des Portfolios. Dort stehen
  // genau die Repos, die im Portfolio-Admin ausgewählt und beschriftet wurden —
  // so muss die Liste nicht ein zweites Mal im Bot gepflegt werden.
  _projectsSourceUrl() {
    const raw = process.env.PORTFOLIO_PROJECTS_URL
      || this.getConfig('portfolio_projects_url')
      || 'https://mas0n1x.online/api/projects';
    return String(raw).replace(/\/+$/, '');
  }

  async fetchPortfolioProjects() {
    const url = this._projectsSourceUrl();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const r = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'mas0n1x-portfolio-bot' },
        signal: controller.signal,
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      return Array.isArray(data) ? data : [];
    } catch (e) {
      console.error('fetchPortfolioProjects:', e.message);
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  // Portfolio-Eintrag -> einheitliche Form für die Discord-Nachricht
  _mapPortfolioProject(p) {
    const tags = Array.isArray(p.tags) ? p.tags.filter(Boolean).map(String).slice(0, 4) : [];
    const link = typeof p.link === 'string' && /^https?:\/\//i.test(p.link) ? p.link : null;
    const isRepoLink = !!(link && p.repo_url && link === p.repo_url);
    // Privates Repo ohne eigene Adresse: der GitHub-Link wäre für Fremde eine 404.
    const usable = link && !(p.private && isRepoLink);
    // Discord rechnet „vor x Tagen“ selbst weiter.
    const pushed = Date.parse(p.pushed_at);
    const updated = Number.isNaN(pushed) ? '' : `<t:${Math.floor(pushed / 1000)}:R>`;
    const desc = String(p.description || '').trim();
    return {
      name: String(p.title || '').trim() || 'Ohne Titel',
      status: p.status || 'completed',
      desc: desc.length > 300 ? `${desc.slice(0, 297)}…` : desc,
      meta: [...tags, updated ? `aktualisiert ${updated}` : ''].filter(Boolean),
      url: usable ? link : null,
      cta: isRepoLink ? 'Auf GitHub' : 'Ansehen',
      // Privates Repo heißt "Privat", ein öffentliches ohne Adresse "Bald".
      privateLabel: p.private ? 'Privat' : 'Bald',
    };
  }

  // Eintrag der Notfallliste -> dieselbe Form
  _mapCuratedProject(p) {
    return {
      name: p.name,
      status: p.status,
      desc: p.desc,
      meta: [`seit ${p.since}`, p.stack, p.note].filter(Boolean),
      url: p.url || null,
      cta: p.cta || 'Ansehen',
      privateLabel: p.private || 'Privat',
    };
  }

  // Eine Nachricht: die LawNet-Familie gebündelt, alles andere einzeln.
  _projectsContainer(projects) {
    const text = (content) => new TextDisplayBuilder().setContent(content);
    const container = new ContainerBuilder().setAccentColor(0x00ff88);
    const add = (content, url, cta) => {
      // Button nur, wenn es auch ein Ziel gibt — keine ausgegrauten Platzhalter.
      if (!url) return container.addTextDisplayComponents(text(content));
      return container.addSectionComponents(new SectionBuilder()
        .addTextDisplayComponents(text(content))
        .setButtonAccessory(new ButtonBuilder().setLabel(cta || 'Ansehen').setURL(url).setStyle(ButtonStyle.Link)));
    };
    const line = (p) => {
      const s = PROJECT_STATUS[p.status] || PROJECT_STATUS.in_progress;
      return `**${p.name}**  ${s.dot} ${s.label}` +
        (p.desc ? `\n${p.desc.length > 160 ? `${p.desc.slice(0, 157)}…` : p.desc}` : '') +
        (p.meta.length ? `\n-# ${p.meta.join('  ·  ')}` : '');
    };
    const divider = () => container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

    container.addTextDisplayComponents(text('## 🚀 Projekte\n-# Woran ich arbeite — vom verkauften Produkt bis zum Feierabend-Projekt.'));
    divider();

    const family = projects.filter(p => /Net$/.test(p.name));
    const lawnet = family.find(p => p.name === 'LawNet');
    if (lawnet) {
      const modules = family.filter(p => p !== lawnet)
        .map(p => (p.url ? `[${p.name}](${p.url})` : p.name)).join('  ·  ');
      add(line(lawnet), 'https://lawnet.sale', 'Zum Shop');
      if (modules) container.addTextDisplayComponents(text(`Module der LawNet-Familie: ${modules}`));
      divider();
    }

    const singles = projects.filter(p => !(lawnet && family.includes(p))).slice(0, MAX_SINGLE_PROJECTS);
    singles.forEach((p, i) => {
      add(line(p), p.url, p.cta);
      if (i < singles.length - 1) container.addSeparatorComponents(new SeparatorBuilder().setDivider(false));
    });
    divider();
    container.addTextDisplayComponents(text('-# Interesse an einer Zusammenarbeit? Öffne ein Ticket im Support-Kanal.'));
    return container;
  }

  async sendActiveProjectsEmbed(channelId) {
    if (!this.client || !this.isConnected) throw new Error('Bot nicht verbunden');

    const channel = await this.client.channels.fetch(channelId);
    if (!channel) throw new Error('Channel nicht gefunden');

    // Projekte kommen aus dem Portfolio-Admin. Antwortet das Portfolio nicht,
    // greift die Notfallliste, damit im Kanal nie eine leere Nachricht landet.
    const live = await this.fetchPortfolioProjects();
    const fromPortfolio = live.length > 0;
    const projects = fromPortfolio
      ? live.slice(0, MAX_PROJECTS).map(p => this._mapPortfolioProject(p))
      : CURATED_PROJECTS.map(p => this._mapCuratedProject(p));

    const container = this._projectsContainer(projects);
    const out = this._replacing(channel, 'projects_message_ids');
    const sent = await out.send({ components: [container], flags: CV2_FLAGS });
    await out.finish();
    this.setConfig('projects_signature', JSON.stringify(container.toJSON()));
    this.log('projects', channelId, sent.id, null, {
      count: projects.length,
      source: fromPortfolio ? 'portfolio' : 'fallback',
    });
    return [sent.id];
  }

  // Bestehende Nachricht still nachziehen, sobald sich im Portfolio etwas ändert.
  async _refreshProjectsMessage() {
    const channelId = this.getConfig('channel_projects');
    const [id] = this._parseJSON(this.getConfig('projects_message_ids'), []);
    if (!this.isConnected || !channelId || !id) return;
    const live = await this.fetchPortfolioProjects();
    if (!live.length) return; // nie mit der Notfallliste überschreiben
    const container = this._projectsContainer(live.slice(0, MAX_PROJECTS).map(p => this._mapPortfolioProject(p)));
    const signature = JSON.stringify(container.toJSON());
    if (signature === this.getConfig('projects_signature')) return;
    const channel = await this.client.channels.fetch(channelId);
    await (await channel.messages.fetch(id)).edit({ components: [container], flags: CV2_FLAGS });
    this.setConfig('projects_signature', signature);
  }

  // ── Social Links (Components V2) ──────────────────────────────

  async sendSocialEmbed(channelId) {
    if (!this.client || !this.isConnected) throw new Error('Bot nicht verbunden');

    const channel = await this.client.channels.fetch(channelId);
    if (!channel) throw new Error('Channel nicht gefunden');

    // Vorherige Links-Nachricht ersetzen, damit sich im Kanal nichts stapelt
    // (analog zur Projekte-Nachricht).
    const prev = this._parseJSON(this.getConfig('social_message_ids'), []);
    if (Array.isArray(prev)) {
      for (const id of prev) {
        try { const m = await channel.messages.fetch(id); await m.delete(); } catch { /* schon weg */ }
      }
    }

    const socialData = this._parseJSON(this.getConfig('msg_social'), null);
    const title = socialData?.title || DEFAULT_SOCIALS.title;
    const description = socialData?.description || DEFAULT_SOCIALS.description;
    // Nur Einträge mit Namen — leere Zeilen aus dem Editor würden als
    // Abschnitt mit fettem Nichts erscheinen.
    const configuredLinks = Array.isArray(socialData?.links)
      ? socialData.links.filter(l => l && String(l.name || '').trim())
      : [];
    const links = configuredLinks.length > 0 ? configuredLinks : DEFAULT_SOCIALS.links;

    const container = new ContainerBuilder()
      .setAccentColor(0x00d4ff);

    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ${title}\n-# ${description}`)
    );

    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

    // Jeder Link ist eine Section mit Button rechts. Früher standen die nackten
    // URLs im Text UND noch einmal als Buttonleiste darunter — doppelt und unruhig.
    // Adressen ohne aufrufbare URL (mailto:) wandern in die Fußzeile.
    const linkable = links.filter(l => l.url && /^https?:\/\//i.test(l.url));
    const plain = links.filter(l => !linkable.includes(l));

    linkable.forEach((l, i) => {
      const section = new SectionBuilder().addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `${l.emoji || '🔗'} **${l.name}**` +
          (l.description ? `\n-# ${l.description}` : '')
        )
      );
      section.setButtonAccessory(
        new ButtonBuilder().setLabel('Öffnen').setURL(l.url).setStyle(ButtonStyle.Link)
      );
      container.addSectionComponents(section);

      if (i < linkable.length - 1) {
        container.addSeparatorComponents(new SeparatorBuilder().setDivider(false));
      }
    });

    if (plain.length > 0) {
      container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          plain.map(l => {
            const value = (l.url || '').replace(/^mailto:/i, '');
            return `${l.emoji || '📧'} **${l.name}** — ${value || l.description || ''}`.trim();
          }).join('\n')
        )
      );
    }

    const sent = await channel.send({
      components: [container],
      flags: CV2_FLAGS,
    });

    this.setConfig('social_message_ids', JSON.stringify([sent.id]));
    this.log('social', channelId, sent.id, null, { linksCount: links.length });
    return sent.id;
  }

  // ── Ticket Panel (Components V2) ──────────────────────────────

  async createTicketPanel(channelId) {
    if (!this.client || !this.isConnected) throw new Error('Bot nicht verbunden');

    const channel = await this.client.channels.fetch(channelId);
    if (!channel) throw new Error('Channel nicht gefunden');
    const out = this._replacing(channel, 'ticket_panel_message_ids');

    // Kategorien ohne Namen fliegen raus — sie würden im Panel als leerer
    // Button landen und Discord lehnt ihn ab.
    const rawCategories = this._parseJSON(this.getConfig('ticket_categories'), DEFAULT_TICKET_CATEGORIES);
    const categories = (Array.isArray(rawCategories) ? rawCategories : DEFAULT_TICKET_CATEGORIES)
      .filter(c => c && String(c.name || '').trim());
    if (categories.length === 0) throw new Error('Keine gültige Ticket-Kategorie konfiguriert');

    // Main info container
    const infoContainer = new ContainerBuilder()
      .setAccentColor(0x00ff88);

    infoContainer.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '# 🎫 Support & Tickets\n' +
        'Du brauchst Hilfe oder hast eine Anfrage? Erstelle ein Ticket und unser Team kümmert sich darum!'
      )
    );

    infoContainer.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

    infoContainer.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '### 📌 So funktioniert es\n' +
        '**1.** Wähle eine passende Kategorie aus den Buttons unten\n' +
        '**2.** Ein privater Kanal wird automatisch für dich erstellt\n' +
        '**3.** Beschreibe dein Anliegen so detailliert wie möglich\n' +
        '**4.** Unser Team wird sich schnellstmöglich bei dir melden'
      )
    );

    infoContainer.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

    // Build category descriptions
    const categoriesText = categories.map(cat =>
      `${cat.emoji || '📝'} **${cat.name}** — ${cat.description || 'Keine Beschreibung'}`
    ).join('\n');

    infoContainer.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `### 📂 Kategorien\n${categoriesText}`
      )
    );

    infoContainer.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

    infoContainer.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '### ⏱️ Bearbeitungszeit\n' +
        'Tickets werden in der Regel innerhalb von **24 Stunden** bearbeitet.\n' +
        'Bitte erstelle pro Anliegen nur **ein** Ticket.'
      )
    );

    // Category buttons
    const rows = [];
    let currentRow = new ActionRowBuilder();
    categories.forEach((cat, i) => {
      if (i > 0 && i % 5 === 0) {
        rows.push(currentRow);
        currentRow = new ActionRowBuilder();
      }
      const button = new ButtonBuilder()
        .setCustomId(`ticket_create_${cat.name}`)
        .setLabel(cat.name)
        .setStyle(ButtonStyle.Primary);
      if (cat.emoji) button.setEmoji(cat.emoji);
      currentRow.addComponents(button);
    });
    rows.push(currentRow);

    // Add button rows to container
    for (const row of rows) {
      infoContainer.addActionRowComponents(row);
    }

    const sent = await out.send({
      components: [infoContainer],
      flags: CV2_FLAGS,
    });

    await out.finish();
    this.log('ticket_panel', channelId, sent.id, null, { categories: categories.length });
    return sent.id;
  }

  // ── GitHub Notifications (Embeds – standardized) ──────────────

  async sendGitHubNotification(payload, event) {
    const channelId = this.getConfig('channel_github');
    if (!this.client || !this.isConnected || !channelId) return;

    // Repo-Allowlist: nur ausgewählte Repos posten.
    // Kein/ungültiger Wert => alle Repos (rückwärtskompatibel).
    const allowed = this._parseJSON(this.getConfig('github_repos'), null);
    const repoFull = payload.repository?.full_name;
    if (Array.isArray(allowed) && repoFull && !allowed.includes(repoFull)) {
      return;
    }

    try {
      const channel = await this.client.channels.fetch(channelId);
      if (!channel) return;

      let embed;

      // Pushes landen im Tagesbericht; Releases, Issues und PRs kommen sofort.
      if (event === 'push' && this.getConfig('digest_github') === 'true') {
        if (payload.commits?.length) {
          this._queueDigest('github', {
            repo: repoFull,
            compare: payload.compare || null,
            commits: payload.commits.map(c => c.message.split('\n')[0]),
          });
        }
        return;
      }

      if (event === 'push') {
        const commits = payload.commits || [];
        const commitList = commits.slice(0, 10).map(c =>
          `[\`${c.id.substring(0, 7)}\`](${c.url}) ${c.message.split('\n')[0]}`
        ).join('\n');

        embed = new EmbedBuilder()
          .setTitle(`Push: ${payload.repository.full_name}`)
          .setDescription(commitList || 'Keine Commits')
          .setColor(0x00ff88)
          .addFields({ name: 'Branch', value: payload.ref.replace('refs/heads/', ''), inline: true })
          .addFields({ name: 'Commits', value: String(commits.length), inline: true })
          .setAuthor({ name: payload.pusher?.name || 'Unknown', iconURL: payload.sender?.avatar_url })
          .setTimestamp()
          .setFooter({ text: 'GitHub Push' });

        if (payload.compare) embed.setURL(payload.compare);
      } else if (event === 'release') {
        embed = new EmbedBuilder()
          .setTitle(`Release: ${payload.release.tag_name}`)
          .setDescription(payload.release.body?.substring(0, 2000) || 'Keine Beschreibung')
          .setColor(0x00d4ff)
          .setURL(payload.release.html_url)
          .setAuthor({ name: payload.release.author?.login || 'Unknown', iconURL: payload.release.author?.avatar_url })
          .setTimestamp()
          .setFooter({ text: `${payload.repository.full_name}` });
      } else if (event === 'issues') {
        embed = new EmbedBuilder()
          .setTitle(`Issue ${payload.action}: #${payload.issue.number} ${payload.issue.title}`)
          .setDescription(payload.issue.body?.substring(0, 2000) || '')
          .setColor(payload.action === 'opened' ? 0x00ff88 : 0xff4444)
          .setURL(payload.issue.html_url)
          .setTimestamp()
          .setFooter({ text: `${payload.repository.full_name}` });
      } else if (event === 'pull_request') {
        embed = new EmbedBuilder()
          .setTitle(`PR ${payload.action}: #${payload.pull_request.number} ${payload.pull_request.title}`)
          .setDescription(payload.pull_request.body?.substring(0, 2000) || '')
          .setColor(payload.action === 'opened' ? 0x00d4ff : 0xffaa00)
          .setURL(payload.pull_request.html_url)
          .setTimestamp()
          .setFooter({ text: `${payload.repository.full_name}` });
      }

      if (embed) {
        const sent = await channel.send({ embeds: [embed] });
        this.log('github', channelId, sent.id, null, { event, repo: payload.repository?.full_name });
      }
    } catch (e) {
      console.error('GitHub notification error:', e.message);
    }
  }

  // ── Kundenanfrage-Benachrichtigung ────────────────────────────

  async sendRequestNotification(request, customer) {
    const channelId = this.getConfig('channel_requests');
    const enabled = this.getConfig('requests_enabled');
    if (!this.client || !this.isConnected || !channelId || enabled === 'false') return;

    const PROJECT_LABELS = {
      'webdesign': '🎨 Webdesign',
      'custom-app': '🛠️ Custom Anwendung',
      'discord-bot': '🤖 Discord Bot',
      'linux-setup': '🐧 Linux-Setup',
    };
    const BUDGET_LABELS = {
      'unter-500': 'Unter 500€',
      '500-1000': '500€ – 1.000€',
      '1000-2500': '1.000€ – 2.500€',
      'ueber-2500': 'Über 2.500€',
    };
    const TIMELINE_LABELS = {
      'asap': 'So schnell wie möglich',
      '1-2-wochen': '1-2 Wochen',
      '1-monat': '1 Monat',
      'flexibel': 'Flexibel',
    };

    try {
      const channel = await this.client.channels.fetch(channelId);
      if (!channel) return;

      const fields = [
        { name: '📋 Projektart', value: PROJECT_LABELS[request.project_type] || request.project_type || 'Unbekannt', inline: true },
        { name: '💶 Budget', value: BUDGET_LABELS[request.budget] || request.budget || 'k. A.', inline: true },
        { name: '⏱️ Zeitrahmen', value: TIMELINE_LABELS[request.timeline] || request.timeline || 'k. A.', inline: true },
      ];

      if (customer) {
        const kontakt = [];
        if (customer.name) kontakt.push(`**Name:** ${customer.name}`);
        if (customer.company) kontakt.push(`**Firma:** ${customer.company}`);
        if (customer.email) kontakt.push(`**E-Mail:** ${customer.email}`);
        if (customer.phone) kontakt.push(`**Telefon:** ${customer.phone}`);
        if (kontakt.length) fields.push({ name: '👤 Kunde', value: kontakt.join('\n'), inline: false });
      }

      if (request.description) {
        fields.push({ name: '📝 Beschreibung', value: String(request.description).substring(0, 1024), inline: false });
      }

      const embed = new EmbedBuilder()
        .setTitle('📩 Neue Projektanfrage')
        .setDescription(`Anfrage **#${request.id}** ist über das Portfolio eingegangen.`)
        .addFields(fields)
        .setColor(0x6366f1)
        .setTimestamp()
        .setFooter({ text: 'Mas0n1x Portfolio · Projektanfrage' });

      // Optionaler Rollen-Ping (z. B. Team/Admin)
      const pingRole = this.getConfig('requests_ping_role');
      const content = pingRole ? `<@&${pingRole}>` : undefined;

      const sent = await channel.send({ content, embeds: [embed] });
      this.log('request', channelId, sent.id, null, { requestId: request.id, projectType: request.project_type });
    } catch (e) {
      console.error('Request notification error:', e.message);
    }
  }

  // ══════════════════════════════════════════════════════════════════
  //  MEINE SERVER — Live-Status aus dem Homelab-Dashboard (Components V2)
  // ══════════════════════════════════════════════════════════════════

  // ── Homelab-Dashboard-Anbindung ───────────────────────────────
  // Nur lesend: das gemeinsame Runtime-Token, kein Benutzerkonto, kein Passwort.
  async _homelabFetch(endpoint) {
    const url = (process.env.HOMELAB_API_URL || this.getConfig('homelab_api_url') || '').replace(/\/+$/, '');
    const token = process.env.BOT_RUNTIME_TOKEN || '';
    if (!url || !token) throw new Error('Homelab-Anbindung nicht konfiguriert (URL oder BOT_RUNTIME_TOKEN fehlt)');
    const r = await fetch(`${url}${endpoint}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`Homelab-API-Fehler: ${r.status}`);
    return r.json();
  }

  async fetchHomelabServers() {
    const data = await this._homelabFetch('/api/intern/server-status');
    return Array.isArray(data?.servers) ? data.servers : [];
  }

  // ── Specs-Cache: hält Hardware-Specs, damit sie auch offline sichtbar bleiben ──
  _serverSpecsCache() {
    return this._parseJSON(this.getConfig('servers_specs_cache'), {}) || {};
  }

  _updateSpecsCache(servers) {
    const cache = this._serverSpecsCache();
    for (const s of servers) {
      if (s.online) {
        cache[s.id] = { name: s.name, host: s.host, cores: s.cores, memTotal: s.memTotal, diskTotal: s.diskTotal };
      }
    }
    this.setConfig('servers_specs_cache', JSON.stringify(cache));
    return cache;
  }

  // ── Formatierung ──────────────────────────────────────────────
  _fmtBytes(bytes) {
    if (!bytes || bytes <= 0) return '—';
    const gb = bytes / (1024 ** 3);
    if (gb >= 1024) return `${(gb / 1024).toFixed(1)} TB`;
    if (gb >= 10) return `${Math.round(gb)} GB`;
    return `${gb.toFixed(1)} GB`;
  }

  _bar(percent) {
    const p = Math.max(0, Math.min(100, Math.round(percent || 0)));
    const filled = Math.round(p / 10);
    return `${'█'.repeat(filled)}${'░'.repeat(10 - filled)} ${p}%`;
  }

  // Anzeigenamen für die öffentliche Nachricht (Provider-Namen aus dem Dashboard verbergen)
  _displayServerName(name) {
    const n = String(name || '');
    if (/host\s*unlimited/i.test(n)) return 'Masons VPS 1';
    if (/hast[-\s]?it/i.test(n)) return 'Masons VPS 2';
    return name;
  }

  // ── Nachricht bauen ───────────────────────────────────────────
  _buildServersComponents(servers, updatedUnix) {
    const cache = this._serverSpecsCache();
    const anyOnline = servers.some(s => s.online);

    const container = new ContainerBuilder().setAccentColor(anyOnline ? 0x00ff88 : 0xff4444);
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '# 🖥️ Meine Server\n' +
        'Live-Status & Specs meiner Infrastruktur — aktualisiert sich automatisch.'
      )
    );

    if (!servers.length) {
      container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent('*Aktuell sind keine Server konfiguriert.*')
      );
    }

    for (const s of servers) {
      const spec = cache[s.id] || {};
      const cores = s.cores ?? spec.cores ?? null;
      const memTotal = s.memTotal ?? spec.memTotal ?? null;
      const diskTotal = s.diskTotal ?? spec.diskTotal ?? null;

      container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

      const dot = s.online ? '🟢' : '🔴';
      let block = `## ${dot} ${this._displayServerName(s.name)}\n${s.online ? '**Online**' : '**Offline**'}`;
      if (s.online && typeof s.uptime === 'string' && s.uptime !== 'N/A') {
        block += `  ·  ⏱️ Uptime: ${s.uptime}`;
      }
      block += '\n';

      // Hardware-Specs
      const specs = [];
      if (cores) specs.push(`🔧 ${cores} vCPU`);
      if (memTotal) specs.push(`🧠 ${this._fmtBytes(memTotal)} RAM`);
      if (diskTotal) specs.push(`💾 ${this._fmtBytes(diskTotal)} Disk`);
      if (specs.length) block += `**Specs:** ${specs.join('  ·  ')}\n`;

      // Live-Auslastung (nur online)
      if (s.online) {
        block += `**CPU:** \`${this._bar(s.cpuPercent)}\`\n`;
        block += `**RAM:** \`${this._bar(s.memPercent)}\``;
        if (memTotal && s.memUsed) block += `  (${this._fmtBytes(s.memUsed)} / ${this._fmtBytes(memTotal)})`;
        block += '\n';
        if (s.diskPercent != null) block += `**Disk:** \`${this._bar(s.diskPercent)}\`\n`;
        if (s.maxTemp != null && s.maxTemp > 0) block += `**Temperatur:** ${Math.round(s.maxTemp)}°C\n`;
      } else {
        block += '-# ⚠️ Server nicht erreichbar — Live-Werte pausiert.\n';
        const seen = s.lastSeen ? Date.parse(s.lastSeen) : NaN;
        if (!isNaN(seen)) block += `-# Zuletzt gesehen: <t:${Math.floor(seen / 1000)}:R>\n`;
      }

      container.addTextDisplayComponents(new TextDisplayBuilder().setContent(block.trim()));
    }

    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
    const onlineCount = servers.filter(s => s.online).length;
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `-# ${onlineCount}/${servers.length} online  ·  🔄 Zuletzt aktualisiert <t:${updatedUnix}:R>`
      )
    );

    return [container];
  }

  // ── Posten (löscht vorherige Nachricht, startet Auto-Refresh) ──
  async sendServersEmbed(channelId) {
    if (!this.client || !this.isConnected) throw new Error('Bot nicht verbunden');

    const channel = await this.client.channels.fetch(channelId);
    if (!channel) throw new Error('Channel nicht gefunden');

    // Vorherige Nachricht(en) löschen -> immer genau eine saubere Nachricht
    const prev = this._parseJSON(this.getConfig('servers_message_ids'), []);
    if (Array.isArray(prev)) {
      for (const id of prev) {
        try { const m = await channel.messages.fetch(id); await m.delete(); } catch { /* schon weg */ }
      }
    }

    const servers = await this.fetchHomelabServers();
    this._updateSpecsCache(servers);
    const components = this._buildServersComponents(servers, Math.floor(Date.now() / 1000));
    const sent = await channel.send({ components, flags: CV2_FLAGS });

    this.setConfig('channel_servers', channelId);
    this.setConfig('servers_message_ids', JSON.stringify([sent.id]));
    this.log('servers', channelId, sent.id, null, { count: servers.length, online: servers.filter(s => s.online).length });

    this._startServersRefresh();
    return [sent.id];
  }

  // ── Auto-Refresh ──────────────────────────────────────────────
  _serversRefreshMs() {
    const sec = parseInt(this.getConfig('servers_refresh_seconds'), 10);
    return (Number.isFinite(sec) && sec >= 60 ? sec : 300) * 1000; // Minimum 60s
  }

  _startServersRefresh() {
    this._stopServersRefresh();
    if (this.getConfig('servers_autorefresh_enabled') === 'false') return;
    const channelId = this.getConfig('channel_servers');
    const ids = this._parseJSON(this.getConfig('servers_message_ids'), []);
    if (!channelId || !Array.isArray(ids) || !ids.length) return;

    this._serversInterval = setInterval(() => {
      this._refreshServersMessage().catch(e => console.error('Servers-Refresh:', e.message));
    }, this._serversRefreshMs());
    console.log(`Server-Status Auto-Refresh aktiv (alle ${this._serversRefreshMs() / 1000}s)`);
  }

  _stopServersRefresh() {
    if (this._serversInterval) {
      clearInterval(this._serversInterval);
      this._serversInterval = null;
    }
  }

  async _refreshServersMessage() {
    if (!this.client || !this.isConnected) return;
    const channelId = this.getConfig('channel_servers');
    const ids = this._parseJSON(this.getConfig('servers_message_ids'), []);
    if (!channelId || !Array.isArray(ids) || !ids.length) return;

    let channel;
    try { channel = await this.client.channels.fetch(channelId); } catch { return; }
    if (!channel) return;

    let msg;
    try {
      msg = await channel.messages.fetch(ids[0]);
    } catch {
      // Nachricht wurde gelöscht -> Refresh stoppen
      this._stopServersRefresh();
      return;
    }

    let servers;
    try {
      servers = await this.fetchHomelabServers();
    } catch (e) {
      console.error('Homelab-Fetch:', e.message);
      return; // Nachricht unverändert lassen, beim nächsten Tick erneut versuchen
    }

    this._updateSpecsCache(servers);
    const components = this._buildServersComponents(servers, Math.floor(Date.now() / 1000));
    await msg.edit({ components, flags: CV2_FLAGS });
  }

  // ══════════════════════════════════════════════════════════════════
  //  MINECRAFT — /minecraft Slash-Command (Live-Status, Auto-Refresh)
  // ══════════════════════════════════════════════════════════════════

  async _registerSlashCommands() {
    if (!this.client) return;
    try {
      const commands = [
        { name: 'minecraft', description: 'Postet den Live-Status des Minecraft-Servers' },
      ];
      const guildId = this.getConfig('guild_id');
      const guild = guildId ? this.client.guilds.cache.get(guildId) : null;
      if (guild) {
        await guild.commands.set(commands); // Guild-Commands sind sofort verfügbar
        console.log(`Slash-Commands registriert (Guild ${guild.name})`);
      } else {
        await this.client.application.commands.set(commands); // global (bis zu 1h Verzögerung)
        console.log('Slash-Commands global registriert');
      }
    } catch (e) {
      console.error('Slash-Command-Registrierung:', e.message);
    }
  }

  // Konfiguration
  _mcServerIp() {
    return this.getConfig('mc_server_ip') || process.env.MC_SERVER_IP || 'mas0n1x.online';
  }
  _mcMapUrl() {
    return this.getConfig('mc_map_url') || process.env.MC_MAP_URL || '';
  }
  _mcInfoUrl() {
    return this.getConfig('mc_info_url') || process.env.MC_INFO_URL || '';
  }

  // Live-Status über die öffentliche mcstatus.io-API
  async fetchMinecraftStatus() {
    const ip = this._mcServerIp();
    const r = await fetch(`https://api.mcstatus.io/v2/status/java/${encodeURIComponent(ip)}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'mas0n1x-portfolio' },
    });
    if (!r.ok) throw new Error(`mcstatus.io-Fehler: ${r.status}`);
    return r.json();
  }

  _buildMinecraftComponents(status, updatedUnix) {
    const ip = this._mcServerIp();
    const mapUrl = this._mcMapUrl();
    const infoUrl = this._mcInfoUrl();
    const online = !!status?.online;

    const container = new ContainerBuilder().setAccentColor(online ? 0x00ff88 : 0xff4444);
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '# ⛏️ Minecraft Server\n' +
        (online ? 'Der Server ist **online** — komm vorbei!' : 'Der Server ist aktuell **offline**.')
      )
    );

    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

    let info = `${online ? '🟢 **Online**' : '🔴 **Offline**'}\n`;
    info += `🌐 **Server-IP:** \`${ip}\`\n`;
    if (online) {
      const p = status.players || {};
      info += `👥 **Spieler:** ${p.online ?? 0} / ${p.max ?? '?'}\n`;
      if (status.version?.name_clean) info += `📦 **Version:** ${status.version.name_clean}\n`;
      const names = Array.isArray(p.list) ? p.list.map(x => x.name_clean).filter(Boolean) : [];
      if (names.length) {
        info += `🎮 **Gerade online:** ${names.slice(0, 20).join(', ')}${names.length > 20 ? ' …' : ''}\n`;
      }
    }
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(info.trim()));

    if (online && status.motd?.clean) {
      container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`-# ${String(status.motd.clean).replace(/\s+/g, ' ').trim().substring(0, 200)}`)
      );
    }

    if (mapUrl || infoUrl) {
      const buttons = [];
      if (mapUrl) buttons.push(new ButtonBuilder().setLabel('Live-Map öffnen').setEmoji('🗺️').setStyle(ButtonStyle.Link).setURL(mapUrl));
      if (infoUrl) buttons.push(new ButtonBuilder().setLabel('Server-Seite').setEmoji('🔗').setStyle(ButtonStyle.Link).setURL(infoUrl));
      container.addActionRowComponents(new ActionRowBuilder().addComponents(buttons));
    }

    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`-# 🔄 Zuletzt aktualisiert <t:${updatedUnix}:R>`)
    );

    return [container];
  }

  // Postet den Status in einen Kanal und startet den Auto-Refresh. Gemeinsame
  // Grundlage für den /minecraft-Befehl und die Steuerung im Dashboard.
  async sendMinecraftStatus(channelId, userId = null) {
    if (!this.client || !this.isConnected) throw new Error('Bot nicht verbunden');

    const channel = await this.client.channels.fetch(channelId);
    if (!channel) throw new Error('Channel nicht gefunden');

    // Vorherige Minecraft-Nachricht(en) löschen -> immer genau eine
    const prev = this._parseJSON(this.getConfig('mc_message_ids'), []);
    if (Array.isArray(prev)) {
      for (const id of prev) {
        try { const m = await channel.messages.fetch(id); await m.delete(); } catch { /* schon weg */ }
      }
    }

    const status = await this.fetchMinecraftStatus();
    const components = this._buildMinecraftComponents(status, Math.floor(Date.now() / 1000));
    const sent = await channel.send({ components, flags: CV2_FLAGS });

    this.setConfig('mc_channel', channel.id);
    this.setConfig('mc_message_ids', JSON.stringify([sent.id]));
    this.log('minecraft', channel.id, sent.id, userId, { online: !!status.online, players: status.players?.online });

    this._startMinecraftRefresh();
    return sent.id;
  }

  async _handleMinecraftCommand(interaction) {
    await interaction.deferReply({ flags: 64 }); // nur für den Aufrufer sichtbar
    try {
      await this.sendMinecraftStatus(interaction.channelId, interaction.user.id);
      await interaction.editReply({ content: '✅ Minecraft-Status gepostet — die Nachricht aktualisiert sich jetzt automatisch.' });
    } catch (e) {
      console.error('Minecraft-Command:', e.message);
      await interaction.editReply({ content: '❌ Konnte den Minecraft-Status nicht abrufen: ' + e.message }).catch(() => {});
    }
  }

  // ── Auto-Refresh ──────────────────────────────────────────────
  _minecraftRefreshMs() {
    const sec = parseInt(this.getConfig('mc_refresh_seconds'), 10);
    return (Number.isFinite(sec) && sec >= 60 ? sec : 120) * 1000; // Minimum 60s, Standard 120s
  }

  _startMinecraftRefresh() {
    this._stopMinecraftRefresh();
    if (this.getConfig('mc_autorefresh_enabled') === 'false') return;
    const channelId = this.getConfig('mc_channel');
    const ids = this._parseJSON(this.getConfig('mc_message_ids'), []);
    if (!channelId || !Array.isArray(ids) || !ids.length) return;

    this._minecraftInterval = setInterval(() => {
      this._refreshMinecraftMessage().catch(e => console.error('Minecraft-Refresh:', e.message));
    }, this._minecraftRefreshMs());
    console.log(`Minecraft-Status Auto-Refresh aktiv (alle ${this._minecraftRefreshMs() / 1000}s)`);
  }

  _stopMinecraftRefresh() {
    if (this._minecraftInterval) {
      clearInterval(this._minecraftInterval);
      this._minecraftInterval = null;
    }
  }

  async _refreshMinecraftMessage() {
    if (!this.client || !this.isConnected) return;
    const channelId = this.getConfig('mc_channel');
    const ids = this._parseJSON(this.getConfig('mc_message_ids'), []);
    if (!channelId || !Array.isArray(ids) || !ids.length) return;

    let channel;
    try { channel = await this.client.channels.fetch(channelId); } catch { return; }
    if (!channel) return;

    let msg;
    try {
      msg = await channel.messages.fetch(ids[0]);
    } catch {
      this._stopMinecraftRefresh(); // Nachricht gelöscht
      return;
    }

    let status;
    try {
      status = await this.fetchMinecraftStatus();
    } catch (e) {
      console.error('Minecraft-Fetch:', e.message);
      return; // beim nächsten Tick erneut
    }

    const components = this._buildMinecraftComponents(status, Math.floor(Date.now() / 1000));
    await msg.edit({ components, flags: CV2_FLAGS });
  }

  // ── Helpers ─────────────────────────────────────────────────────

  _parseJSON(str, fallback) {
    if (!str) return fallback;
    try { return JSON.parse(str); } catch { return fallback; }
  }

  _parseColor(color) {
    if (!color) return 0x00ff88;
    if (typeof color === 'number') return color;
    if (typeof color === 'string') {
      const hex = color.replace('#', '');
      return parseInt(hex, 16) || 0x00ff88;
    }
    return 0x00ff88;
  }
}

module.exports = DiscordBot;
