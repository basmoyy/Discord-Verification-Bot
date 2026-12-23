const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { createSession, setMessageId, hasSession, clearSession } = require('../utils/verificationManager');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('verify')
    .setDescription('Start the verification process.'),

  async execute(interaction) {
    const { member, guild, channel, channelId } = interaction;

    // Only works in the designated verify channel
    const verifyChannelId = process.env.VERIFY_CHANNEL_ID;
    if (channelId !== verifyChannelId) {
      return interaction.reply({
        content: `Please use <#${verifyChannelId}> to verify.`,
        ephemeral: true,
      });
    }

    // Check if already verified
    const verifiedRole = guild.roles.cache.get(process.env.VERIFIED_ROLE_ID);
    if (!verifiedRole) {
      return interaction.reply({
        content: '⚠️ Verified role not found. Please contact an admin.',
        ephemeral: true,
      });
    }

    if (member.roles.cache.has(verifiedRole.id)) {
      return interaction.reply({ content: '✅ You are already verified!', ephemeral: true });
    }

    // Clear any existing session before starting fresh
    if (hasSession(member.id)) clearSession(member.id);

    const { display } = createSession(member.id);

    const embed = new EmbedBuilder()
      .setTitle('🔐 Verification Required')
      .setDescription(
        `Type the code below **exactly** (case-insensitive) to gain access.\n\n` +
        `\`\`\`\n${display}\n\`\`\`\n` +
        `You have **4 attempts** before the code resets.`
      )
      .setColor(0x5865f2)
      .setFooter({ text: 'Do not copy-paste — type it manually.' });

    // Defer so we can grab the reply message ID
    await interaction.deferReply({ ephemeral: false });
    const reply = await interaction.editReply({ embeds: [embed] });

    setMessageId(member.id, reply.id);
  },
};
