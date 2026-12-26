// Chromium with the built userscript in it, standing in for Violentmonkey: the script runs in the page before X's own
// code, and its storage is kept in x.com's localStorage under "gm:", where the tests set what they need.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright@1.64.1';

type Options = NonNullable<Parameters<typeof chromium.launchPersistentContext>[1]>;

const shim = `
const unsafeWindow = window;
const GM_info = { script: { version: 'test', homepageURL: 'https://github.com/gholts/x-minimal' } };
const GM_getValue = (key) => JSON.parse(localStorage.getItem('gm:' + key) ?? 'null') ?? undefined;
const GM_setValue = (key, value) => localStorage.setItem('gm:' + key, JSON.stringify(value));
const GM_addValueChangeListener = (key, run) => addEventListener('storage', (e) => e.key === 'gm:' + key && run(key, undefined, GM_getValue(key), true));
const GM_registerMenuCommand = () => {};
const GM_openInTab = (url) => window.open(url, '_blank', 'noopener');
`;

/** `script` is the build to run, from the repo's root; none is stock X. */
export async function launch(profile: string, options: Options, script: string | null = 'dist/x-minimal.e2e.user.js') {
  const file = script && resolve(import.meta.dir, '..', script);
  if (file && !existsSync(file)) throw new Error(`${script} is not built: X_MINIMAL_E2E=1 bun run build`);
  const ctx = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless: true, args: ['--disable-blink-features=AutomationControlled'], ...options });
  if (file) await ctx.addInitScript({ content: `if (window === top && /(^|\\.)(x|twitter)\\.com$/.test(location.hostname)) {${shim}${readFileSync(file, 'utf8')}}\n//# sourceURL=x-minimal.user.js` });
  return ctx;
}
