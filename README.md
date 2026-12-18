# @spacemoonx/wabot

WhatsApp bot module built on top of Baileys v7. Ships raw primitives and emits events — all command routing, permissions, plugins, and database seeding stay in the bot script (consumer), never in the module.

- Repository: https://github.com/spacemoonx/wabot
- Issues: https://github.com/spacemoonx/wabot/issues
- License: Apache-2.0 — see [LICENSE](./LICENSE)

## Installation

```bash
npm install @spacemoonx/wabot
```

or with Yarn:

```bash
yarn add @spacemoonx/wabot
```

Node.js >= 22 is required. FFmpeg must be available on the system for media conversion.

## Exports

```js
const {
   Connection, // WhatsApp socket lifecycle, serialize, message helpers
   Function,   // Func: format, time, fetch, media, text, emoji, random, system utils
   Scraper,    // URL shortener and file uploader clients
   Exif,       // sticker EXIF builder (webp, sharp-based)
   Converter,  // ffmpeg wrapper: toAudio, toPTT, toVideo, webpToMp4
   Spam,       // sliding-window anti-spam with persistent ban decay
   Config,     // parsed ./config.json (read at runtime, not committed)
   AlyaApi,    // Alya API client (endpoint + key)
   Database    // driver factory: local, mongodb, postgresql, mysql, redis, sqlite
} = require('@spacemoonx/wabot')
```

## Quick Start

```js
const { Connection, Database } = require('@spacemoonx/wabot')

const db = await Database.create(process.env.DATABASE_URL || '', 'data')
const conn = new Connection({
   session: './session',   // string path = file auth state; object = custom auth provider (DB session)
   database: db.database,
   prefix: ['.', '/', '#', '!'],
   pairing: {
      state: true,
      number: '628xxxxxxxxxx',
      code: 'WABOTX01'      // must be exactly 8 characters
   }
})

conn.on('import', async (m, ctx) => {
   if (!m.isCommand) return
   if (m.command === 'ping') await m.reply('pong')
})

conn.init()
```

`config.json` is read at runtime from the working directory; keep it out of version control.

## Events

The module never executes plugins itself. After serializing a message it emits `import`, and the consumer decides everything: routing, permission checks, limits, plugins, database writes.

| Event | Fired when |
|---|---|
| `connect` | socket state changes to connecting |
| `prepare` | connection open, helpers attached, plugins watched |
| `import` | incoming message parsed and serialized (`m`, ctx) |
| `stories` | status/broadcast message received |
| `message.delete` | message deleted (anti-delete use case) |
| `presence.update` | contact/group presence change |
| `call` | incoming call |
| `group.*` | participants, metadata, join request updates |
| `baileys:<event>` | raw Baileys event passthrough |

There is no fromMe/isBot filter in the module — filtering is the consumer's job. `m.isBot` flags messages whose ID matches known bot ID patterns.

## Serialized Message (`m`)

- `m.chat`, `m.sender` (LID-aware; phone number preferred over LID, resolved via `getRealJid`), `m.isGroup`, `m.fromMe`, `m.device` (ios/android/web/desktop from message ID pattern).
- `m.isCommand`, `m.prefix`, `m.command`, `m.args`, `m.text` — parsed by the multiprefix parser (emoji prefixes supported).
- `m.msg`, `m.mtype`, `m.mentions`, `m.expiration`, media fields — normalized through `normalizeMessageContent`.
- `m.quoted` — normalized quote with `quoted.download()`.
- Helpers: `m.reply(text)`, `m.react(emoji)`, `m.download()`.

## Sending Messages

All senders are monkey-patched onto the socket after `prepare`.

| Method | Notes |
|---|---|
| `conn.reply(chat, text, quoted)` | plain reply |
| `conn.sendFile(chat, urlOrPath, filename, caption, quoted, opts)` | mime detection, audio ID3 tags, PTT via ffmpeg (ogg opus), document routing |
| `conn.sendSticker(chat, media, quoted, opts)` | webp, modes: normal/premium/ai/lock |
| `conn.sendStickerPack(chat, items)` | up to 100 stickers, uploads as ZIP to sticker-pack endpoint |
| `conn.sendIAMessage(chat, opts)` | interactive message with native flow — preferred over legacy buttons |
| `conn.sendCarousel(chat, opts)` | each card requires its own header image |
| `conn.sendPoll(chat, opts)` | votes are auto-decrypted on receipt |
| `conn.sendContact(chat, contacts, quoted, opts)` | vCard 3.0 |
| `conn.sendMessageModify(chat, text, quoted, opts)` | reply with external ad thumbnail |
| `conn.sendLinkPreview(chat, url, opts)` | thumbnail resized via sharp, cached by SHA-256 |
| `conn.metaSnippet(chat, opts)` | AI-styled rich message: text, table, code, sources, suggestions |
| `conn.sendAlbumMessage(chat, items)` | album v2, each item stored locally |
| `conn.sendReact(chat, emoji, key)` | reaction |

Note: legacy `sendButton` (buttonsMessage) often fails to render on current WhatsApp clients — use `sendIAMessage` instead. Some senders swallow errors and resolve to `undefined`; handle fallbacks in the consumer.

## Database

```js
const { database, session } = await Database.create(url, name)
```

Driver is chosen from the `DATABASE_URL` protocol (`mongodb://`, `postgres://`, `mysql://`, `redis://`, `sqlite://`); empty URL uses local JSON storage. Missing optional driver packages cause the process to exit with code 1 — install them as needed (`better-sqlite3`, `ioredis`, `mongodb`, `mysql2`, `pg`).

- Returns `{ database, session }`; the local driver has no DB-backed session (`session` is `null`).
- Key-value storage in `system_data` (Baileys session in `system_session`); values are serialized safely (bigint, circular refs, BSON-unsafe keys stripped).
- Local driver writes atomically (tmp + rename); SQLite uses WAL.

## Func Highlights

- `Func.formatNumber`, `Func.texted(style, text)`, `Func.example(prefix, cmd, args)` — formatting and example strings.
- `Func.toMs`, `Func.toDate`, `Func.readTime` — time parsing and formatting.
- `Func.getFile(urlOrPath)` — download with mime detection into `tmp/`; never throws, resolves `null` on failure.
- `Func.fetchBuffer`, `Func.fetchJson`, `Func.fetchText` — same null-on-failure convention.
- `Func.createThumb`, `Func.toMp3`, `Func.metaAudio` — sharp/ffmpeg/id3 media utilities.
- `Func.reload(file)` and `Func.updateFile(file)` — two hot-reload mechanisms (chokidar and `fs.watchFile`).
- `Func.sizeLimit(size, max)` — upload size guard.
- `Func.socmed(url)` — extract social media identifiers (tiktok, instagram, youtube, etc.).

## Connection Behavior

- Reconnect matrix: bad session restores/purges and re-inits; `loggedOut`, 403, 429, and connection-replaced exit the process; transient errors re-init.
- `conn.clearSession()` and `conn.clearSessionAndRestart()` are public.
- Pairing only runs when `pairing.state` is true and the session is not yet registered; an invalid custom pairing code (not 8 chars) exits the process.
- `tmp/` is cleaned hourly except `*.file` entries.
- The Baileys import is a lazy ESM dynamic import — no fork or patch inside this module.

## Plugin Conventions (consumer side)

The module ships primitives; the bot script owns the registry. A command plugin typically declares:

```js
{
   help: ['feature'],   // command names
   aliases: ['fitur'],  // optional aliases
   tags: 'miscs',       // category
   use: 'query',        // short usage hint, 1-3 words
   run: async (m, ctx) => { /* ... */ }
}
```

Plugins without `help` can be treated as event plugins by the consumer's loader. Hot-reload of the plugin directory is handled via the plugin watcher started after `prepare`.

## Architecture (module ↔ bot script)

```
WhatsApp <-> Baileys v7 (lazy ESM import)
     |
wbot (this module)
  Connection  : socket, reconnect matrix, pairing, LID resolution
  Serialize   : m object (sender, device, quoted, media, command parse)
  Message     : send helpers patched onto the socket
  parsecommand: multiprefix/emoji prefix parsing
  Database    : driver factory + KV system_data
  Func/Scraper/Exif/Converter/Spam
     |  emit('import', m, ctx)
bot script (consumer)
  routing, permission gates, limits, plugins, db seeding
```

