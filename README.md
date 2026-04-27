# tts-telegram-bot

Telegram bot that adds `/speak`, `/voice`, `/model`, and `/reset` commands. Replies with a Telegram **voice message** (the round-bubble audio) so it plays inline rather than as a file attachment. Powered by the [TTS.ai](https://tts.ai) REST API.

```
/speak Hello, this is a test.
   → bot replies with a voice message bubble
```

## Setup (3 minutes)

### 1. Create a Telegram bot

Open a chat with [@BotFather](https://t.me/BotFather), `/newbot`, follow the prompts, copy the token.

### 2. Get a TTS.ai API key

[tts.ai/account/#api-keys](https://tts.ai/account/#api-keys) → create an `sk-tts-...` secret key.

### 3. Run

```bash
git clone https://github.com/ttsaigit/tts-telegram-bot.git
cd tts-telegram-bot
npm install
cp .env.example .env
# edit .env — fill TTSAI_API_KEY + TELEGRAM_BOT_TOKEN
node --env-file=.env src/index.js
```

Default mode is **long-polling** — no inbound network needed. Set `TELEGRAM_WEBHOOK_URL=https://your-public-host` to switch to webhook mode (and bind on `PORT`, default 3000).

## Commands

| command | effect |
|---|---|
| `/speak <text>` | Synthesize and reply with a voice message |
| `/voice <id>` | Set a per-chat voice override (`af_bella`, `am_michael`, etc.) |
| `/model <id>` | Set a per-chat model override (`kokoro`, `chatterbox`, etc.) |
| `/reset` | Clear chat-level overrides |
| `/voice` (no arg) | Show current voice |
| `/model` (no arg) | Show current model |

Per-chat overrides live in memory — they reset when the bot process restarts. Persist them yourself if you need durability (small change: swap the `Map` in `src/index.js` for any KV store).

## Configuration

| env var | required | default | purpose |
|---|---|---|---|
| `TTSAI_API_KEY` | yes | — | sk-tts-... from tts.ai/account/ |
| `TELEGRAM_BOT_TOKEN` | yes | — | from @BotFather |
| `TELEGRAM_WEBHOOK_URL` | no | _(polling mode)_ | Public HTTPS URL to enable webhook mode |
| `PORT` | no | `3000` | bind port for webhook mode |
| `TTSAI_DEFAULT_VOICE` | no | `af_bella` | fallback when chat hasn't set one |
| `TTSAI_DEFAULT_MODEL` | no | `kokoro` | fallback model |
| `TTSAI_BASE_URL` | no | `https://api.tts.ai` | override for self-hosted TTS.ai |

## License

Apache-2.0. See `LICENSE`.

## Origin

Reference bot for the [TTS.ai](https://tts.ai) REST API — sister to [tts-discord-bot](https://github.com/ttsaigit/tts-discord-bot) and [tts-slack-bot](https://github.com/ttsaigit/tts-slack-bot).
