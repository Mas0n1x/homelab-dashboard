// SaleNet -> Discord Content-Poster
// Postet kuratierte Inhalte (Regeln, Produkte, Links, Server-Status) in Discord-Channels.
// Regeln/Links/Titel kommen aus den Settings (im Admin pflegbar), Produkte aus der DB,
// der Server-Status ist eine sich selbst aktualisierende ("sticky") Nachricht.

const { EmbedBuilder } = require('discord.js');
const Settings = require('../models/Settings');
const Product = require('../models/Product');
const db = require('../config/db');
const { state } = require('../bot/state');

const PRIMARY = 0xF97316; // Brand-Orange
const SITE_URL_DEFAULT = 'https://lawnet.dev';

// Die globale Sanitize-Middleware escaped ' " ; \ im Body. Für die Discord-Ausgabe
// machen wir das wieder rückgängig, damit Apostrophe & Co. sauber dargestellt werden.
const clean = (s) => (s == null ? '' : String(s).replace(/\\(['";\\])/g, '$1'));

// Häufige HTML-Entities -> echte Zeichen (manche Produktnamen sind als Entities gepflegt).
const decodeEntities = (s) => clean(s)
    .replace(/&auml;/g, 'ä').replace(/&ouml;/g, 'ö').replace(/&uuml;/g, 'ü')
    .replace(/&Auml;/g, 'Ä').replace(/&Ouml;/g, 'Ö').replace(/&Uuml;/g, 'Ü')
    .replace(/&szlig;/g, 'ß').replace(/&euro;/g, '€')
    .replace(/&mdash;/g, '—').replace(/&ndash;/g, '–')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const siteUrl = () => (Settings.get('site_url') || SITE_URL_DEFAULT).replace(/\/$/, '');

const fmtPrice = (n) => {
    if (n == null || n === '') return null;
    const num = Number(n);
    if (!Number.isFinite(num)) return null;
    return num.toFixed(2).replace('.', ',') + ' €';
};

// ---------------------------------------------------------------------------
// Embed-Builder
// ---------------------------------------------------------------------------

const buildRulesEmbed = () => {
    const title = decodeEntities(Settings.get('content_rules_title')) || '📜 Server-Regeln';
    const body = decodeEntities(Settings.get('content_rules_text'));
    const embed = new EmbedBuilder()
        .setColor(PRIMARY)
        .setTitle(title.slice(0, 256))
        .setDescription((body || '*Es wurden noch keine Regeln hinterlegt.*').slice(0, 4096))
        .setTimestamp()
        .setFooter({ text: 'LawNet' });
    return embed;
};

const TYPE_LABELS = {
    package: '📦 Pakete',
    module: '🧩 Module',
    addon: '➕ Add-ons',
    service: '🛠️ Services'
};

const buildProductsEmbeds = () => {
    const products = Product.findAll(true); // nur aktive
    if (!products.length) {
        return [new EmbedBuilder()
            .setColor(PRIMARY)
            .setTitle('🛒 Unsere Produkte')
            .setDescription('*Aktuell sind keine Produkte aktiv.*')
            .setTimestamp()];
    }

    // Nach Typ gruppieren (Reihenfolge wie in TYPE_LABELS, Rest hinten)
    const groups = {};
    for (const p of products) {
        const key = p.type || 'sonstige';
        (groups[key] = groups[key] || []).push(p);
    }
    const orderedTypes = [
        ...Object.keys(TYPE_LABELS).filter(t => groups[t]),
        ...Object.keys(groups).filter(t => !(t in TYPE_LABELS))
    ];

    const url = siteUrl();
    const embeds = [];
    for (const type of orderedTypes) {
        const list = groups[type].slice(0, 25); // Discord: max 25 Fields
        const label = TYPE_LABELS[type] || ('🔹 ' + type.charAt(0).toUpperCase() + type.slice(1));
        const embed = new EmbedBuilder()
            .setColor(PRIMARY)
            .setTitle(label)
            // Eindeutige URL je Typ: Discord fasst mehrere Embeds einer Nachricht
            // mit identischer URL sonst zu einem zusammen (nur das erste bliebe sichtbar).
            .setURL(`${url}/?cat=${encodeURIComponent(type)}#preise`);

        for (const p of list) {
            const monthly = fmtPrice(p.monthly_price);
            const yearly = fmtPrice(p.yearly_price);
            const priceLine = monthly
                ? `**${monthly}**/Monat` + (yearly ? ` · ${yearly}/Jahr` : '')
                : (yearly ? `**${yearly}**/Jahr` : '*Preis auf Anfrage*');
            const desc = decodeEntities(p.description).slice(0, 180);
            const icon = (p.icon && /\p{Emoji}/u.test(p.icon)) ? p.icon + ' ' : '';
            const value = `${desc ? desc + '\n' : ''}${priceLine}\n[Zum Shop](${url}/#preise)`;
            embed.addFields({ name: `${icon}${decodeEntities(p.name)}`.slice(0, 256), value: value.slice(0, 1024) });
        }
        embed.setTimestamp().setFooter({ text: 'LawNet — ' + url.replace(/^https?:\/\//, '') });
        embeds.push(embed);
    }
    return embeds.slice(0, 10); // Discord: max 10 Embeds pro Nachricht
};

// Parst die Links-Setting: eine Zeile je Link im Format
// "Label | https://url"  oder  "Label | https://url | optionale Beschreibung".
const parseLinks = () => {
    const raw = decodeEntities(Settings.get('content_links_text'));
    if (!raw.trim()) return [];
    return raw.split('\n').map(line => {
        if (!line.trim()) return null;
        const parts = line.split('|').map(s => s.trim());
        const [label, href, desc] = [parts[0], parts[1], parts.slice(2).join(' | ').trim()];
        if (!label || !/^https?:\/\//i.test(href || '')) return null;
        return { label, href, desc };
    }).filter(Boolean);
};

const buildLinksEmbed = () => {
    const title = decodeEntities(Settings.get('content_links_title')) || '🔗 Wichtige Links';
    const links = parseLinks();
    const embed = new EmbedBuilder()
        .setColor(PRIMARY)
        .setTitle(title.slice(0, 256))
        .setTimestamp()
        .setFooter({ text: 'LawNet — ' + siteUrl().replace(/^https?:\/\//, '') });

    if (!links.length) {
        embed.setDescription('*Es wurden noch keine Links hinterlegt.*');
        return embed;
    }
    // Schönere Darstellung: fett verlinktes Label, optional Beschreibung darunter,
    // Leerzeile zwischen den Einträgen.
    const desc = links.map(l => l.desc
        ? `**[${l.label}](${l.href})**\n${l.desc}`
        : `**[${l.label}](${l.href})**`
    ).join('\n\n');
    embed.setDescription(desc.slice(0, 4096));
    return embed;
};

const formatUptime = (secs) => {
    const d = Math.floor(secs / 86400);
    const h = Math.floor((secs % 86400) / 3600);
    const m = Math.floor((secs % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m`;
    return `${Math.floor(secs)}s`;
};

// Server-Status = Health der SaleNet-Plattform (nicht der FiveM-Server).
// Der Bot läuft getrennt von SaleNet — der Zustand kommt deshalb aus der
// öffentlichen Status-API der Website, nicht aus lokalen Prüfungen.
const fetchSiteHealth = async () => {
    const started = Date.now();
    try {
        const r = await fetch(`${siteUrl()}/api/public/status`, { signal: AbortSignal.timeout(8000) });
        const ms = Date.now() - started;
        if (!r.ok) return { reachable: false, ms, incidents: [] };
        const data = await r.json();
        return {
            reachable: true,
            ms,
            overall: data.overall || 'operational',
            incidents: Array.isArray(data.incidents) ? data.incidents.filter(i => !i.resolved_at) : []
        };
    } catch {
        return { reachable: false, ms: Date.now() - started, incidents: [] };
    }
};

// Wartungsfenster aus den Settings (Unix-Sekunden). Sichtbar, bis es vorbei ist.
const getActiveMaintenance = () => {
    const start = Number(Settings.get('maintenance_start'));
    const end = Number(Settings.get('maintenance_end'));
    if (!start || !end || end * 1000 < Date.now()) return null;
    return { title: decodeEntities(Settings.get('maintenance_title')) || 'Wartungsarbeiten', start, end };
};

const buildStatusEmbed = async () => {
    const title = decodeEntities(Settings.get('content_status_title')) || '📡 LawNet — Systemstatus';
    const site = await fetchSiteHealth();
    const botOnline = state.status === 'online';
    const openIncidents = site.incidents.slice(0, 5);
    const hasMajor = openIncidents.some(i => i.severity === 'major') || site.overall === 'major_outage';

    const operational = site.reachable && botOnline && site.overall === 'operational' && openIncidents.length === 0;
    const headline = !site.reachable
        ? '🔴  **Website nicht erreichbar**'
        : operational
            ? '🟢  **Alle Systeme betriebsbereit**'
            : hasMajor
                ? '🔴  **Größere Störung**'
                : '🟡  **Eingeschränkter Betrieb**';

    const embed = new EmbedBuilder()
        .setColor(!site.reachable || hasMajor ? 0xDC2626 : (operational ? 0x22C55E : 0xF59E0B))
        .setTitle(title.slice(0, 256))
        .setDescription(`${headline}\n​`)
        .addFields(
            { name: '🌐 Website & Shop', value: site.reachable ? `🟢 Betriebsbereit · ${site.ms} ms` : '🔴 Gestört', inline: true },
            { name: '🤖 Discord-Bot', value: botOnline ? '🟢 Online' : `🔴 ${state.status || 'Offline'}`, inline: true },
            { name: '📊 Status-Seite', value: `[Öffnen](${siteUrl()}/status)`, inline: true }
        );

    if (openIncidents.length) {
        embed.addFields({
            name: '⚠️ Aktive Störungen',
            value: openIncidents.map(i => `• **${decodeEntities(i.title)}** — ${i.severity || 'minor'} · ${i.status || '-'}`).join('\n').slice(0, 1024)
        });
    }

    const maint = getActiveMaintenance();
    if (maint) {
        embed.addFields({
            name: '🛠️ Geplante Wartung',
            value: `**${maint.title}**\n<t:${maint.start}:F> bis <t:${maint.end}:t> (<t:${maint.start}:R>)`.slice(0, 1024)
        });
    }

    embed.setTimestamp().setFooter({ text: 'Aktualisiert automatisch alle 2 Minuten' });
    return embed;
};

// ---------------------------------------------------------------------------
// Posting
// ---------------------------------------------------------------------------

const fetchTextChannel = async (channelId) => {
    if (!channelId) throw new Error('Kein Channel ausgewählt');
    if (!state.client || state.status !== 'online') throw new Error('Bot ist nicht online');
    const channel = await state.client.channels.fetch(channelId);
    if (!channel || !channel.isTextBased()) throw new Error('Channel nicht erreichbar oder nicht textbasiert');
    return channel;
};

// Produkte stammen aus SaleNet (eigene DB, anderer Host) — vor jedem Posten
// aus der öffentlichen Shop-API in die lokale Tabelle spiegeln. Nicht mehr
// im Shop geführte Produkte werden deaktiviert.
const syncProducts = async () => {
    const url = (process.env.SALENET_PRODUCTS_URL || `${siteUrl()}/api/public/products`).trim();
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`SaleNet-API Fehler: ${r.status}`);
    const list = await r.json();
    const products = Array.isArray(list) ? list : (list.products || []);
    if (!products.length) throw new Error('SaleNet lieferte keine Produkte — Sync abgebrochen');
    const ids = new Set();
    let n = 0;
    for (const p of products) {
        const data = {
            id: p.id, type: p.type, name: p.name, description: p.description || '',
            monthly_price: p.monthly_price, yearly_price: p.yearly_price,
            stripe_monthly_price_id: p.stripe_monthly_price_id, stripe_yearly_price_id: p.stripe_yearly_price_id,
            features: p.features || '', position: p.position || 0, icon: p.icon || '',
        };
        if (Product.findById(p.id)) Product.update(p.id, data); else Product.create(data);
        ids.add(p.id);
        n++;
    }
    for (const old of Product.findAll(false)) {
        if (!ids.has(old.id)) db.prepare('UPDATE products SET is_active = 0 WHERE id = ?').run(old.id);
    }
    return n;
};

// Inhalts-Kanäle zeigen genau eine aktuelle Version: eigene ältere Nachrichten
// des Bots vorher entfernen, damit nichts Veraltetes stehen bleibt.
const clearOwnMessages = async (ch) => {
    try {
        const msgs = await ch.messages.fetch({ limit: 50 });
        for (const m of msgs.values()) {
            if (m.author.id === state.client.user.id) await m.delete().catch(() => {});
        }
    } catch (e) {
        console.warn('[CONTENT] Alte Nachrichten nicht entfernt:', e.message);
    }
};

const postRules = async (channelId) => {
    const ch = await fetchTextChannel(channelId || Settings.get('content_rules_channel_id'));
    await clearOwnMessages(ch);
    const payload = { embeds: [buildRulesEmbed()] };
    // Mit gesetzter Kundenrolle hängt unter den Regeln der Verifizieren-Button
    if (Settings.get('discord_verify_role_id')) payload.components = [require('../bot/features/verify').buildVerifyRow()];
    await ch.send(payload);
};

const postProducts = async (channelId) => {
    const ch = await fetchTextChannel(channelId || Settings.get('content_products_channel_id'));
    await syncProducts();
    await clearOwnMessages(ch);
    await ch.send({ embeds: buildProductsEmbeds() });
};

const postLinks = async (channelId) => {
    const ch = await fetchTextChannel(channelId || Settings.get('content_links_channel_id'));
    await clearOwnMessages(ch);
    await ch.send({ embeds: [buildLinksEmbed()] });
};

// Sticky-Status: editiert die bestehende Nachricht, sonst wird eine neue erstellt
// und ihre ID in den Settings gemerkt. Gibt die Message-ID zurück.
const postOrUpdateStatus = async (channelId) => {
    const targetChannel = channelId || Settings.get('content_status_channel_id');
    const ch = await fetchTextChannel(targetChannel);
    const embed = await buildStatusEmbed();
    const savedChannel = Settings.get('content_status_channel_id');
    const messageId = Settings.get('content_status_message_id');

    // Vorhandene Sticky-Message nur editieren, wenn sie im selben Channel liegt
    if (messageId && savedChannel === ch.id) {
        try {
            const msg = await ch.messages.fetch(messageId);
            await msg.edit({ embeds: [embed] });
            return messageId;
        } catch {
            // Message wurde gelöscht -> neu posten
        }
    }
    const sent = await ch.send({ embeds: [embed] });
    Settings.set('content_status_message_id', sent.id);
    return sent.id;
};

// Wartung ankündigen: Embed in den Ankündigungskanal, Fenster merken (Status-Embed zeigt es an).
const postMaintenance = async ({ title, start, end, description }) => {
    const startSec = Math.floor(new Date(start).getTime() / 1000);
    const endSec = Math.floor(new Date(end).getTime() / 1000);
    if (!startSec || !endSec) throw new Error('Beginn und Ende müssen gültige Zeitpunkte sein');
    if (endSec <= startSec) throw new Error('Das Ende muss nach dem Beginn liegen');
    const name = String(title || '').trim().slice(0, 100) || 'Wartungsarbeiten';
    const ch = await fetchTextChannel(Settings.get('content_announce_channel_id'));
    const embed = new EmbedBuilder()
        .setColor(0xF59E0B)
        .setTitle(`🛠️ ${name}`)
        .addFields(
            { name: 'Beginn', value: `<t:${startSec}:F>\n(<t:${startSec}:R>)`, inline: true },
            { name: 'Ende', value: `<t:${endSec}:F>`, inline: true }
        )
        .setFooter({ text: 'LawNet' })
        .setTimestamp();
    const text = String(description || '').trim();
    if (text) embed.setDescription(text.slice(0, 2000));
    const sent = await ch.send({ embeds: [embed] });
    Settings.set('maintenance_title', name);
    Settings.set('maintenance_start', String(startSec));
    Settings.set('maintenance_end', String(endSec));
    postOrUpdateStatus().catch(() => {});
    return sent.id;
};

const clearMaintenance = async ({ announce } = {}) => {
    const had = getActiveMaintenance();
    Settings.set('maintenance_start', '');
    Settings.set('maintenance_end', '');
    if (announce && had) {
        const ch = await fetchTextChannel(Settings.get('content_announce_channel_id'));
        await ch.send({ embeds: [new EmbedBuilder().setColor(0x22C55E).setTitle('✅ Wartung abgeschlossen').setDescription(`**${had.title}** ist beendet. Alle Systeme sind wieder verfügbar.`).setTimestamp()] });
    }
    postOrUpdateStatus().catch(() => {});
    return !!had;
};

// Hintergrund-Worker: aktualisiert die Sticky-Status-Nachricht periodisch.
let _statusInterval = null;
const startStatusUpdater = () => {
    if (_statusInterval) return;
    const INTERVAL_MS = 120000; // 2 Minuten
    _statusInterval = setInterval(() => {
        try {
            if (Settings.get('content_status_auto') !== '1') return;
            if (!Settings.get('content_status_channel_id')) return;
            if (!state.client || state.status !== 'online') return;
            postOrUpdateStatus().catch(err => console.error('[CONTENT] status auto-update:', err.message));
        } catch (err) {
            console.error('[CONTENT] status updater:', err.message);
        }
    }, INTERVAL_MS);
    if (_statusInterval.unref) _statusInterval.unref();
};

// Freie Ankündigung (aus dem SaleNet-Admin): Markdown-Text in den Ankündigungskanal.
// ping: 'none' | 'everyone'. publish: in Ankündigungskanälen an folgende Server weitergeben.
const postAnnouncement = async ({ title, text, ping = 'none', publish = false }) => {
    const body = String(text || '').trim();
    if (!body) throw new Error('Text fehlt');
    const head = String(title || '').trim();
    let content = (head ? `## ${head.slice(0, 120)}\n\n` : '') + body;
    if (ping === 'everyone') content = '@everyone\n' + content;
    if (content.length > 2000) throw new Error(`Zu lang: ${content.length} von 2000 Zeichen`);
    const ch = await fetchTextChannel(Settings.get('content_announce_channel_id'));
    const sent = await ch.send({ content, allowedMentions: { parse: ping === 'everyone' ? ['everyone'] : [] } });
    let published = false;
    if (publish && ch.type === 5) { // GuildAnnouncement
        try { await sent.crosspost(); published = true; } catch (e) { console.warn('[CONTENT] Veröffentlichen fehlgeschlagen:', e.message); }
    }
    return { id: sent.id, url: sent.url, published };
};

// Überblick für den SaleNet-Admin: Bot online? Welche Kanäle sind eingestellt? Laufende Wartung?
const discordOverview = async () => {
    const keys = { announce: 'content_announce_channel_id', rules: 'content_rules_channel_id', products: 'content_products_channel_id', links: 'content_links_channel_id', status: 'content_status_channel_id' };
    const channels = {};
    for (const [k, key] of Object.entries(keys)) {
        const id = Settings.get(key);
        let name = null;
        if (id && state.client && state.status === 'online') {
            try { name = (await state.client.channels.fetch(id))?.name || null; } catch (e) { name = null; }
        }
        channels[k] = id ? { id, name } : null;
    }
    return {
        online: state.status === 'online',
        guild: state.guild ? state.guild.name : null,
        channels,
        maintenance: getActiveMaintenance(),
    };
};

module.exports = {
    postAnnouncement,
    discordOverview,
    buildRulesEmbed,
    buildProductsEmbeds,
    buildLinksEmbed,
    buildStatusEmbed,
    postRules,
    postProducts,
    syncProducts,
    postLinks,
    postOrUpdateStatus,
    postMaintenance,
    clearMaintenance,
    getActiveMaintenance,
    startStatusUpdater
};
