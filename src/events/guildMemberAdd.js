const { EmbedBuilder } = require('discord.js');
const { createSession, setMessageId } = require('../utils/verificationManager');

module.exports = {
  name: 'guildMemberAdd',
  async execute(member) {
    const verifyChannelId = process.env.VERIFY_CHANNEL_ID;
    const channel = member.guild.channels.cache.get(verifyChannelId);
    if (!channel) return;

    const { display } = createSession(member.id);

    const embed = new EmbedBuilder()
      .setTitle('👋 Welcome! Please verify yourself.')
      .setDescription(
        `Hey ${member}, welcome to **${member.guild.name}**!\n\n` +
        `Type the code below in this channel to gain access:\n\n` +
        `\`\`\`\n${display}\n\`\`\`\n` +
        `**4 attempts** before the code resets. Type it manually — do not copy-paste.`
      )
      .setColor(0x5865f2)
      .setFooter({ text: 'Already verified? Use /verify to get a new code.' });

    const msg = await channel.send({ content: `${member}`, embeds: [embed] });
    setMessageId(member.id, msg.id);
  },
};
