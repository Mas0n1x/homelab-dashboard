const automod = require('../features/automod');
const Settings = require('../../models/Settings');

module.exports = async (message) => {
    if (message.author?.bot) return;
    if (!message.guild) return;
    try {
        await automod.evaluate(message);
    } catch (err) {
        console.error('[BOT] automod evaluation failed:', err.message);
    }
    // Feedback-Kanal: jede Idee bekommt 👍/👎 zum Abstimmen
    const feedbackId = Settings.get('discord_feedback_channel_id');
    if (feedbackId && message.channelId === feedbackId) {
        try {
            await message.react('👍');
            await message.react('👎');
        } catch { /* Nachricht evtl. schon gelöscht */ }
    }
};
