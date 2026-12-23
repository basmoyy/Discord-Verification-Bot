const { MessageFlags } = require('discord.js');
const { handleButton, handleModal } = require('../utils/verifyFlow');

module.exports = {
  name: 'interactionCreate',
  async execute(interaction) {
    try {
      if (interaction.isChatInputCommand()) {
        const command = interaction.client.commands.get(interaction.commandName);
        if (command) await command.execute(interaction);
      } else if (interaction.isButton() && interaction.customId.startsWith('verify:')) {
        await handleButton(interaction);
      } else if (interaction.isModalSubmit() && interaction.customId.startsWith('verify:')) {
        await handleModal(interaction);
      }
    } catch (error) {
      console.error(error);
      if (!interaction.isRepliable()) return;
      const msg = { content: '⚠️ Something went wrong. Please try again.', flags: MessageFlags.Ephemeral };
      try {
        if (interaction.replied || interaction.deferred) await interaction.followUp(msg);
        else await interaction.reply(msg);
      } catch {
        /* interaction expired; nothing else to do */
      }
    }
  },
};
