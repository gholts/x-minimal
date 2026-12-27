// Chromium with the built userscript in it; its storage is x.com's localStorage under "gm:".
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type BrowserContext } from 'playwright@1.64.1';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';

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

export async function launch(profile: string, options: Options, script: string | null = 'dist/x-minimal.e2e.user.js') {
  const file = script && resolve(import.meta.dir, '..', script);
  if (file && !existsSync(file)) throw new Error(`${script} is not built: X_MINIMAL_E2E=1 bun run build`);
  const ctx = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless: true, args: ['--disable-blink-features=AutomationControlled'], userAgent: UA, ...options });
  if (file) await ctx.addInitScript({ content: `if (window === top && /(^|\\.)(x|twitter)\\.com$/.test(location.hostname)) {${shim}${readFileSync(file, 'utf8')}}\n//# sourceURL=x-minimal.user.js` });
  return ctx;
}

export async function signIn(ctx: BrowserContext) {
  const file = resolve(import.meta.dir, '../.auth/cookies.json');
  if (!existsSync(file)) return;
  const cookies = Object.entries(JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>);
  await ctx.addCookies(cookies.map(([name, value]) => ({ name, value, domain: '.x.com', path: '/', secure: true, httpOnly: name === 'auth_token', sameSite: name === 'auth_token' ? 'None' : 'Lax' })));
}
