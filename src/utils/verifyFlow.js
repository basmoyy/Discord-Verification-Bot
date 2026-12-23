const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const manager = require('./verificationManager');
const { CODE_LENGTH, CHARS } = require('./captcha');

const COLORS = { blurple: 0x5865f2, green: 0x57f287, red: 0xed4245, yellow: 0xfee75c };
const MIN_ACCOUNT_AGE_DAYS = Number(process.env.MIN_ACCOUNT_AGE_DAYS ?? 30);

// customIds
const ID = {
  start: 'verify:start',
  refresh: 'verify:refresh',
  pick: 'verify:pick:',
  key: 'verify:key:',
  back: 'verify:back',
  submit: 'verify:submit',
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
function challengeView(session, notice, { keepImage = false } = {}) {
  const expires = Math.floor(session.expiresAt / 1000);
  const attemptsLeft = manager.MAX_ATTEMPTS - session.attempts;
  const footer =
    `Expires <t:${expires}:R>  •  ${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} left`;
  const noticeLine = notice ? `${notice}\n\n` : '';
  const { challenge } = session;

  if (challenge.kind === 'image') {
    const shown = Array.from({ length: CODE_LENGTH }, (_, i) => session.input[i] ?? '＿').join(' ');
    const embed = new EmbedBuilder()
      .setTitle('🔐 Verification')
      .setDescription(
        `${noticeLine}Tap the ${CODE_LENGTH} characters you see in the image, then press **Submit**.\n\n` +
        `**Your code:** \`${shown}\`\n\n${footer}`,
      )
      .setColor(notice?.startsWith('❌') ? COLORS.red : COLORS.blurple)
      .setImage('attachment://captcha.png');

    const full = session.input.length >= CODE_LENGTH;
    const rows = [];
    for (let i = 0; i < CHARS.length; i += 5) {
      rows.push(
        new ActionRowBuilder().addComponents(
          [...CHARS.slice(i, i + 5)].map(ch =>
            new ButtonBuilder()
              .setCustomId(`${ID.key}${ch}`)
              .setLabel(ch)
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(full),
          ),
        ),
      );
    }
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(ID.back).setLabel('Delete').setEmoji('⌫').setStyle(ButtonStyle.Danger)
          .setDisabled(session.input.length === 0),
        new ButtonBuilder().setCustomId(ID.submit).setLabel('Submit').setEmoji('✅').setStyle(ButtonStyle.Success)
          .setDisabled(!full),
        new ButtonBuilder().setCustomId(ID.refresh).setLabel('New image').setEmoji('🔄').setStyle(ButtonStyle.Primary),
      ),
    );

    const view = { embeds: [embed], components: rows, files: [] };
    if (!keepImage) view.files = [new AttachmentBuilder(challenge.image, { name: 'captcha.png' })];
    return view;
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
function respond(interaction, view, { keepImage = false } = {}) {
  if (interaction.isMessageComponent()) {
    if (keepImage) {
      // Leave the existing attachment in place so the embed image stays visible
      const { files, ...rest } = view;
      return interaction.update(rest);
    }
    return interaction.update({ ...view, attachments: [] });
  }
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

  if (session.challenge.kind === 'image') {
    if (customId.startsWith(ID.key)) {
      const ch = customId.slice(ID.key.length);
      if (CHARS.includes(ch) && session.input.length < CODE_LENGTH) session.input += ch;
      return respond(interaction, challengeView(session, null, { keepImage: true }), { keepImage: true });
    }
    if (customId === ID.back) {
      session.input = session.input.slice(0, -1);
      return respond(interaction, challengeView(session, null, { keepImage: true }), { keepImage: true });
    }
    if (customId === ID.submit) {
      if (session.input.length < CODE_LENGTH) {
        return respond(interaction, challengeView(session, null, { keepImage: true }), { keepImage: true });
      }
      return manager.checkAnswer(session, session.input) ? succeed(interaction) : fail(interaction);
    }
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

  // Stale button from an older challenge type
  return respond(interaction, expiredView());
}

module.exports = { panelView, startVerification, handleButton };
