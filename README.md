# X–Minimal

A Violentmonkey userscript that restyles x.com: one column, one gutter, and words instead of icons.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/profile-dark.webp">
  <img src="docs/profile-light.webp" alt="A profile on x.com with X–Minimal on">
</picture>

`⌘K` / `Ctrl+K` goes anywhere, searches, changes a setting or reports a problem.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/palette-dark.webp">
  <img src="docs/palette-light.webp" alt="The ⌘K palette open over a profile">
</picture>

`tune` in the left rail has all the settings. `⌥⇧R` / `Alt+Shift+R` turns X–Minimal off and on.

## Install

With [Violentmonkey](https://violentmonkey.github.io) installed, open [x-minimal.user.js](https://github.com/gholts/x-minimal/releases/latest/download/x-minimal.user.js). It updates itself. If you have the X–Minimal Chrome extension, remove it first.

## Privacy

No analytics and no server. Settings stay in your browser. The script's own requests go only to X, to translate posts and to look up people as you type in the palette. "Report a problem" copies a page outline without names or text and opens a GitHub issue; nothing is sent until you submit it.

## Develop

Needs only [Bun](https://bun.sh) 1.5 or newer.

```sh
bun run build    # dist/x-minimal.user.js
bun run check    # types, lint, format
```

To release, raise `version` in `package.json` and push to main. The browser tests need a signed-in X account; see the top of `tests/audit.ts`.

## License

[GPL-3.0](LICENSE). Copyright (C) 2026 Cody Collier, who made the [original Chrome extension](https://github.com/os6/x-minimal). The X–Minimal name isn't covered by the license. Not affiliated with X Corp.
