/**
 * TTS.ai Telegram bot.
 *
 * Commands:
 *   /speak <text>   — synthesize the text and reply with a voice message
 *   /voice <id>     — change the default voice for this chat (per-chat memory)
 *   /model <id>     — change the default model for this chat
 *   /reset          — clear chat-level overrides
 *
 * Setup:
 *   1. Talk to @BotFather, /newbot, copy the token.
 *   2. cp .env.example .env, fill TTSAI_API_KEY + TELEGRAM_BOT_TOKEN.
 *   3. node src/index.js
 *
 * Uses long-polling by default — set TELEGRAM_WEBHOOK_URL to switch to webhook.
 */
'use strict';

const TelegramBot = require('node-telegram-bot-api');

const env = process.env;
const required = ['TTSAI_API_KEY', 'TELEGRAM_BOT_TOKEN'];
for (const k of required) {
  if (!env[k]) {
    console.error(`Missing required env var: ${k}`);
    process.exit(1);
  }
}

const TTSAI_BASE_URL  = env.TTSAI_BASE_URL || 'https://api.tts.ai';
const DEFAULT_VOICE   = env.TTSAI_DEFAULT_VOICE || 'af_bella';
const DEFAULT_MODEL   = env.TTSAI_DEFAULT_MODEL || 'kokoro';

// In-memory per-chat overrides. Persists for the bot's lifetime; restart =
// chats fall back to defaults. Trade-off documented in README.
const chatPrefs = new Map();
const prefsFor  = (chatId) => chatPrefs.get(chatId) || { voice: DEFAULT_VOICE, model: DEFAULT_MODEL };

// ---- TTS.ai REST API thin wrapper ------------------------------------------

async function ttsRequest(method, path, body) {
  const init = {
    method,
    headers: { 'Authorization': `Bearer ${env.TTSAI_API_KEY}` },
  };
  if (body) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const r = await fetch(`${TTSAI_BASE_URL}${path}`, init);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(data.message || data.error || `HTTP ${r.status}`);
    err.status = r.status;
    err.body = data;
    throw err;
  }
  return data;
}

async function synthesizeAudio({ text, voice, model }) {
  const job = await ttsRequest('POST', '/v1/tts/', { text, voice, model, format: 'mp3' });
  if (job.status === 'completed' && job.result_url) return downloadAudio(job.result_url);
  const uuid = job.uuid;
  if (!uuid) throw new Error('TTS.ai response missing uuid');
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const poll = await ttsRequest('GET', `/v1/speech/results/?uuid=${encodeURIComponent(uuid)}`);
    if (poll.status === 'completed' && poll.result_url) return downloadAudio(poll.result_url);
    if (poll.status === 'failed') throw new Error(poll.message || poll.error || 'tts job failed');
  }
  throw new Error('tts job timed out');
}

async function downloadAudio(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`download failed: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

// ---- Bot lifecycle -----------------------------------------------------------

const opts = env.TELEGRAM_WEBHOOK_URL
  ? { webHook: { port: parseInt(env.PORT || '3000', 10) } }
  : { polling: true };

const bot = new TelegramBot(env.TELEGRAM_BOT_TOKEN, opts);
if (env.TELEGRAM_WEBHOOK_URL) {
  bot.setWebHook(`${env.TELEGRAM_WEBHOOK_URL}/bot${env.TELEGRAM_BOT_TOKEN}`).catch(console.error);
}

bot.onText(/^\/start\b/, (msg) => {
  bot.sendMessage(msg.chat.id, [
    'Hi! Send `/speak <text>` and I will synthesise it via TTS.ai.',
    `Default voice: \`${DEFAULT_VOICE}\`, model: \`${DEFAULT_MODEL}\`.`,
    'Use `/voice <id>` and `/model <id>` to change them per-chat.',
  ].join('\n'), { parse_mode: 'Markdown' });
});

bot.onText(/^\/speak(?:@\w+)?(?:\s+([\s\S]+))?$/, async (msg, match) => {
  const text = (match[1] || '').trim();
  if (!text) {
    bot.sendMessage(msg.chat.id, 'Pass some text — e.g. `/speak Hello world.`', { parse_mode: 'Markdown' });
    return;
  }
  const { voice, model } = prefsFor(msg.chat.id);
  await bot.sendChatAction(msg.chat.id, 'record_voice');
  try {
    const audio = await synthesizeAudio({ text, voice, model });
    await bot.sendVoice(msg.chat.id, audio, {
      reply_to_message_id: msg.message_id,
      caption: `🔊 ${voice} · ${model}`,
    }, { filename: `speak-${Date.now()}.mp3`, contentType: 'audio/mpeg' });
  } catch (err) {
    console.error('speak failed:', err);
    const m = (err.body && (err.body.message || err.body.error)) || err.message;
    await bot.sendMessage(msg.chat.id, `Synthesis failed: ${String(m).slice(0, 1500)}`, { reply_to_message_id: msg.message_id });
  }
});

bot.onText(/^\/voice(?:@\w+)?(?:\s+(\S+))?/, (msg, match) => {
  const id = (match[1] || '').trim();
  if (!id) {
    bot.sendMessage(msg.chat.id, `Current voice: \`${prefsFor(msg.chat.id).voice}\``, { parse_mode: 'Markdown' });
    return;
  }
  const cur = prefsFor(msg.chat.id);
  chatPrefs.set(msg.chat.id, { ...cur, voice: id });
  bot.sendMessage(msg.chat.id, `Voice for this chat → \`${id}\``, { parse_mode: 'Markdown' });
});

bot.onText(/^\/model(?:@\w+)?(?:\s+(\S+))?/, (msg, match) => {
  const id = (match[1] || '').trim();
  if (!id) {
    bot.sendMessage(msg.chat.id, `Current model: \`${prefsFor(msg.chat.id).model}\``, { parse_mode: 'Markdown' });
    return;
  }
  const cur = prefsFor(msg.chat.id);
  chatPrefs.set(msg.chat.id, { ...cur, model: id });
  bot.sendMessage(msg.chat.id, `Model for this chat → \`${id}\``, { parse_mode: 'Markdown' });
});

bot.onText(/^\/reset\b/, (msg) => {
  chatPrefs.delete(msg.chat.id);
  bot.sendMessage(msg.chat.id, 'Chat-level overrides cleared. Back to defaults.');
});

bot.on('polling_error', (e) => console.error('polling error:', e.message));

console.log('TTS.ai Telegram bot running');
