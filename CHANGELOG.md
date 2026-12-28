# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.2.0] - 2026-12-28

### Added

- "About me": sizes, favourite flowers or coffee, and any line with your own
  name and value. Each person edits theirs and reads the other's, from the
  avatars in the header or from the settings (migration 0014).
- Up to 10 links per wish, for other shops or variants of the same thing. The
  card shows the first shop and how many more; a message to the bot keeps every
  link in it.
- A page to read a wish: your partner's and shared wishes open with their
  photos, notes and links, and "Edit" shows the form. Your own and new ones open
  straight in the form, as before.

### Changed

- Existing wishes keep their link as the first one (migration 0013).

### Fixed

- A link typed without `https://` is saved with it, and a text that isn't a
  link is named as such instead of blaming the connection.
- A photo removed from a wish with a link no longer comes back the next time the
  wish is opened.

## [1.1.0] - 2026-12-21

### Added

- Up to 10 photos per wish, added several at a time; the first one is the cover,
  and a card shows how many there are.
- A full-screen photo viewer: swipe between photos, nothing is cropped, and a
  long screenshot fills the width and scrolls down.

### Changed

- Photos are shrunk by their shorter side, so a long screenshot keeps its width
  and stays readable instead of turning into a thin strip.
- Existing wishes keep their photo as the first one (migration 0012).

### Security

- A wish can only use pictures uploaded in its own space, so it can't be used
  to get a link to another couple's photo.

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

[Unreleased]: https://github.com/roman-bashtovyi/kompot/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/roman-bashtovyi/kompot/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/roman-bashtovyi/kompot/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/roman-bashtovyi/kompot/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/roman-bashtovyi/kompot/releases/tag/v1.0.0
