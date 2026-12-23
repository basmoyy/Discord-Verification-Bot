const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const manager = require('./verificationManager');
const { CODE_LENGTH } = require('./captcha');

const COLORS = { blurple: 0x5865f2, green: 0x57f287, red: 0xed4245, yellow: 0xfee75c };
const MIN_ACCOUNT_AGE_DAYS = Number(process.env.MIN_ACCOUNT_AGE_DAYS ?? 30);

// customIds
const ID = {
  start: 'verify:start',
  enter: 'verify:enter',
  refresh: 'verify:refresh',
  pick: 'verify:pick:',
  modal: 'verify:modal',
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
  const { challenge } = session;

  if (challenge.kind === 'image') {
    const embed = new EmbedBuilder()
      .setTitle('🔐 Verification')
      .setDescription(
        `${noticeLine}Read the ${CODE_LENGTH} characters in the image, then press **Enter code**.\n` +
        `Letters are not case-sensitive.\n\n${footer}`,
      )
      .setColor(notice?.startsWith('❌') ? COLORS.red : COLORS.blurple)
      .setImage('attachment://captcha.png');

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(ID.enter).setLabel('Enter code').setEmoji('⌨️').setStyle(ButtonStyle.Primary),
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
    .setColor(notice?.startsWith('❌') ? COLORS.red : COLORS.blurple);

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

/** Replace the ephemeral challenge message, or send a new ephemeral reply. */
function respond(interaction, view) {
  const updatable =
    interaction.isMessageComponent() || (interaction.isModalSubmit() && interaction.isFromMessage());
  if (updatable) return interaction.update({ ...view, attachments: [] });
  return interaction.reply({ ...view, flags: MessageFlags.Ephemeral });
}

function getVerifiedRole(guild) {
  return guild.roles.cache.get(process.env.VERIFIED_ROLE_ID);
}

async function succeed(interaction) {
  const { member, guild } = interaction;
  const role = getVerifiedRole(guild);
  manager.clearSession(member.id);

  if (!role) {
    return respond(interaction, statusView('⚠️ Setup problem', 'Verified role not found. Please contact an admin.', COLORS.red));
  }
  try {
    await member.roles.add(role);
  } catch (err) {
    console.error('Failed to add verified role:', err);
    return respond(
      interaction,
      statusView('⚠️ Setup problem', 'I couldn\'t assign the role. An admin needs to move my role above **Verified**.', COLORS.red),
    );
  }
  return respond(
    interaction,
    statusView('✅ Verified!', `Welcome to **${guild.name}**, ${member}! You now have access to the server.`, COLORS.green),
  );
}

async function fail(interaction) {
  const result = await manager.recordFailure(interaction.user.id);

  if (result.outcome === 'locked') {
    const secs = Math.ceil(result.lockMs / 1000);
    return respond(
      interaction,
      statusView('⏳ Too many attempts', `Please wait **${secs} seconds**, then press **Verify** to try again.`, COLORS.red),
    );
  }
  if (result.outcome === 'escalated') {
    return respond(
      interaction,
      challengeView(result.session, '❌ Too many wrong answers. Here\'s a different challenge.'),
    );
  }
  const left = result.attemptsLeft;
  return respond(
    interaction,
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
  return interaction.reply({ ...challengeView(session), flags: MessageFlags.Ephemeral });
}

/** Routes verify:* buttons. */
async function handleButton(interaction) {
  const { customId } = interaction;

  if (customId === ID.start) return startVerification(interaction);

  const session = manager.getSession(interaction.user.id);
  if (!session) return respond(interaction, expiredView());

  if (customId === ID.enter) {
    if (session.challenge.kind !== 'image') return respond(interaction, expiredView());
    const modal = new ModalBuilder()
      .setCustomId(ID.modal)
      .setTitle('Enter the code')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('code')
            .setLabel('Characters shown in the image')
            .setStyle(TextInputStyle.Short)
            .setMinLength(CODE_LENGTH)
            .setMaxLength(CODE_LENGTH)
            .setRequired(true),
        ),
      );
    return interaction.showModal(modal);
  }

  if (customId === ID.refresh) {
    const fresh = await manager.refreshChallenge(interaction.user.id);
    if (!fresh) return respond(interaction, expiredView());
    return respond(interaction, challengeView(fresh));
  }

  if (customId.startsWith(ID.pick)) {
    if (session.challenge.kind !== 'buttons') return respond(interaction, expiredView());
    const index = Number(customId.slice(ID.pick.length));
    return manager.checkAnswer(session, index) ? succeed(interaction) : fail(interaction);
  }
}

/** Handles the code-entry modal. */
async function handleModal(interaction) {
  if (interaction.customId !== ID.modal) return;
  const session = manager.getSession(interaction.user.id);
  if (!session || session.challenge.kind !== 'image') return respond(interaction, expiredView());

  const answer = interaction.fields.getTextInputValue('code');
  return manager.checkAnswer(session, answer) ? succeed(interaction) : fail(interaction);
}

module.exports = { panelView, startVerification, handleButton, handleModal };
