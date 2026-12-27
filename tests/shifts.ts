// Every layout shift in the everyday flows, with the elements that moved.
//   X_MINIMAL_E2E=1 bun run build && bun --install=fallback tests/shifts.ts
//   OFF=1 (stock X)
import { open, setSettings } from './browser';
import { PROFILE } from './targets';

const stock = !!process.env.OFF;
const { ctx, p } = await open({ colorScheme: 'dark' }, stock ? { script: null } : {});

type Watch = { __shifts: { v: number; src: string[] }[]; __leaks: Record<string, number>; __frames: number };

await p.addInitScript(() => {
  const w = window as unknown as Watch;
  Object.assign(w, { __shifts: [], __leaks: {}, __frames: 0 });
  const name = (n: Node | null) => {
    const el = n instanceof Element ? n : n?.parentElement;
    if (!el) return '?';
    const bits: string[] = [];
    for (let e: Element | null = el, i = 0; e && i < 3; e = e.parentElement, i++) {
      const id = e.getAttribute('data-testid') ?? e.getAttribute('role') ?? '';
      const rx = [...e.attributes].filter((a) => a.name.startsWith('data-rx-')).map((a) => a.name.slice(8)).join('.');
      bits.unshift(`${e.tagName.toLowerCase()}${id ? `[${id}]` : ''}${rx ? `{${rx}}` : ''}`);
    }
    return `${bits.join('›')} "${(el.textContent ?? '').trim().slice(0, 24)}"`;
  };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries() as unknown as { value: number; sources?: { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] }[]) {
      w.__shifts.push({
        v: e.value,
        src: (e.sources ?? []).slice(0, 3).map((s) => `${name(s.node)} ${Math.round(s.previousRect.x)},${Math.round(s.previousRect.y)}→${Math.round(s.currentRect.x)},${Math.round(s.currentRect.y)} ${Math.round(s.currentRect.width)}×${Math.round(s.currentRect.height)}`),
      });
    }
  }).observe({ type: 'layout-shift', buffered: true });

  const vis = (el: Element | null | undefined) => !!el && (el as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().height > 0;
  const inView = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight && r.width > 0;
  };
  const hit = (k: string) => (w.__leaks[k] = (w.__leaks[k] ?? 0) + 1);
  const tick = () => {
    requestAnimationFrame(tick);
    if (!document.documentElement.hasAttribute('data-rx') || !document.body) return;
    w.__frames++;
    if (vis(document.querySelector('[data-testid="sidebarColumn"]'))) hit('sidebar');
    const arts = [...document.querySelectorAll('main article[data-testid="tweet"]')].filter(inView).slice(0, 4);
    for (const a of arts.filter(vis)) {
      if (!a.hasAttribute('data-rx-seen')) hit('unread-post');
      const t = a.querySelector('[data-testid="tweetText"]');
      if (t && /chirp/i.test(getComputedStyle(t).fontFamily.split(',')[0] ?? '')) hit('x-typeface');
      const svg = a.querySelector('[role="group"] [data-testid="reply"] svg');
      if (svg && vis(svg)) hit('action-icons');
      const av = a.querySelector('[data-testid="Tweet-User-Avatar"]');
      if (av && !a.hasAttribute('data-rx-focal') && Math.round(av.getBoundingClientRect().width) === 40) hit('40px-face');
    }
    const reply = document.querySelector('main [data-testid="inline_reply_offscreen"]');
    if (reply && vis(reply) && vis(reply.querySelector('[data-testid^="UserAvatar-Container"]'))) hit('reply-face');
    const tab = document.querySelector('main [role="tab"] span');
    if (tab && vis(tab) && getComputedStyle(tab).textTransform === 'none' && document.documentElement.style.getPropertyValue('--rx-case') !== 'none') hit('stock-tabs');
    const rail = document.querySelector('header[role="banner"] nav[role="navigation"]');
    if (rail && vis(rail) && vis(rail.querySelector('svg'))) hit('x-rail');
  };
  requestAnimationFrame(tick);
});

await p.goto('https://x.com/home', { waitUntil: 'domcontentloaded', timeout: 45000 });
await setSettings(p);

let total = 0;
let leakFrames = 0;
async function step(label: string, act: () => Promise<unknown>, settle = 2500) {
  await p.evaluate(() => {
    Object.assign(window, { __shifts: [], __leaks: {}, __frames: 0 });
  });
  try {
    await act();
  } catch (e) {
    console.log(`${label.padEnd(34)} (skipped: ${String(e).split('\n')[0]!.slice(0, 60)})`);
    return;
  }
  await p.waitForTimeout(settle);
  const { shifts, leaks, frames } = await p.evaluate(() => {
    const w = window as unknown as Watch;
    return { shifts: w.__shifts, leaks: w.__leaks, frames: w.__frames };
  });
  const sum = shifts.reduce((a, s) => a + s.v, 0);
  total += sum;
  leakFrames += Object.values(leaks).reduce((a, n) => a + n, 0);
  const shown = Object.entries(leaks).map(([k, n]) => `${k}×${n}`);
  console.log(`${label.padEnd(34)} ${sum < 0.0005 ? '·' : `shift ${sum.toFixed(4)} in ${shifts.length}`}${shown.length ? `   stock showing: ${shown.join(' ')} (of ${frames} frames)` : ''}`);
  for (const s of shifts.sort((a, b) => b.v - a.v).slice(0, 3)) if (s.v >= 0.0005) for (const src of s.src) console.log(`    ${s.v.toFixed(4)}  ${src}`);
}
const click = (sel: string) => p.locator(sel).first().click({ timeout: 6000 });

await step('load home', () => p.reload({ waitUntil: 'domcontentloaded' }), 6000);
await step('home → open a post', () => click('main article [data-testid="tweetText"]'), 4000);
await step('post → back', () => p.goBack(), 3000);
await step('home → explore (rail)', () => p.goto('https://x.com/explore', { waitUntil: 'domcontentloaded' }), 5000);
await step('explore → trending tab', () => click('main [role="tab"] >> nth=1'), 3500);
await step('load profile', () => p.goto(`https://x.com/${PROFILE}`, { waitUntil: 'domcontentloaded' }), 6000);
await step('profile → replies tab', () => click('main [role="tab"][href$="/with_replies"]'));
await step('profile → media tab', () => click('main [role="tab"][href$="/media"]'));
await step('profile → posts tab', () => click('main [role="tablist"] [role="tab"] >> nth=0'));
await step('profile → open avatar', () => click('[data-testid="primaryColumn"] a[href$="/photo"]'));
await step('avatar → close', () => p.keyboard.press('Escape'));
await step('profile → open a post', () => click('main article [data-testid="tweetText"]'), 4000);
await step('post → open photo/video', () => click('main article[data-rx-focal] [data-testid="tweetPhoto"], main article [data-testid="tweetPhoto"]'), 4000);
await step('viewer → close', () => p.keyboard.press('Escape'), 3000);
await step('post → back to profile', () => p.goBack(), 3000);
await step('profile → following list', () => p.goto(`https://x.com/${PROFILE}/following`, { waitUntil: 'domcontentloaded' }), 5000);
await step('open composer', () => p.keyboard.press('n'), 3000);
await step('composer → close', () => p.keyboard.press('Escape'), 2500);
await step('load notifications', () => p.goto('https://x.com/notifications', { waitUntil: 'domcontentloaded' }), 5000);
await step('notifications → mentions', () => click('main [role="tab"] >> nth=1'));
await step('load search', () => p.goto('https://x.com/search?q=typography&src=typed_query', { waitUntil: 'domcontentloaded' }), 6000);
await step('search → latest', () => click('main [role="tab"] >> nth=1'), 3500);
await step('home (SPA) via rail', () => click('x-minimal-ui >> text=home'), 4000);
await step('home → scroll 6 screens', async () => {
  for (let i = 0; i < 12; i++) {
    await p.mouse.wheel(0, 500);
    await p.waitForTimeout(180);
  }
}, 1500);
await step('home → hover a name (card)', async () => {
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(800);
  await p.locator('main article [data-testid="User-Name"] a').first().hover({ timeout: 6000 });
}, 2500);
await step('home → profile (click name)', () => click('main article [data-testid="User-Name"] a'), 4500);
await step('profile → back home', () => p.goBack(), 3500);
await step('rail → notifications (SPA)', () => click('x-minimal-ui >> text=notifications'), 4000);
await step('rail → explore (SPA)', () => click('x-minimal-ui >> text=explore'), 4500);
await step('rail → bookmarks (SPA)', () => click('x-minimal-ui >> text=bookmarks'), 4500);
await step('rail → profile (SPA)', () => click('x-minimal-ui >> text=profile'), 4500);
await step('load settings', () => p.goto('https://x.com/settings/account', { waitUntil: 'domcontentloaded' }), 5000);
await step('settings → display', () => p.goto('https://x.com/settings/display', { waitUntil: 'domcontentloaded' }), 4500);
await step('load chat', () => p.goto('https://x.com/i/chat', { waitUntil: 'domcontentloaded' }), 8000);
await step('load bookmarks', () => p.goto('https://x.com/i/bookmarks', { waitUntil: 'domcontentloaded' }), 5000);
console.log(`\ntotal shift ${total.toFixed(4)}, stock-showing frame hits ${leakFrames} (${stock ? 'stock X' : 'x–minimal on'})`);
await ctx.close();
