# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.1] - 2026-12-21

### Fixed

- A bot command with a typo, such as `/newcode.`, could end up in a list
  (and notify the partner). Every message that starts with `/` is now treated
  as a command: known ones work even with punctuation, unknown ones get a hint,
  and none is ever added to tasks, wishlists, ideas or shopping.

### Security

- Build tooling: `css-what` updated to 8.1.0 (three moderate advisories) by
  pinning the HTML parser used by `@preact/preset-vite`'s prerender plugin.
  Only the build used it, and the app doesn't prerender, so production was
  never affected.

## [1.0.0] - 2026-12-21

First public release.

### Added

- Telegram Mini App with shared tasks (repeats, due dates, exact-time reminders),
  a shopping list, three wishlists with link previews and photo uploads, and ideas.
- Private spaces for couples: admin-issued one-time codes, single-use partner
  invites, leaving a space, deleting it when the last person leaves.
- A bot that works as an inbox: keywords, forwards with a keyword comment,
  "where to add?" buttons, photos with a caption.
- Live updates over WebSockets, one Durable Object room per couple.
- Notifications about what the partner adds, per kind, with shopping items
  batched into one message.
- Personal settings: morning digest time (or off) and notification toggles.
  Bot commands `/reminder`, `/invite`, `/leave`. One app-wide time zone
  (`Europe/Kyiv` by default).
- Security: Telegram `initData` validation, space-scoped data access,
  signed picture links, per-person rate limits, a strict Content Security Policy.
- Unit and integration tests on a local Worker and D1; CI, CodeQL and a
  release workflow that deploys to Cloudflare.

[Unreleased]: https://github.com/roman-bashtovyi/kompot/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/roman-bashtovyi/kompot/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/roman-bashtovyi/kompot/releases/tag/v1.0.0
