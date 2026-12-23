const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
} = require('discord.js');
const manager = require('./verificationManager');
const { CODE_LENGTH } = require('./captcha');

const COLORS = { blurple: 0x5865f2, green: 0x57f287, red: 0xed4245, yellow: 0xfee75c };
const MIN_ACCOUNT_AGE_DAYS = Number(process.env.MIN_ACCOUNT_AGE_DAYS ?? 30);

// customIds
const ID = {
  start: 'verify:start',
  refresh: 'verify:refresh',
  pick: 'verify:pick:',
};

// ── Views ────────────────────────────────────────────────────────────────────

/** The public panel posted in #verify by /setup. */
function panelView(guild) {
  const embed = new EmbedBuilder()
    .setTitle(`🔐 Verify to join ${guild.name}`)
    .setDescription(
      'Welcome! To unlock the rest of the server, prove you\'re human.\n\n' +
      '**1.** Press **Verify** below\n' +
      '**2.** Solve the quick challenge (only you can see it)\n' +
      '**3.** Get your role instantly',
    )
    .setColor(COLORS.blurple)
    .setFooter({ text: 'Takes about 10 seconds.' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(ID.start)
      .setLabel('Verify')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success),
  );
  return { embeds: [embed], components: [row] };
}

/** Challenge message for a session. `notice` is an optional status line. */
function challengeView(session, notice) {
  const expires = Math.floor(session.expiresAt / 1000);
  const attemptsLeft = manager.MAX_ATTEMPTS - session.attempts;
  const footer =
    `Expires <t:${expires}:R>  •  ${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} left`;
  const noticeLine = notice ? `${notice}\n\n` : '';
  const color = notice?.startsWith('❌') ? COLORS.red : COLORS.blurple;
  const { challenge } = session;

  if (challenge.kind === 'image') {
    const embed = new EmbedBuilder()
      .setTitle('🔐 Verification')
      .setDescription(
        `${noticeLine}Type the **${CODE_LENGTH} characters** from the image as a message in this channel.\n` +
        `Not case-sensitive. Your message is deleted right away.\n\n${footer}`,
      )
      .setColor(color)
      .setImage('attachment://captcha.png');

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(ID.refresh).setLabel('New image').setEmoji('🔄').setStyle(ButtonStyle.Secondary),
    );
    return {
      embeds: [embed],
      components: [row],
      files: [new AttachmentBuilder(challenge.image, { name: 'captcha.png' })],
    };
  }

  const embed = new EmbedBuilder()
    .setTitle('🔐 Verification')
    .setDescription(`${noticeLine}${challenge.prompt}\n\n${footer}`)
    .setColor(color);

  const row = new ActionRowBuilder().addComponents(
    challenge.options.map((opt, i) => {
      const button = new ButtonBuilder().setCustomId(`${ID.pick}${i}`).setStyle(ButtonStyle.Secondary);
      if (opt.emoji) button.setEmoji(opt.emoji);
      if (opt.label) button.setLabel(opt.label);
      return button;
    }),
  );
  return { embeds: [embed], components: [row], files: [] };
}

function statusView(title, description, color) {
  return {
    embeds: [new EmbedBuilder().setTitle(title).setDescription(description).setColor(color)],
    components: [],
    files: [],
  };
}

const expiredView = () =>
  statusView('⌛ Challenge expired', 'Press **Verify** in the channel to get a new one.', COLORS.yellow);

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Builds a context object so success/failure handling works for both
 * button clicks and typed messages.
 *   respond(view) replaces the user's private challenge message.
 */
function contextFromInteraction(interaction) {
  return {
    user: interaction.user,
    member: interaction.member,
    guild: interaction.guild,
    respond: view =>
      interaction.isMessageComponent()
        ? interaction.update({ ...view, attachments: [] })
        : interaction.reply({ ...view, flags: MessageFlags.Ephemeral }),
  };
}

function contextFromMessage(message, session) {
  return {
    user: message.author,
    member: message.member,
    guild: message.guild,
    // The private challenge message is edited through the interaction that created it
    respond: view =>
      session.interaction
        .editReply({ ...view, attachments: [] })
        .catch(err => console.error('Could not edit challenge message:', err.message)),
  };
}

function getVerifiedRole(guild) {
  return guild.roles.cache.get(process.env.VERIFIED_ROLE_ID);
}

async function succeed(ctx) {
  const { member, guild } = ctx;
  const role = getVerifiedRole(guild);
  manager.clearSession(ctx.user.id);

  if (!role) {
    return ctx.respond(statusView('⚠️ Setup problem', 'Verified role not found. Please contact an admin.', COLORS.red));
  }
  try {
    await member.roles.add(role);
  } catch (err) {
    console.error('Failed to add verified role:', err);
    return ctx.respond(
      statusView('⚠️ Setup problem', 'I couldn\'t assign the role. An admin needs to move my role above **Verified**.', COLORS.red),
    );
  }
  return ctx.respond(
    statusView('✅ Verified!', `Welcome to **${guild.name}**, ${member}! You now have access to the server.`, COLORS.green),
  );
}

async function fail(ctx) {
  const result = await manager.recordFailure(ctx.user.id);

  if (result.outcome === 'locked') {
    const secs = Math.ceil(result.lockMs / 1000);
    return ctx.respond(
      statusView('⏳ Too many attempts', `Please wait **${secs} seconds**, then press **Verify** to try again.`, COLORS.red),
    );
  }
  if (result.outcome === 'escalated') {
    return ctx.respond(challengeView(result.session, '❌ Too many wrong answers. Here\'s a different challenge.'));
  }
  const left = result.attemptsLeft;
  return ctx.respond(
    challengeView(result.session, `❌ Incorrect. ${left} attempt${left === 1 ? '' : 's'} left, here's a new one.`),
  );
}

// ── Entry points ─────────────────────────────────────────────────────────────

/** Starts a challenge. Used by the Verify button and the /verify command. */
async function startVerification(interaction) {
  if (!interaction.inGuild() || !interaction.member) {
    return interaction.reply({ content: 'This only works inside a server.', flags: MessageFlags.Ephemeral });
  }
  const { member, guild } = interaction;
  const reply = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });

  const role = getVerifiedRole(guild);
  if (!role) return reply('⚠️ Verified role not found. Please contact an admin.');
  if (member.roles.cache.has(role.id)) return reply('✅ You are already verified!');

  const lock = manager.getLockRemaining(member.id);
  if (lock > 0) return reply(`⏳ Please wait ${Math.ceil(lock / 1000)} more seconds before trying again.`);

  const accountAgeDays = (Date.now() - member.user.createdTimestamp) / 86_400_000;
  const mode = accountAgeDays >= MIN_ACCOUNT_AGE_DAYS ? 'buttons' : 'image';

  const session = await manager.startSession(member.id, mode);
  session.interaction = interaction; // lets typed answers edit this private message later
  return interaction.reply({ ...challengeView(session), flags: MessageFlags.Ephemeral });
}

/** Routes verify:* buttons. */
async function handleButton(interaction) {
  const { customId } = interaction;
  if (customId === ID.start) return startVerification(interaction);

  const ctx = contextFromInteraction(interaction);
  const session = manager.getSession(interaction.user.id);
  if (!session) return ctx.respond(expiredView());

  if (customId === ID.refresh && session.challenge.kind === 'image') {
    const fresh = await manager.refreshChallenge(interaction.user.id);
    if (!fresh) return ctx.respond(expiredView());
    return ctx.respond(challengeView(fresh));
  }

  if (customId.startsWith(ID.pick) && session.challenge.kind === 'buttons') {
    const index = Number(customId.slice(ID.pick.length));
    return manager.checkAnswer(session, index) ? succeed(ctx) : fail(ctx);
  }

  return ctx.respond(expiredView());
}

/** Handles messages typed in #verify (answers to the image challenge). */
async function handleTypedAnswer(message) {
  if (message.author.bot || !message.guild) return;
  if (message.channelId !== process.env.VERIFY_CHANNEL_ID) return;
  const session = manager.getSession(message.author.id);
  const answering = session && session.challenge.kind === 'image' && session.interaction;

  // Leave staff chatter alone, unless they're in the middle of verifying
  if (!answering && message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) return;

  // Keep the channel clean and the answer private
  await message.delete().catch(() => {});
  if (!answering) return;

  const ctx = contextFromMessage(message, session);
  return manager.checkAnswer(session, message.content) ? succeed(ctx) : fail(ctx);
}

module.exports = { panelView, startVerification, handleButton, handleTypedAnswer };
