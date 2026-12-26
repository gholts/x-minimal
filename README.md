# X–Minimal

A Violentmonkey userscript that restyles x.com: one column, one gutter, and words instead of icons.

![x.com with X–Minimal on](docs/readme/1-hero.png)

## Install

With [Violentmonkey](https://violentmonkey.github.io) installed, open [x-minimal.user.js](https://github.com/gholts/x-minimal/releases/latest/download/x-minimal.user.js). It updates itself from this repo's releases. If you have the X–Minimal Chrome extension, remove it first.

## Use

- `⌘K` / `Ctrl+K`: go anywhere, search, change a setting, or report a problem
- `⌥⇧R` / `Alt+Shift+R`, or Violentmonkey's menu: turn X–Minimal on or off
- `tune` in the left rail: all settings

## Privacy

No analytics and no server. Settings and your reading position stay in your browser. The script's own requests go only to X: translating a post when you press "translate", and looking up people as you type in the palette. "Report a problem" copies a page outline without names or text and opens a GitHub issue; nothing is sent until you submit it.

## Develop

Needs only [Bun](https://bun.sh) 1.5 or newer.

```sh
bun run build    # dist/x-minimal.user.js
bun run check    # types, lint, format
```

To release, raise `version` in `package.json` and push to main. The browser tests need a signed-in X account; see the comments at the top of `tests/audit.ts`.

## License

[GPL-3.0](LICENSE). Copyright (C) 2026 Cody Collier, who made the [original Chrome extension](https://github.com/os6/x-minimal). The X–Minimal name and logo aren't covered by the license. Not affiliated with X Corp.
