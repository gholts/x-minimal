// A signed-in Chromium with the built userscript in it; the script's storage is x.com's localStorage under "gm:".
//   X_MINIMAL_BROWSER=/Applications/Helium.app/Contents/MacOS/Helium (any Chromium; default: Playwright's own)
import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Page } from 'playwright@1.64.1';
import type { Settings } from '../src/settings';

const root = resolve(import.meta.dir, '..');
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

export function privateDir(name: string) {
  const dir = resolve(root, name);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  return dir;
}

/** `script: null` is stock X; `profile: ''` is a new, throwaway profile. */
export async function open(options: Options, { script = 'dist/x-minimal.e2e.user.js', profile = '.auth/profile' }: { script?: string | null; profile?: string } = {}) {
  const file = script && resolve(root, script);
  if (file && !existsSync(file)) throw new Error(`${script} is not built: X_MINIMAL_E2E=1 bun run build`);
  const ctx = await chromium.launchPersistentContext(profile && privateDir(profile), { channel: 'chromium', executablePath: process.env.X_MINIMAL_BROWSER, headless: true, args: ['--disable-blink-features=AutomationControlled'], userAgent: UA, viewport: { width: 1440, height: 1000 }, ...options });
  if (file) await ctx.addInitScript({ content: `if (window === top && /(^|\\.)(x|twitter)\\.com$/.test(location.hostname)) {${shim}${readFileSync(file, 'utf8')}}\n//# sourceURL=x-minimal.user.js` });
  const saved = resolve(root, '.auth/cookies.json');
  if (existsSync(saved)) {
    const cookies = Object.entries(JSON.parse(readFileSync(saved, 'utf8')) as Record<string, string>);
    await ctx.addCookies(cookies.map(([name, value]) => ({ name, value, domain: '.x.com', path: '/', secure: true, httpOnly: name === 'auth_token', sameSite: name === 'auth_token' ? 'None' : 'Lax' })));
  }
  return { ctx, p: ctx.pages()[0] ?? (await ctx.newPage()) };
}

export const setSettings = (p: Page, set: Partial<Settings> = {}) => p.evaluate((s) => localStorage.setItem('gm:rx:settings', JSON.stringify(s)), { enabled: true, ...set });

/** Home with default settings, warmed up. */
export async function openHome(p: Page, scheme: string) {
  await p.goto('https://x.com/home', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await setSettings(p);
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(6000);
  const got = await p.evaluate(() => document.documentElement.getAttribute('data-theme'));
  console.log(`theme: ${got}${got !== scheme ? `  WARNING: asked for ${scheme}` : ''}`);
}
