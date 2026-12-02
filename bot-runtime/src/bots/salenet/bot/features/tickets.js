const {
    EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
    PermissionFlagsBits, ChannelType, AttachmentBuilder, SnowflakeUtil
} = require('discord.js');
const db = require('../../config/db');
const Settings = require('../../models/Settings');

const CATEGORIES = [
    { id: 'support', label: 'Support', emoji: '🛠️' },
    { id: 'billing', label: 'Abrechnung', emoji: '💳' },
    { id: 'bug', label: 'Bug-Report', emoji: '🐛' },
    { id: 'other', label: 'Sonstiges', emoji: '💬' }
];

const insertTicket = db.prepare(`
    INSERT INTO tickets (channel_id, user_id, username, category, status)
    VALUES (?, ?, ?, ?, 'open')
`);
const closeTicket = db.prepare(`
    UPDATE tickets SET status = 'closed', closed_at = CURRENT_TIMESTAMP, closed_by = ?, transcript = ? WHERE channel_id = ?
`);
const getOpenTicketByChannel = db.prepare(`SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'`);

// /ticket-setup: postet die Panel-Message mit Open-Buttons
const postSetupPanel = async (interaction) => {
    const embed = new EmbedBuilder()
        .setColor(0xF97316)
        .setTitle('Support-Tickets')
        .setDescription('Klicke unten auf eine Kategorie um ein privates Ticket zu eröffnen. Nur du und das Support-Team können es sehen.');

    const row = new ActionRowBuilder().addComponents(
        CATEGORIES.map(c => new ButtonBuilder()
            .setCustomId(`ticket:open:${c.id}`)
            .setLabel(c.label)
            .setEmoji(c.emoji)
            .setStyle(ButtonStyle.Primary))
    );

    await interaction.channel.send({ embeds: [embed], components: [row] });
    await interaction.reply({ content: 'Panel wurde gepostet.', ephemeral: true });
};

// Button-Klick: erstellt Ticket-Channel
const handleOpenButton = async (interaction) => {
    const categoryId = interaction.customId.split(':')[2];
    const meta = CATEGORIES.find(c => c.id === categoryId) || CATEGORIES[0];

    // Existiert schon ein offenes Ticket dieses Users?
    const existing = db.prepare(`SELECT channel_id FROM tickets WHERE user_id = ? AND status = 'open'`).get(interaction.user.id);
    if (existing) {
        const ch = await interaction.guild.channels.fetch(existing.channel_id).catch(() => null);
        if (ch) {
            return interaction.reply({ content: `Du hast bereits ein offenes Ticket: <#${ch.id}>`, ephemeral: true });
        }
    }

    await interaction.deferReply({ ephemeral: true });

    const parentId = Settings.get('discord_ticket_category_id') || null;
    const supportRoleId = Settings.get('discord_ticket_support_role_id') || null;

    const overwrites = [
        { id: interaction.guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
        { id: interaction.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ReadMessageHistory] }
    ];
    if (supportRoleId) {
        overwrites.push({
            id: supportRoleId,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages]
        });
    }

    const channel = await interaction.guild.channels.create({
        name: `ticket-${interaction.user.username}-${categoryId}`.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 90),
        type: ChannelType.GuildText,
        parent: parentId || undefined,
        permissionOverwrites: overwrites,
        topic: `Ticket von ${interaction.user.tag} - Kategorie: ${meta.label}`
    }).catch(err => { throw err; });

    insertTicket.run(channel.id, interaction.user.id, interaction.user.tag, categoryId);

    const welcomeEmbed = new EmbedBuilder()
        .setColor(0xF97316)
        .setTitle(`${meta.emoji} ${meta.label}-Ticket`)
        .setDescription(`Hi <@${interaction.user.id}>, schildere bitte dein Anliegen. Das Team meldet sich gleich.\n\nUm das Ticket zu schließen: \`/ticket-close [reason]\` oder Button unten.`)
        .setTimestamp();
    const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ticket:close:${channel.id}`).setLabel('Ticket schließen').setEmoji('🔒').setStyle(ButtonStyle.Danger)
    );
    await channel.send({ content: supportRoleId ? `<@&${supportRoleId}>` : '', embeds: [welcomeEmbed], components: [closeRow] });

    await interaction.editReply({ content: `Ticket erstellt: <#${channel.id}>` });
};

const formatDuration = (ms) => {
    const min = Math.max(1, Math.round(ms / 60000));
    if (min < 60) return `${min} Min.`;
    const h = Math.floor(min / 60);
    return h < 24 ? `${h} Std. ${min % 60} Min.` : `${Math.floor(h / 24)} Tg. ${h % 24} Std.`;
};

const buildTranscript = async (channel) => {
    try {
        const messages = await channel.messages.fetch({ limit: 100 });
        return Array.from(messages.values()).reverse().map(m => {
            const parts = [];
            if (m.content) parts.push(m.content);
            for (const a of m.attachments.values()) parts.push(`[Anhang: ${a.url}]`);
            for (const e of m.embeds) if (e.title || e.description) parts.push(`[Embed: ${[e.title, e.description].filter(Boolean).join(' – ').slice(0, 300)}]`);
            return `[${m.createdAt.toISOString()}] ${m.author.tag}: ${parts.join(' ')}`;
        }).join('\n');
    } catch (err) {
        return '(Transcript-Fetch fehlgeschlagen: ' + err.message + ')';
    }
};

// Team-Kanal: Transkript als Datei + Kerndaten des Tickets
const postClosedLog = async (guild, ticket, closer, reason, transcript) => {
    const logId = Settings.get('discord_ticket_log_channel_id');
    if (!logId) return;
    try {
        const ch = await guild.channels.fetch(logId);
        const meta = CATEGORIES.find(c => c.id === ticket.category);
        const opened = new Date(String(ticket.created_at).replace(' ', 'T') + 'Z');
        const embed = new EmbedBuilder()
            .setColor(0x64748B)
            .setTitle(`🔒 Ticket #${ticket.id} geschlossen`)
            .addFields(
                { name: 'Kategorie', value: meta ? `${meta.emoji} ${meta.label}` : String(ticket.category || '-'), inline: true },
                { name: 'Von', value: `<@${ticket.user_id}>`, inline: true },
                { name: 'Geschlossen von', value: String(closer?.tag || 'system'), inline: true },
                { name: 'Dauer', value: Number.isNaN(opened.getTime()) ? '-' : formatDuration(Date.now() - opened.getTime()), inline: true },
                { name: 'Grund', value: String(reason || '—').slice(0, 1024), inline: true }
            )
            .setTimestamp();
        const file = new AttachmentBuilder(Buffer.from(transcript || '(leer)', 'utf-8'), { name: `ticket-${ticket.id}.txt` });
        await ch.send({ embeds: [embed], files: [file] });
    } catch (err) {
        console.error('[TICKET] Log fehlgeschlagen:', err.message);
    }
};

// DM an den Ersteller: Bewertung 1–5
const sendRatingRequest = async (client, ticket) => {
    try {
        const user = await client.users.fetch(ticket.user_id);
        const row = new ActionRowBuilder().addComponents(
            [1, 2, 3, 4, 5].map(n => new ButtonBuilder()
                .setCustomId(`ticket:rate:${ticket.id}:${n}`)
                .setLabel(`${n} ⭐`)
                .setStyle(n >= 4 ? ButtonStyle.Success : (n === 3 ? ButtonStyle.Secondary : ButtonStyle.Danger)))
        );
        const embed = new EmbedBuilder()
            .setColor(0xF97316)
            .setTitle('Wie war dein Support?')
            .setDescription(`Dein Ticket #${ticket.id} bei **LawNet** wurde geschlossen. Bewerte kurz, wie zufrieden du warst — das hilft uns, besser zu werden.`);
        await user.send({ embeds: [embed], components: [row] });
    } catch {
        // DMs deaktiviert — dann eben ohne Bewertung
    }
};

const handleRateButton = async (interaction) => {
    const [, , idStr, nStr] = interaction.customId.split(':');
    const id = Number(idStr), n = Number(nStr);
    if (!Number.isInteger(id) || !(n >= 1 && n <= 5)) return;
    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ? AND user_id = ?').get(id, interaction.user.id);
    if (!ticket) return interaction.reply({ content: 'Dieses Ticket gehört nicht zu dir.', ephemeral: true });
    if (ticket.rating) return interaction.update({ content: 'Du hast dieses Ticket bereits bewertet. Danke!', embeds: [], components: [] });
    db.prepare('UPDATE tickets SET rating = ? WHERE id = ?').run(n, id);
    await interaction.update({ content: `Danke für deine Bewertung: ${'⭐'.repeat(n)} 💚`, embeds: [], components: [] });
    const logId = Settings.get('discord_ticket_log_channel_id');
    if (logId) {
        try {
            const ch = await interaction.client.channels.fetch(logId);
            await ch.send({ embeds: [new EmbedBuilder()
                .setColor(n >= 4 ? 0x22C55E : (n === 3 ? 0xF59E0B : 0xDC2626))
                .setDescription(`${'⭐'.repeat(n)}${'☆'.repeat(5 - n)}  Bewertung für Ticket #${id} von <@${ticket.user_id}>`)
                .setTimestamp()] });
        } catch { /* egal */ }
    }
};

// /ticket-close oder Button: Transcript speichern, ins Team-Log, Bewertung anfragen, Channel löschen
const closeTicketByChannel = async (channel, closer, reason = null) => {
    const ticket = getOpenTicketByChannel.get(channel.id);
    if (!ticket) return { ok: false, reason: 'Kein offenes Ticket in diesem Channel' };

    let transcript = await buildTranscript(channel);
    if (reason) transcript += `\n\n--- Geschlossen wegen: ${reason}`;

    closeTicket.run(closer?.tag || 'system', transcript, channel.id);
    await postClosedLog(channel.guild, ticket, closer, reason, transcript);
    await sendRatingRequest(channel.client, ticket);

    try {
        await channel.send({ content: 'Ticket wird in 5 Sekunden geschlossen …' });
        setTimeout(() => channel.delete().catch(() => {}), 5000);
    } catch {}
    return { ok: true, ticket_id: ticket.id };
};

// ── Inaktive Tickets: nach 7 Tagen ohne Nachricht erinnern, nach weiteren 3 Tagen schließen ──
const DAY = 24 * 60 * 60 * 1000;
const REMIND_AFTER = 7 * DAY;
const CLOSE_AFTER_REMINDER = 3 * DAY;

const runInactivityCheck = async (client) => {
    const open = db.prepare("SELECT * FROM tickets WHERE status = 'open'").all();
    for (const t of open) {
        try {
            let ch;
            try {
                ch = await client.channels.fetch(t.channel_id);
            } catch (err) {
                // Kanal wurde manuell gelöscht → Ticket als geschlossen markieren
                if (err.code === 10003) {
                    db.prepare("UPDATE tickets SET status = 'closed', closed_at = CURRENT_TIMESTAMP, closed_by = 'system' WHERE id = ?").run(t.id);
                }
                continue;
            }
            if (!ch) continue;
            const lastId = ch.lastMessageId;
            const lastTs = lastId ? SnowflakeUtil.timestampFrom(lastId) : ch.createdTimestamp;

            if (t.reminder_msg_id) {
                if (lastId === t.reminder_msg_id) {
                    const remindedAt = new Date(String(t.reminded_at).replace(' ', 'T') + 'Z').getTime();
                    if (Date.now() - remindedAt >= CLOSE_AFTER_REMINDER) {
                        await closeTicketByChannel(ch, { tag: 'Auto-Close' }, 'Inaktivität (keine Antwort nach Erinnerung)');
                    }
                    continue;
                }
                // Es gab Aktivität nach der Erinnerung → Zähler zurücksetzen
                db.prepare('UPDATE tickets SET reminder_msg_id = NULL, reminded_at = NULL WHERE id = ?').run(t.id);
            }

            if (Date.now() - lastTs >= REMIND_AFTER) {
                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId(`ticket:close:${ch.id}`).setLabel('Jetzt schließen').setEmoji('🔒').setStyle(ButtonStyle.Secondary)
                );
                const msg = await ch.send({
                    content: `<@${t.user_id}>`,
                    embeds: [new EmbedBuilder()
                        .setColor(0xF59E0B)
                        .setTitle('⏳ Ist dein Anliegen erledigt?')
                        .setDescription('In diesem Ticket war seit 7 Tagen nichts mehr los. Antworte kurz hier, wenn du noch Hilfe brauchst — sonst schließen wir es in 3 Tagen automatisch.')],
                    components: [row]
                });
                db.prepare("UPDATE tickets SET reminder_msg_id = ?, reminded_at = datetime('now') WHERE id = ?").run(msg.id, t.id);
            }
        } catch (err) {
            console.error(`[TICKET] Inaktivitätsprüfung Ticket #${t.id}:`, err.message);
        }
    }
};

let _inactivityTimer = null;
const startInactivityWorker = (client) => {
    if (_inactivityTimer) return;
    setTimeout(() => runInactivityCheck(client).catch(e => console.error('[TICKET] Inaktivität:', e.message)), 60 * 1000).unref?.();
    _inactivityTimer = setInterval(() => {
        runInactivityCheck(client).catch(e => console.error('[TICKET] Inaktivität:', e.message));
    }, 60 * 60 * 1000);
    _inactivityTimer.unref?.();
};

const handleCloseCommand = async (interaction) => {
    const reason = interaction.options.getString('reason');
    const result = await closeTicketByChannel(interaction.channel, interaction.user, reason);
    if (!result.ok) return interaction.reply({ content: result.reason, ephemeral: true });
    await interaction.reply({ content: 'Ticket wird geschlossen.' });
};

const handleCloseButton = async (interaction) => {
    const result = await closeTicketByChannel(interaction.channel, interaction.user);
    if (!result.ok) return interaction.reply({ content: result.reason, ephemeral: true });
    await interaction.reply({ content: 'Ticket wird geschlossen.' });
};

module.exports = { startInactivityWorker, runInactivityCheck, handleRateButton, postSetupPanel, handleOpenButton, handleCloseCommand, handleCloseButton, closeTicketByChannel, CATEGORIES };
