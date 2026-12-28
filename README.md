# Kompot

[![CI](https://github.com/roman-bashtovyi/kompot/actions/workflows/ci.yml/badge.svg)](https://github.com/roman-bashtovyi/kompot/actions/workflows/ci.yml)

A Telegram Mini App for couples: shared tasks, a shopping list, wishlists and ideas, with a bot that works as an inbox. Built for me and my partner, then shared with a few friends. Runs on the Cloudflare free plan; each couple gets a private space.

The interface is in Ukrainian.

<p>
  <img src="docs/tasks.png" width="200" alt="Tasks grouped by due date">
  <img src="docs/shopping.png" width="200" alt="Shared shopping list">
  <img src="docs/ideas.png" width="200" alt="Ideas">
  <img src="docs/settings.png" width="200" alt="Settings: reminder time and notifications">
</p>

## Features

- **Tasks** for me, for my partner or for both, with an optional due date, daily, weekly or monthly repeats and a reminder at an exact time.
- **Morning digest** of what is due, at the time each person picks.
- **Shopping list** you can fill several items at a time ("milk, bread, cheese").
- **Wishlists**: mine, my partner's and a shared one. Paste a link to pull the title and picture from the page, or add up to 10 photos and screenshots; tap one to swipe through them full screen. A wish can hold several links, and your partner's and shared wishes open to read, with editing one tap away.
- **Ideas** for trips, things to do and food to try.
- **About me**: sizes, favourite things and your own fields, for your partner to check before choosing a present. Tap an avatar in the header.
- **Bot as an inbox**: forward or send any message to the bot. A leading keyword (`задача`, `купити`, `бажання`, `ідея`) files it; otherwise the bot asks with buttons.
- **Live updates** over WebSockets: what your partner adds shows up without a reload.
- **Notifications** about what your partner adds, switchable per kind. Shopping items are batched into one message.
- **Native feel**: Telegram theme colours, light and dark mode, Main/Back buttons, haptics, swipe to archive or delete, undo.

## Architecture

```
Telegram ──▶ Mini App (Preact, static assets) ──HTTPS / WebSocket──▶ Worker (Hono)
   │                                                                │
   └── bot webhook ────────────────────────────────────────────────▶├── D1 (SQLite): data and uploaded pictures
                                                                    ├── Durable Object per couple: live room, shopping digest
                                                                    └── Cron every 5 min: digests and task reminders
```

| Layer | Choice | Why |
| --- | --- | --- |
| Hosting | Cloudflare Workers + Static Assets | Free, no cold-start sleep, HTTPS out of the box |
| Data | Cloudflare D1 | SQL with migrations; pictures are stored as BLOBs, so no payment card is needed |
| Realtime | Durable Objects with WebSocket Hibernation | One room per couple; sleeps and costs nothing while idle |
| API | [Hono](https://hono.dev) | Small, typed router built for Workers |
| Client | Preact, Vite, TypeScript | About 24 KB of gzipped JavaScript |

```
src/shared/          types and date helpers used by both sides
src/worker/
  index.ts           routing, auth middleware, signed picture links
  data/store.ts      SpaceStore: the only way routes reach the data, always scoped to one space
  api/               one router per collection
  spaces.ts          membership, invites, codes, leaving
  bot/               webhook router, inbox (keywords, buttons), space commands, texts
  room.ts            Durable Object: live room and shopping digest
  settings.ts        personal settings: digest time, notification toggles
  reminders.ts       cron: morning digests and reminders on tasks
src/client/          the Mini App
migrations/          D1 schema, one SQL file per change
test/                unit tests, and integration tests that run the real Worker on a local D1
```

Couples never see each other's data: every query goes through `SpaceStore`, which limits it to the caller's space. The project went through a security review, and the repository holds no secrets or personal data.

## Deploy

You need Node.js 22.19+, a Cloudflare account and a bot from [@BotFather](https://t.me/BotFather).

```sh
npm install
npx wrangler login
npx wrangler d1 create kompot      # put the printed database_id into wrangler.jsonc
npm run db:migrate:remote
npm run deploy                      # prints https://kompot.<subdomain>.workers.dev

npx wrangler secret put BOT_TOKEN
npx wrangler secret put WEBHOOK_SECRET   # any long random string, e.g. openssl rand -hex 32
npx wrangler secret put ADMIN_IDS        # your Telegram user id

npm run bot:setup -- https://kompot.<subdomain>.workers.dev
```

`bot:setup` asks for the token and the webhook secret (hidden input), then sets the webhook, the menu button and the bot commands. Don't know your Telegram id? Send `/start` to the bot: it replies with your id until you are an admin.

After that, publishing a GitHub release deploys it: the release workflow runs the tests, applies migrations and deploys. It needs two repository secrets, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

## Inviting couples

1. As an admin, send `/start` to the bot. You get a space and an invite link for your partner.
2. Your partner opens the link and presses Start. The link then stops working. `/invite` or the button in the app header sends it again while the space is not full.
3. For friends, send `/newcode`. The bot gives a one-time link; your friend opens it, gets a space and an invite for their partner.

Other commands: `/reminder 7:30` (or `off`) sets your morning digest, `/leave` leaves the space. The last person to leave deletes the space and everything in it, after a confirmation. The digest time and notifications are also in the app's settings.

All times use one time zone, `TIMEZONE` in `wrangler.jsonc` (`Europe/Kyiv` by default, daylight saving included).

## Local development

```sh
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run db:seed:local    # one space with two test people
npm run dev:api          # Worker and local D1 on :8787
npm run dev              # Vite with HMR on :5173
```

On `localhost` the API accepts `DEV_USER_ID` from `.dev.vars` instead of a Telegram signature, so the app opens in a normal browser. Switch it to the other test id to see your partner's side. The bypass only works on localhost and when `DEV_USER_ID` is set.

```sh
npm run typecheck
npm test           # builds the app, then unit and integration tests
npm run test:unit  # unit tests only
```

## License

[MIT](LICENSE)
