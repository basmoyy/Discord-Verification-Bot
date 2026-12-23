const { EmbedBuilder } = require('discord.js');
const { checkAnswer, createSession, setMessageId } = require('../utils/verificationManager');

module.exports = {
  name: 'messageCreate',
  async execute(message) {
    // Ignore bots and messages outside the verify channel
    if (message.author.bot) return;
    if (message.channelId !== process.env.VERIFY_CHANNEL_ID) return;

    const { member, guild, channel } = message;

    // Delete the user's message immediately to keep the channel clean
    await message.delete().catch(() => {});

    const answer = message.content.trim().toUpperCase();
    const { result, messageId, attemptsLeft, newCaptcha } = checkAnswer(member.id, answer);

    // Helper: delete the bot's previous CAPTCHA message
    async function deletePreviousCaptcha() {
      if (messageId) {
        const old = await channel.messages.fetch(messageId).catch(() => null);
        if (old) await old.delete().catch(() => {});
      }
    }

    // Helper: send a temporary status message that auto-deletes after `ms`
    async function tempMessage(content, ms = 5000) {
      const msg = await channel.send({ content });
      setTimeout(() => msg.delete().catch(() => {}), ms);
    }

    if (result === 'no_session') {
      return tempMessage('❓ No active CAPTCHA found. Use `/verify` to start.');
    }

    if (result === 'correct') {
      await deletePreviousCaptcha();

      const verifiedRole = guild.roles.cache.get(process.env.VERIFIED_ROLE_ID);
      if (!verifiedRole) return tempMessage('⚠️ Verified role not found. Contact an admin.');

      await member.roles.add(verifiedRole).catch(console.error);

      const embed = new EmbedBuilder()
        .setTitle('✅ Verified!')
        .setDescription(`Welcome to **${guild.name}**, ${member}! You now have access to the server.`)
        .setColor(0x57f287);

      const successMsg = await channel.send({ embeds: [embed] });
      setTimeout(() => successMsg.delete().catch(() => {}), 8000);
      return;
    }

    if (result === 'wrong') {
      return tempMessage(
        `❌ Incorrect code. You have **${attemptsLeft}** attempt${attemptsLeft !== 1 ? 's' : ''} remaining.`
      );
    }

    if (result === 'reset') {
      await deletePreviousCaptcha();

      // Issue a fresh CAPTCHA (session already reset in manager)
      // We need to re-create with the already-generated code stored in manager,
      // so we just issue a new visual here using the returned newCaptcha
      const { display } = newCaptcha;

      // Store new session's message ID after sending
      const embed = new EmbedBuilder()
        .setTitle('🔄 Code Reset')
        .setDescription(
          `You've used all 4 attempts. Here's a new code:\n\n` +
          `\`\`\`\n${display}\n\`\`\`\n` +
          `Type it manually — do not copy-paste.`
        )
        .setColor(0xfee75c);

      const newMsg = await channel.send({ embeds: [embed] });
      setMessageId(member.id, newMsg.id);
    }
  },
};
