const { SlashCommandBuilder } = require('discord.js');
const { startVerification } = require('../utils/verifyFlow');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('verify')
    .setDescription('Start the verification process.'),

  async execute(interaction) {
    return startVerification(interaction);
  },
};
