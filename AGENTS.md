# X–Minimal

A userscript that restyles x.com. `bun run check` must pass before a commit. `bun run build` writes `dist/x-minimal.user.js`.

## Where things are

- `src/x/index.ts`: marks X's DOM with `data-rx-*` attributes that the CSS selects.
- `src/x/ui.ts`, `ui.css`: our own UI (palette, rail, settings), in a shadow root.
- `src/x/base.css`: tokens (`--rx-*`) for color, type, radius and spacing.
- `src/x/classic/`: the theme for X's own pages, one file per part of the page. `index.css` imports them.
- `src/x/chat.css`, `calls.css`: styles for X's chat and calls, which live in shadow roots.
- `scripts/css.ts`: compiles `classic/` (selector rewrites and per-route groups).

## `src/x/classic/`

| To change | Edit |
| --- | --- |
| Page frame, headers, new-posts pill | `layout.css`, `tabs.css` |
| A post | `post.css`; `post-actions` (reply, like…), `post-meta` (date, focused post), `post-media`, `post-cards` (links, polls), `post-quote`, `post-translate` |
| Long articles, community notes, stock charts | `article.css`, `notes.css`, `stocks.css` |
| Writing | `composer.css` (shared controls), `compose-dialog.css`, `inline-reply.css` |
| Overlays | `dialogs.css`, `viewer.css` (photos, video), `menus.css` (menus, popovers, tooltips), `hover-card.css`, `toast.css` |
| Follow buttons, user rows | `people.css` |
| Pages | `profile`, `notifications`, `explore`, `search`, `page-*` |
| X's server-driven pages | `jetfuel.css` |
| Loading, empty and error states | `states.css` |
| Resets; X's inline colors and hidden parts | `globals.css` (first), `x-colors.css` (last) |

## CSS rules

- The import order in `index.css` is the cascade order. Reordering files changes which rule wins.
- Put a rule in the file for the part it styles, even if it only applies on one page. Do not group unrelated selectors to share a declaration.
- Edit the existing rule before adding an override. To win a tie, `:not(#q)` raises specificity.
- Use `--rx-*` tokens, not raw pixel values.
- Never write a bare `div:has(…) > x`: it restyles the whole timeline while scrolling. Start from a `data-testid` or `data-rx-*` mark.
- No comments in the CSS.
