# VerifyBot

A Discord verification bot with a built-in text CAPTCHA — no external website needed.

## How it works

1. A new member joins → bot posts a CAPTCHA in `#verify` automatically
2. The member types the code (must be typed manually — copy-paste won't work due to Unicode obfuscation)
3. **Correct** → they receive the `Verified` role and get access to the server
4. **Wrong** → they're told how many attempts remain
5. After **4 failed attempts** → the code resets and a new CAPTCHA is issued

Members can also run `/verify` at any time to get a fresh code.

## Project Structure

```
├── src/
│   ├── index.js                     # Bot entry point, loads commands & events
│   ├── deploy-commands.js           # Registers slash commands with Discord
│   ├── commands/
│   │   └── verify.js                # /verify slash command
│   ├── events/
│   │   ├── ready.js                 # Fires when bot is online
│   │   ├── guildMemberAdd.js        # Auto-posts CAPTCHA when member joins
│   │   └── messageCreate.js         # Checks answers in #verify
│   └── utils/
│       ├── captcha.js               # Generates obfuscated CAPTCHA codes
│       └── verificationManager.js   # Tracks sessions & attempts in memory
├── .env                             # Secrets (never commit this)
├── .gitignore
└── package.json
```

## Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Create your bot
1. Go to the [Discord Developer Portal](https://discord.com/developers/applications)
2. Create a **New Application** → **Bot** tab → **Reset Token**, copy it
3. Under **Privileged Gateway Intents**, enable:
   - **Server Members Intent**
   - **Message Content Intent**
4. Under **OAuth2 → URL Generator**, select scopes: `bot` + `applications.commands`
   - Bot permissions: `Manage Roles`, `Send Messages`, `Read Message History`, `Manage Messages`
5. Use the generated URL to invite the bot to your server

### 3. Set up your server
- Create a `#verify` channel
- Create a `Verified` role
- Set channel permissions so **unverified members** can only see `#verify` (deny `@everyone` access to other channels, allow `Verified` through)
- Make sure the bot's role is **above** the `Verified` role in the role list

### 4. Fill in `.env`
```
DISCORD_TOKEN=your_bot_token_here
CLIENT_ID=your_application_client_id_here   # General Information tab
GUILD_ID=your_server_id_here                # Right-click server → Copy Server ID
VERIFY_CHANNEL_ID=your_verify_channel_id    # Right-click #verify → Copy Channel ID
VERIFIED_ROLE_NAME=Verified                 # Must match exactly (case-sensitive)
```

### 5. Deploy slash commands
```bash
npm run deploy
```

### 6. Start the bot
```bash
npm start
```

## Notes

- Sessions are stored in memory — they reset if the bot restarts
- The CAPTCHA uses Unicode lookalike characters + zero-width spaces to prevent copy-pasting
- User messages in `#verify` are deleted immediately to keep the channel clean
