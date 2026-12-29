// SaleNet -> Discord-Notifier
// Schickt Embeds in konfigurierbare Channels bei Sales-Events.
// Alle Funktionen sind fire-and-forget (nicht-blockierend); Fehler werden geloggt aber nie geworfen.

const { EmbedBuilder } = require('discord.js');
const Settings = require('../models/Settings');
const { state } = require('../bot/state');

// Wer bei wichtigen Meldungen markiert wird: Einstellung, sonst der Server-Inhaber.
const mentionId = () => {
    const id = String(Settings.get('discord_notify_mention_user_id') || state.guild?.ownerId || '');
    return /^\d{5,25}$/.test(id) ? id : null;
};

const safeSend = async (channelId, embed, { ping = true } = {}) => {
    if (!channelId) return;
    if (!state.client || state.status !== 'online') return;
    try {
        const channel = await state.client.channels.fetch(channelId);
        if (!channel || !channel.isTextBased()) return;
        const id = ping ? mentionId() : null;
        await channel.send({
            ...(id ? { content: `<@${id}>` } : {}),
            embeds: [embed],
            // Nur diese eine Person, nie Erwähnungen aus Kundentexten
            allowedMentions: { users: id ? [id] : [] },
        });
    } catch (err) {
        console.error('[NOTIFIER] send failed:', err.message);
    }
};

const notifyNewOrder = (order) => {
    const channelId = Settings.get('discord_notify_orders_channel_id');
    if (!channelId) return;
    const embed = new EmbedBuilder()
        .setColor(0x10B981)
        .setTitle('Neue Bestellung')
        .addFields(
            { name: 'Paket', value: String(order.package_name || '-'), inline: true },
            { name: 'Betrag', value: String(order.price || '-'), inline: true },
            { name: 'Zyklus', value: String(order.billing_cycle || '-'), inline: true },
            { name: 'Kunde', value: `${order.customer_name || '-'}\n${order.customer_email || '-'}` }
        )
        .setTimestamp()
        .setFooter({ text: `Order #${order.id || '?'}` });
    safeSend(channelId, embed);
};

const notifyNewContact = (contact) => {
    const channelId = Settings.get('discord_notify_contacts_channel_id');
    if (!channelId) return;
    const embed = new EmbedBuilder()
        .setColor(0x3B82F6)
        .setTitle('Neue Kontakt-Anfrage')
        .addFields(
            { name: 'Name', value: String(contact.name || '-'), inline: true },
            { name: 'E-Mail', value: String(contact.email || '-'), inline: true },
            { name: 'Betreff', value: String(contact.subject || '-') },
            { name: 'Nachricht', value: String(contact.message || '-').slice(0, 1024) }
        )
        .setTimestamp()
        .setFooter({ text: `Anfrage #${contact.id || '?'}` });
    safeSend(channelId, embed);
};

const notifyNewAffiliate = (aff) => {
    const channelId = Settings.get('discord_notify_affiliates_channel_id');
    if (!channelId) return;
    const embed = new EmbedBuilder()
        .setColor(0x8B5CF6)
        .setTitle('Neuer Affiliate-Antrag')
        .addFields(
            { name: 'Name', value: String(aff.name || '-'), inline: true },
            { name: 'E-Mail', value: String(aff.email || '-'), inline: true },
            { name: 'Code', value: String(aff.code || '-'), inline: true },
            { name: 'Notizen', value: String(aff.notes || '-').slice(0, 1024) }
        )
        .setTimestamp()
        .setFooter({ text: `Affiliate #${aff.id || '?'} · Status: ${aff.status || 'pending'}` });
    safeSend(channelId, embed);
};

const notifyIncident = (incident, type = 'created') => {
    const channelId = Settings.get('discord_notify_incidents_channel_id');
    if (!channelId) return;
    const color = type === 'resolved' ? 0x10B981 : (incident.severity === 'major' ? 0xDC2626 : 0xF59E0B);
    const title = type === 'resolved' ? 'Störung behoben' : `Neue Störung (${incident.severity || 'minor'})`;
    const embed = new EmbedBuilder()
        .setColor(color)
        .setTitle(title)
        .addFields(
            { name: 'Titel', value: String(incident.title || '-') },
            { name: 'Status', value: String(incident.status || '-'), inline: true },
            { name: 'Schweregrad', value: String(incident.severity || '-'), inline: true }
        )
        .setTimestamp()
        .setFooter({ text: `Störung #${incident.id || '?'}` });
    if (incident.description) {
        embed.addFields({ name: 'Beschreibung', value: String(incident.description).slice(0, 1024) });
    }
    safeSend(channelId, embed);
};

// Lebenszyklus-Ereignisse (Kündigung, Verlängerung, Zahlungsproblem, neue Instanz).
// Zahlungsprobleme und Kündigungen gehen in den Incident-Kanal, der Rest zu den Bestellungen.
const LIFECYCLE = {
    cancellation: { title: 'Kündigung eingegangen', color: 0xF59E0B, key: 'discord_notify_incidents_channel_id' },
    subscription_cancelled: { title: 'Abo beendet', color: 0xDC2626, key: 'discord_notify_incidents_channel_id' },
    payment_failed: { title: 'Zahlung fehlgeschlagen', color: 0xDC2626, key: 'discord_notify_incidents_channel_id' },
    subscription_renewed: { title: 'Abo verlängert', color: 0x10B981, key: 'discord_notify_orders_channel_id', ping: false },
    // Kommt direkt nach der Bestellung, die schon markiert hat
    instance_created: { title: 'Neue Instanz angelegt', color: 0x3B82F6, key: 'discord_notify_orders_channel_id', ping: false },
    instance_ready: { title: 'Instanz wartet auf deine Freigabe', color: 0xFF4D7D, key: 'discord_notify_orders_channel_id' },
    instance_live: { title: 'Instanz läuft', color: 0x10B981, key: 'discord_notify_orders_channel_id', ping: false },
    instance_failed: { title: 'Instanz ließ sich nicht einrichten', color: 0xDC2626, key: 'discord_notify_incidents_channel_id' },
    support_ticket: { title: 'Support-Anfrage im Kundenportal', color: 0x6AA6FF, key: 'discord_notify_contacts_channel_id' },
};
const LIFECYCLE_LABELS = {
    name: 'Name', customer_email: 'Kunde', email: 'E-Mail', contract_type: 'Vertrag', cancel_type: 'Art',
    cancel_date: 'Zum', attempt: 'Versuch', amount_due: 'Betrag (€)', licenses: 'Lizenzen',
    host: 'Adresse', category: 'Bereich', subject: 'Betreff', message: 'Nachricht', error: 'Fehler', modules: 'Module', instance_id: 'Instanz', stripe_subscription_id: 'Abo-ID',
};
const notifyLifecycle = (type, payload) => {
    const def = LIFECYCLE[type];
    if (!def) return;
    const channelId = Settings.get(def.key);
    if (!channelId) return;
    const fields = Object.entries(LIFECYCLE_LABELS)
        .filter(([k]) => payload[k] != null && payload[k] !== '')
        .map(([k, label]) => ({
            name: label,
            value: String(Array.isArray(payload[k]) ? payload[k].join(', ') : payload[k]).slice(0, 1024),
            inline: true,
        }));
    const embed = new EmbedBuilder().setColor(def.color).setTitle(def.title).setTimestamp();
    if (fields.length) embed.addFields(fields.slice(0, 25));
    safeSend(channelId, embed, { ping: def.ping !== false });
};

const sendTestNotification = async (channelId) => {
    if (!channelId) throw new Error('channelId fehlt');
    if (!state.client || state.status !== 'online') throw new Error('Bot ist nicht online');
    const channel = await state.client.channels.fetch(channelId);
    if (!channel || !channel.isTextBased()) throw new Error('Channel nicht erreichbar oder nicht textbasiert');
    const embed = new EmbedBuilder()
        .setColor(0xF97316)
        .setTitle('Testbenachrichtigung')
        .setDescription('Dieser Kanal ist erfolgreich an SaleNet angebunden.')
        .setTimestamp();
    await channel.send({ embeds: [embed] });
};

module.exports = {
    notifyNewOrder,
    notifyNewContact,
    notifyNewAffiliate,
    notifyIncident,
    notifyLifecycle,
    sendTestNotification
};
