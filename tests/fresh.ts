// First run: a new profile, signed in, opening x.com once.
//   bun --install=fallback tests/fresh.ts [screenshot.png]
//   FILE=dist/x-minimal.user.js (the release build), STALE=1 (settings left by the Chrome extension, switched off)
import { open } from './browser';

const { ctx, p } = await open({ colorScheme: 'light' }, { profile: '', script: process.env.FILE });
let navs = 0;
p.on('framenavigated', (f) => {
  if (f === p.mainFrame()) navs++;
});
if (process.env.STALE)
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('stale')) return;
    sessionStorage.setItem('stale', '1');
    localStorage.setItem('rx:settings', JSON.stringify({ v: 10, enabled: false }));
  });
await p.goto('https://x.com/home', { waitUntil: 'domcontentloaded' });
let at = 0;
for (const wait of [1500, 1500, 3000, 4000]) {
  await p.waitForTimeout(wait);
  at += wait;
  const state = await p
    .evaluate(() => {
      const html = document.documentElement;
      const root = getComputedStyle(html);
      const body = getComputedStyle(document.body);
      return {
        rx: html.hasAttribute('data-rx'),
        theme: html.getAttribute('data-theme'),
        route: html.getAttribute('data-rx-route'),
        ui: !!document.querySelector('x-minimal-ui'),
        sidebar: Math.round(document.querySelector('[data-testid="sidebarColumn"]')?.getBoundingClientRect().width ?? -1),
        font: getComputedStyle(document.querySelector('[data-testid="tweetText"]') ?? document.body).fontFamily.slice(0, 20),
        bg: body.backgroundColor,
        night: document.cookie.match(/night_mode=(\d)/)?.[1] ?? null,
        bodyInline: document.body.getAttribute('style')?.slice(0, 60),
        htmlInline: html.getAttribute('style')?.slice(0, 90),
        tok: root.getPropertyValue('--rx-bg'),
        ink: root.getPropertyValue('--rx-ink'),
        ss: sessionStorage.getItem('rx:theme'),
        cookies: document.cookie.split('; ').map((c) => c.split('=')[0]).join(','),
      };
    })
    .catch((e) => String(e).slice(0, 80));
  console.log(at, navs, JSON.stringify(state));
}
await p.screenshot({ path: process.argv[2] ?? '/tmp/fresh.png' });
await ctx.close();
