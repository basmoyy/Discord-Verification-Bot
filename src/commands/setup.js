const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { panelView } = require('../utils/verifyFlow');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Post the verification panel in the verify channel.')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const channel = interaction.guild?.channels.cache.get(process.env.VERIFY_CHANNEL_ID);
    if (!channel?.isTextBased()) {
      return interaction.reply({
        content: '⚠️ VERIFY_CHANNEL_ID does not point to a text channel I can see.',
        flags: MessageFlags.Ephemeral,
      });
    }
    try {
      await channel.send(panelView(interaction.guild));
    } catch (err) {
      console.error(err);
      return interaction.reply({
        content: `⚠️ I couldn't post in ${channel}. Check my Send Messages and Embed Links permissions there.`,
        flags: MessageFlags.Ephemeral,
      });
    }
    return interaction.reply({ content: `✅ Verification panel posted in ${channel}.`, flags: MessageFlags.Ephemeral });
  },
};
