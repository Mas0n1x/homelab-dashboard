// Verifizierung: Button unter den Regeln → Kundenrolle, damit die Kanäle freigeschaltet werden.
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const Settings = require('../../models/Settings');
const { logEvent } = require('../logger');

const VERIFY_BUTTON_ID = 'verify:accept';

const buildVerifyRow = () => new ActionRowBuilder().addComponents(
    new ButtonBuilder()
        .setCustomId(VERIFY_BUTTON_ID)
        .setLabel('Regeln akzeptieren & verifizieren')
        .setEmoji('✅')
        .setStyle(ButtonStyle.Success)
);

const handleVerifyButton = async (interaction) => {
    const roleId = Settings.get('discord_verify_role_id');
    if (!roleId) {
        return interaction.reply({ content: 'Die Verifizierung ist gerade nicht eingerichtet. Bitte melde dich beim Team.', ephemeral: true });
    }
    const member = interaction.member;
    if (member.roles.cache.has(roleId)) {
        return interaction.reply({ content: 'Du bist bereits verifiziert. Viel Spaß auf dem Server! 🎉', ephemeral: true });
    }
    try {
        await member.roles.add(roleId, 'Verifizierung: Regeln akzeptiert');
    } catch (err) {
        console.error('[VERIFY] Rolle konnte nicht vergeben werden:', err.message);
        logEvent('VERIFY_FAILED', { user: interaction.user.tag, message: err.message });
        return interaction.reply({ content: 'Die Verifizierung hat nicht geklappt. Bitte öffne ein Ticket oder schreib dem Team.', ephemeral: true });
    }
    logEvent('VERIFY_OK', { user: interaction.user.tag });
    return interaction.reply({ content: '✅ Willkommen! Du bist jetzt verifiziert und siehst alle Kanäle.', ephemeral: true });
};

module.exports = { VERIFY_BUTTON_ID, buildVerifyRow, handleVerifyButton };
