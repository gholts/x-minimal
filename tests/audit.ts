// Opens every x.com page in a signed-in Chromium with the built userscript, screenshots it and measures what the eye would. It never clicks an action.
//
//   X_MINIMAL_E2E=1 bun run build && bun --install=fallback tests/audit.ts    # every page
//   bun --install=fallback tests/audit.ts home chat status                    # some pages
//   SCHEME=light, THREAD=0 (skip the chat thread), W=1200 (window width)
//
// Sign-in: .auth/cookies.json {"auth_token":"…","ct0":"…"} (gitignored), or a profile already signed in at
// .auth/profile. Signed out, x–minimal leaves every page to X. Pages to open: see tests/targets.ts.
// Results: tests/audit/<scheme>/*.png, report.json and index.html.
import type { Page } from 'playwright@1.64.1';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Settings } from '../src/settings';
import { open, openHome, privateDir, setSettings } from './browser';
import { COMMUNITY, FOLLOWER, PHOTOS, PROFILE, QUIET, STATUS } from './targets';

const scheme = (process.env.SCHEME as 'dark' | 'light') ?? 'dark';
const out = privateDir(`tests/audit/${scheme}`);

// An empty path is a target nobody has set.
const PAGES: { name: string; path: string; media?: boolean; set?: Partial<Settings> }[] = [
  { name: 'home', path: 'home' },
  { name: 'explore', path: 'explore' },
  { name: 'search', path: 'search?q=typography&src=typed_query' },
  { name: 'search-latest', path: 'search?q=typography&src=typed_query&f=live' },
  { name: 'search-people', path: 'search?q=typography&src=typed_query&f=user' },
  { name: 'notifications', path: 'notifications' },
  { name: 'mentions', path: 'notifications/mentions' },
  { name: 'chat', path: 'i/chat' },
  { name: 'bookmarks', path: 'i/bookmarks' },
  { name: 'profile', path: PROFILE },
  { name: 'profile-replies', path: `${PROFILE}/with_replies` },
  { name: 'profile-media', path: `${PROFILE}/media` },
  { name: 'profile-following', path: `${PROFILE}/following` },
  { name: 'profile-followers', path: `${PROFILE}/followers` },
  { name: 'profile-follows', path: FOLLOWER },
  { name: 'profile-quiet', path: QUIET },
  { name: 'explore-trending', path: 'explore/tabs/trending' },
  { name: 'chat-requests', path: 'i/chat/requests' },
  { name: 'status', path: STATUS },
  { name: 'status-quotes', path: `${STATUS}/quotes` },
  { name: 'photos', path: PHOTOS },
  { name: 'photo-viewer', path: PHOTOS && `${PHOTOS}/photo/1`, media: true },
  { name: 'tagged-people', path: PHOTOS && `${PHOTOS}/media_tags` },
  { name: 'video-viewer', path: `${STATUS}/video/1`, media: true },
  { name: 'compose', path: 'compose/post' },
  { name: 'lists', path: `${process.env.ME || PROFILE}/lists` },
  { name: 'communities', path: 'i/communities' },
  { name: 'settings', path: 'settings/account' },
  { name: 'settings-display', path: 'i/display' },
  { name: 'grok', path: 'i/grok' },
  { name: 'premium', path: 'i/premium_sign_up' },
  { name: 'creator-studio', path: 'i/jf/creators/studio' },
  { name: 'creator-inspiration', path: 'i/jf/creators/inspiration/top_posts' },
  { name: 'creator-academy', path: 'i/jf/creators/creator_academy' },
  { name: 'jobs', path: 'jobs' },
  { name: 'history', path: 'i/history' },
  { name: 'history-likes', path: 'i/history/likes' },
  { name: 'analytics', path: 'i/account_analytics' },
  { name: 'search-media', path: 'search?q=typography&src=typed_query&f=media' },
  { name: 'search-lists', path: 'search?q=typography&src=typed_query&f=list' },
  { name: 'search-empty', path: 'search?q=zzqxjvkwpqzzqx%20qqzzxxjjkk&src=typed_query' },
  { name: 'profile-highlights', path: `${PROFILE}/highlights` },
  { name: 'profile-articles', path: `${PROFILE}/articles` },
  { name: 'profile-verified-followers', path: `${PROFILE}/verified_followers` },
  { name: 'profile-known-followers', path: `${PROFILE}/followers_you_follow` },
  { name: 'profile-missing', path: 'zzqxjvkwpq_nouser_x' },
  { name: 'status-missing', path: 'x/status/1' },
  { name: 'status-likes', path: `${STATUS}/likes` },
  { name: 'status-reposts', path: `${STATUS}/retweets` },
  { name: 'trends', path: 'i/trends' },
  { name: 'explore-news', path: 'explore/tabs/news' },
  { name: 'explore-sports', path: 'explore/tabs/sports' },
  { name: 'connect', path: 'i/connect_people' },
  { name: 'follower-requests', path: 'follower_requests' },
  { name: 'notifications-verified', path: 'notifications/verified' },
  { name: 'spaces', path: 'i/spaces/start' },
  { name: 'money', path: 'i/money' },
  { name: 'calls', path: 'i/calls' },
  { name: 'articles-compose', path: 'compose/articles' },
  { name: 'shortcuts', path: 'i/keyboard_shortcuts' },
  { name: 'edit-profile', path: 'settings/profile' },
  { name: 'settings-root', path: 'settings' },
  { name: 'settings-privacy', path: 'settings/privacy_and_safety' },
  { name: 'settings-notifications', path: 'settings/notifications' },
  { name: 'settings-accessibility', path: 'settings/accessibility_display_and_languages' },
  { name: 'settings-muted', path: 'settings/muted/all' },
  { name: 'settings-about', path: 'settings/about' },
  { name: 'settings-password', path: 'settings/password' },
  { name: 'list-create', path: 'i/lists/create' },
  { name: 'community-page', path: COMMUNITY && `i/communities/${COMMUNITY}` },
  { name: 'community-about', path: COMMUNITY && `i/communities/${COMMUNITY}/about` },
  { name: 'bookmark-folders', path: 'i/bookmarks/all' },
  { name: 'topics', path: 'i/topics/picker/home' },
  { name: 'verified-orgs', path: 'i/verified-orgs-signup' },
  { name: 'feat-counts-hover', path: 'home', set: { counts: 'hover' } },
  { name: 'feat-mono', path: 'home', set: { font: 'mono' } },
  { name: 'feat-xfont', path: STATUS, set: { font: 'x' } },
  { name: 'feat-case-x', path: 'explore', set: { case: 'x' } },
  { name: 'feat-badges-blue', path: PROFILE, set: { badges: 'blue' } },
  { name: 'feat-compact', path: 'home', set: { density: 'compact' } },
  { name: 'feat-home-tabs-hidden', path: 'home', set: { homeTabs: 'hide' } },
  { name: 'feat-banner', path: PROFILE, set: { banner: 'slim' } },
];

const TABBED = new Set(['bookmarks', 'profile', 'notifications', 'search', 'explore', 'profile-following']);
const only = process.argv.slice(2);
const { ctx, p } = await open({ viewport: { width: Number(process.env.W ?? 1440), height: 1000 }, deviceScaleFactor: 2, colorScheme: scheme });
if (!(await ctx.cookies('https://x.com')).some((c) => c.name === 'auth_token')) throw new Error('Signed out: see the top of tests/audit.ts');
await openHome(p, scheme);
const errors: string[] = [];
p.on('pageerror', (e) => errors.push(e.message));

function measure() {
  const html = document.documentElement;
  const vis = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const ownText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim().length > 0);
  const desc = (el: Element) => {
    let s = el.tagName.toLowerCase();
    const t = el.getAttribute('data-testid');
    if (t) s += `[${t.replace(/\d{4,}/g, '#')}]`;
    const r = el.getAttribute('role');
    if (r) s += `[role=${r}]`;
    for (const a of el.getAttributeNames()) if (a.startsWith('data-rx-')) s += `[${a.slice(5)}]`;
    return s;
  };
  const path = (el: Element) => {
    const parts: string[] = [];
    for (let e: Element | null = el, i = 0; e && i < 4; e = e.parentElement, i++) parts.unshift(desc(e));
    return `${parts.join('›')} "${(el.textContent ?? '').trim().slice(0, 28)}"`;
  };
  const isBlue = (v: string) => {
    const m = v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
    if (!m) return false;
    const [r, g, b, a] = [+m[1]!, +m[2]!, +m[3]!, m[4] === undefined ? 1 : +m[4]];
    return a > 0.05 && r < 70 && g > 120 && g < 180 && b > 200;
  };

  const main = document.querySelector('[data-testid="primaryColumn"]') ?? document.querySelector('main');
  const mainRect = main?.getBoundingClientRect();
  const bump = (counts: Map<string, number>, key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
  const top = (counts: Map<string, number>) => [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${v}× ${k}`);
  const lefts = new Map<number, { n: number; where: string }>();
  const blue = new Map<string, number>();
  const chirp = new Map<string, number>();
  let n = 0;
  for (const el of document.querySelectorAll<HTMLElement>('main *, #layers *, header[role="banner"] *')) {
    if (++n > 8000) break;
    if (el.closest('x-minimal-ui, [data-testid="icon-verified"], svg, video')) continue;
    if (!vis(el)) continue;
    const cs = getComputedStyle(el);
    const text = ownText(el);
    for (const prop of ['color', 'background-color', 'border-top-color'] as const) {
      if (prop === 'color' && !text) continue;
      if (prop === 'border-top-color' && parseFloat(cs.borderTopWidth) === 0) continue;
      if (prop === 'background-color' && cs.backgroundImage !== 'none') continue;
      if (isBlue(cs.getPropertyValue(prop))) bump(blue, `${prop} ${path(el)}`);
    }
    if (text && /chirp|-apple-system|segoe|helvetica|arial/i.test((cs.fontFamily.split(',')[0] ?? '').trim())) bump(chirp, path(el));
    if (text && main?.contains(el) && mainRect) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rr = range.getClientRects()[0];
      const tab = el.closest('[role="tab"]');
      const laterTab = !!tab && [...document.querySelectorAll('[role="tab"]')].some((t) => t !== tab && Math.abs(t.getBoundingClientRect().top - tab.getBoundingClientRect().top) < 4 && t.getBoundingClientRect().left < tab.getBoundingClientRect().left);
      const before = rr ? document.elementFromPoint(rr.left - 5, rr.top + rr.height / 2) : null;
      let midLine = !!before && before !== el && !before.contains(el) && ownText(before);
      for (let a: Element | null = el, i = 0; rr && a && i < 5 && !midLine; a = a.parentElement, i++) {
        for (let sib = a.previousElementSibling; sib && !midLine; sib = sib.previousElementSibling) {
          const sr = sib.getBoundingClientRect();
          if (sr.width > 2 && sr.right <= rr.left + 1 && sr.bottom > rr.top + 2 && sr.top < rr.bottom - 2 && (sib.textContent ?? '').trim()) midLine = true;
        }
      }
      if (rr && rr.width > 2 && !laterTab && !midLine) {
        const x = Math.round((rr.left - mainRect.left) * 2) / 2;
        if (x >= 0 && x < 140) {
          const l = lefts.get(x) ?? { n: 0, where: path(el) };
          l.n++;
          lefts.set(x, l);
        }
      }
    }
  }
  const rules: [number, string][] = [];
  for (const el of document.querySelectorAll<HTMLElement>('main [data-testid="cellInnerDiv"], main [data-testid="cellInnerDiv"] *')) {
    const r = el.getBoundingClientRect();
    if (r.width < 300 || r.bottom < 0 || r.top > innerHeight || el.closest('[data-rx-quote], [data-testid="tweetPhoto"], [data-testid="card.wrapper"], [role="tablist"], [data-testid="videoPlayer"], [data-testid="videoComponent"], video, svg')) continue;
    const cs = getComputedStyle(el);
    const seen = (c: string) => c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent';
    if (r.height > 0 && r.height <= 2 && seen(cs.backgroundColor)) rules.push([Math.round(r.top), path(el)]);
    if (parseFloat(cs.borderBottomWidth) > 0 && seen(cs.borderBottomColor)) rules.push([Math.round(r.bottom), path(el)]);
    if (parseFloat(cs.borderTopWidth) > 0 && seen(cs.borderTopColor)) rules.push([Math.round(r.top), path(el)]);
    for (const ps of ['::before', '::after'] as const) {
      const pc = getComputedStyle(el, ps);
      if (pc.content !== 'none' && pc.display !== 'none' && parseFloat(pc.height) <= 2 && parseFloat(pc.width) > 200 && seen(pc.backgroundColor)) rules.push([Math.round(ps === '::after' ? r.bottom : r.top), `${path(el)}${ps}`]);
    }
  }
  rules.sort((x, y) => x[0] - y[0]);
  const doubled: string[] = [];
  for (let i = 1; i < rules.length; i++) {
    const gap = rules[i]![0] - rules[i - 1]![0];
    if (gap >= 2 && gap <= 14) doubled.push(`${gap}px apart at y=${rules[i]![0]}: ${rules[i - 1]![1]} | ${rules[i]![1]}`);
  }

  const edges = [...lefts].sort((a, b) => b[1].n - a[1].n);
  const gutters = edges.filter(([, v]) => v.n >= 3).slice(0, 4).map(([x]) => x);
  const drift = edges.filter(([x]) => !gutters.includes(x) && gutters.some((g) => Math.abs(g - x) > 0 && Math.abs(g - x) <= 5)).map(([x, v]) => `${x}px ×${v.n} ${v.where}`);

  const texts: { r: DOMRect; el: Element }[] = [];
  const icons: { r: DOMRect; el: Element }[] = [];
  let m = 0;
  for (const el of document.querySelectorAll<HTMLElement>('main *, #layers *')) {
    if (++m > 9000) break;
    if (el.closest('x-minimal-ui') || !vis(el)) continue;
    if (el.tagName === 'svg') {
      const r = el.getBoundingClientRect();
      if (r.width <= 40 && r.height <= 40 && !el.closest('[data-testid="icon-verified"]')) icons.push({ r, el });
      continue;
    }
    if (el.closest('svg') || !ownText(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(el);
    for (const r of range.getClientRects()) if (r.width > 3 && r.height > 3) texts.push({ r, el });
  }
  for (const el of document.querySelectorAll<HTMLInputElement>('main input, #layers input')) {
    if (!vis(el) || !(el.value || el.placeholder)) continue;
    const r = el.getBoundingClientRect();
    const pl = parseFloat(getComputedStyle(el).paddingLeft);
    texts.push({ r: new DOMRect(r.left + pl, r.top + r.height / 2 - 7, 40, 14), el });
  }
  const shown = (x: { r: DOMRect; el: Element }) => {
    const at = document.elementFromPoint(x.r.left + x.r.width / 2, x.r.top + x.r.height / 2);
    return !!at && (at === x.el || x.el.contains(at) || at.contains(x.el));
  };
  for (const list of [texts, icons]) for (let i = list.length - 1; i >= 0; i--) if (!shown(list[i]!)) list.splice(i, 1);
  const hit = (a: DOMRect, b: DOMRect) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const overlap: string[] = [];
  for (const i of icons) for (const t of texts) if (!t.el.contains(i.el) && !i.el.contains(t.el) && hit(i.r, t.r) > 14) overlap.push(`icon over text ${path(t.el)}`);
  for (let a = 0; a < texts.length && overlap.length < 20; a++)
    for (let b = a + 1; b < texts.length; b++) {
      const A = texts[a]!;
      const B = texts[b]!;
      if (A.el === B.el || A.el.contains(B.el) || B.el.contains(A.el)) continue;
      if (hit(A.r, B.r) > 30) overlap.push(`text over text ${path(A.el)} / ${path(B.el)}`);
    }

  const leaves: { el: Element; r: DOMRect; base: number }[] = [];
  for (const t of texts) {
    if (t.el instanceof HTMLInputElement || leaves.some((l) => l.el === t.el) || leaves.length > 700) continue;
    const probe = document.createElement('span');
    probe.style.cssText = 'display:inline-block;width:0;height:0;padding:0;margin:0;border:0';
    const tn = [...t.el.childNodes].reverse().find((n) => n.nodeType === 3 && n.textContent!.trim());
    if (!tn) continue;
    const at = document.createRange();
    at.selectNodeContents(tn);
    at.collapse(false);
    at.insertNode(probe);
    const base = probe.getBoundingClientRect().top;
    probe.remove();
    t.el.normalize();
    leaves.push({ el: t.el, r: t.r, base });
  }
  const baseline: string[] = [];
  for (const t of texts) {
    if (overlap.length >= 20 || t.r.width < 8) continue;
    let ell = false;
    for (let e: Element | null = t.el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none') ell = true;
      if (e === t.el || cs.overflowX === 'visible') continue;
      const r = e.getBoundingClientRect();
      if (r.width < 40) break;
      if (!ell && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll' && (t.r.right > r.right + 3 || t.r.left < r.left - 3) && t.r.left < r.right && t.r.right > r.left) overlap.push(`clipped at the side ${path(t.el)}`);
      break;
    }
  }
  const sizes: string[] = [];
  leaves.sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left);
  for (let a = 0; a < leaves.length; a++)
    for (let b = a + 1; b < leaves.length && leaves[b]!.r.top - leaves[a]!.r.top < 12; b++) {
      const A = leaves[a]!;
      const B = leaves[b]!;
      if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
      const overlapY = Math.min(A.r.bottom, B.r.bottom) - Math.max(A.r.top, B.r.top);
      if (overlapY < Math.min(A.r.height, B.r.height) * 0.6) continue;
      const gap = Math.max(A.r.left, B.r.left) - Math.min(A.r.right, B.r.right);
      if (gap < -2 || gap > 28) continue;
      let anc: Element | null = A.el;
      for (let i = 0; i < 6 && anc && !anc.contains(B.el); i++) anc = anc.parentElement;
      if (!anc || !anc.contains(B.el)) continue;
      const d = Math.abs(A.base - B.base);
      if (d >= 0.4 && d <= 5) baseline.push(`${d.toFixed(1)}px  ${path(A.el)}  |  ${path(B.el)}`);
      const fa = parseFloat(getComputedStyle(A.el).fontSize);
      const fb = parseFloat(getComputedStyle(B.el).fontSize);
      const pair = !!A.el.closest('[data-rx-ptitle]') && !!B.el.closest('[data-rx-ptitle]');
      if (!pair && d < 0.4 && Math.abs(fa - fb) >= 0.75 && Math.abs(fa - fb) <= 3) sizes.push(`${fa}px vs ${fb}px  ${path(A.el)}  |  ${path(B.el)}`);
    }

  const aside = document.querySelector('[data-testid="sidebarColumn"], main ~ aside');
  return {
    rx: html.hasAttribute('data-rx'),
    app: html.dataset.rxApp ?? null,
    route: html.dataset.rxRoute ?? null,
    url: location.pathname,
    title: document.title,
    articles: document.querySelectorAll('main article').length,
    overflowX: html.scrollWidth - innerWidth,
    sidebar: !!aside && vis(aside),
    column: mainRect ? { left: Math.round(mainRect.left), width: Math.round(mainRect.width) } : null,
    mediaH: Math.max(0, ...[...document.querySelectorAll('#layers [aria-modal="true"] :is(img, video)')].map((e) => Math.round(e.getBoundingClientRect().height))),
    gutters,
    edges: edges.slice(0, 10).map(([x, v]) => `${x}px ×${v.n}`),
    drift: drift.slice(0, 12),
    doubled: doubled.slice(0, 6),
    overlap: [...new Set(overlap)].slice(0, 12),
    baseline: [...new Set(baseline)].slice(0, 14),
    sizes: [...new Set(sizes)].slice(0, 14),
    blue: top(blue),
    chirp: top(chirp),
  };
}

async function hoverChecks(p: Page): Promise<string[]> {
  const bad: string[] = [];
  const n = await p.evaluate(() => {
    let i = 0;
    for (const a of document.querySelectorAll<HTMLElement>('main article:not([data-rx-focal])')) {
      const r = a.getBoundingClientRect();
      if (r.top < 60 || r.top > innerHeight - 120 || !a.querySelector('[role="group"]')) continue;
      a.setAttribute('data-audit-art', String(i++));
      if (i >= 4) break;
    }
    return i;
  });
  for (let i = 0; i < n; i++) {
    const art = p.locator(`article[data-audit-art="${i}"]`);
    const spot = art.locator('[data-testid="User-Name"]').first();
    if (!(await spot.count())) continue;
    await spot.hover({ timeout: 4000 }).catch(() => {});
    await p.waitForTimeout(450);
    const found = await p.evaluate((i) => {
      const a = document.querySelector(`article[data-audit-art="${i}"]`)!;
      const g = a.querySelector<HTMLElement>('[role="group"]')!;
      const ar = a.getBoundingClientRect();
      const what = `"${(a.querySelector('[data-testid="tweetText"]')?.textContent ?? a.textContent ?? '').trim().slice(0, 30)}"`;
      const out: string[] = [];
      if (!a.matches(':hover')) return [];
      const verbs = [...g.querySelectorAll<HTMLElement>('button, a[role="link"], [role="button"]')].filter((b) => b.getBoundingClientRect().width > 4);
      if (!verbs.length) return [`no verbs drawn on hover ${what}`];
      const texts = [...a.querySelectorAll<HTMLElement>('[data-testid="User-Name"] span, [data-testid="tweetText"], time')].filter((t) => !g.contains(t) && !t.closest('[role="link"][tabindex]'));
      for (const b of verbs) {
        const r = b.getBoundingClientRect();
        const cs = getComputedStyle(b);
        let op = 1;
        for (let e: Element | null = b; e && e !== a; e = e.parentElement) op *= +getComputedStyle(e).opacity;
        const name = b.getAttribute('data-testid') ?? b.getAttribute('aria-label')?.slice(0, 20) ?? 'verb';
        if (op < 0.5 || cs.visibility === 'hidden') out.push(`${name} invisible on hover ${what}`);
        else if (r.top < ar.top - 1 || r.bottom > ar.bottom + 1 || r.left < ar.left - 1 || r.right > ar.right + 1) out.push(`${name} outside its post by ${Math.round(Math.max(ar.top - r.top, r.bottom - ar.bottom, ar.left - r.left, r.right - ar.right))}px ${what}`);
        else {
          const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (at && !b.contains(at) && !at.contains(b) && !g.contains(at)) out.push(`${name} covered by something ${what}`);
          for (const t of texts) {
            const range = document.createRange();
            range.selectNodeContents(t);
            for (const tr of range.getClientRects()) {
              const w = Math.min(r.right, tr.right) - Math.max(r.left, tr.left);
              const h = Math.min(r.bottom, tr.bottom) - Math.max(r.top, tr.top);
              if (w > 3 && h > 3) out.push(`${name} drawn over text "${(t.textContent ?? '').trim().slice(0, 20)}" ${what}`);
            }
          }
        }
      }
      return [...new Set(out)].slice(0, 3);
    }, i);
    bad.push(...found);
    if (i === 0) {
      const like = art.locator('[role="group"] [data-testid="like"], [role="group"] [data-testid="unlike"]').first();
      if (await like.count()) {
        await like.hover({ timeout: 3000 }).catch(() => {});
        await p.waitForTimeout(900);
        const tip = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role="tooltip"]')].filter((t) => getComputedStyle(t).display !== 'none' && t.getBoundingClientRect().width > 2).map((t) => t.textContent?.trim() ?? ''));
        for (const t of tip) bad.push(`tooltip "${t}" on a verb that already says it`);
      }
    }
  }
  await p.mouse.move(2, 2);
  await p.evaluate(() => document.querySelectorAll('[data-audit-art]').forEach((a) => a.removeAttribute('data-audit-art')));
  return bad;
}

async function tabChecks(p: Page): Promise<string[]> {
  await p.evaluate(() => scrollTo(0, 0));
  await p.mouse.move(2, 2);
  await p.waitForTimeout(900);
  const tab = p.locator('main [role="tab"][aria-selected="false"]').first();
  if (!(await tab.count())) return [];
  const box = await tab.boundingBox();
  if (!box) return [];
  const wanted = ((await tab.textContent()) ?? '').trim();
  await p.evaluate(() => {
    const w = window as unknown as { __tabs: { pos: string; bg: string; anim: string }[]; __tabStop: boolean };
    w.__tabs = [];
    w.__tabStop = false;
    const tick = () => {
      const tabs = [...document.querySelectorAll<HTMLElement>('main [role="tab"]')];
      const pos = tabs
        .map((t) => {
          const sp = [...t.querySelectorAll('span')].find((x) => x.childElementCount === 0 && x.textContent?.trim()) ?? t;
          const r = document.createRange();
          r.selectNodeContents(sp);
          const b = r.getBoundingClientRect();
          return `${(sp.textContent ?? '').trim().slice(0, 12)}@${b.x.toFixed(1)},${b.y.toFixed(1)}`;
        })
        .join(' ');
      const nav = document.querySelector('main nav:not(article nav), main [role="tablist"]:not(article [role="tablist"])');
      const bg = nav
        ? [nav, ...nav.querySelectorAll('*')]
            .filter((e) => {
              const c = getComputedStyle(e);
              const r = e.getBoundingClientRect();
              return r.width > 8 && r.height > 8 && c.backgroundColor !== 'rgba(0, 0, 0, 0)' && +c.opacity > 0.05 && c.visibility !== 'hidden' && !/, 0(\.0\d*)?\)$|\/ 0(\.0\d*)?\)$/.test(c.backgroundColor);
            })
            .map((e) => `${e.tagName.toLowerCase()}${e.getAttribute('data-testid') ? `[${e.getAttribute('data-testid')}]` : ''} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`)
            .join(', ')
        : '';
      const names = new Map<string, number>();
      for (const a of document.getAnimations()) {
        const t = (a.effect as KeyframeEffect | null)?.target;
        if (!t || !t.closest('main') || t.closest('[role="tab"], [data-rx-pillbtn]')) continue;
        const n = (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? '';
        if (!n) continue;
        const where = t.matches('[data-testid="primaryColumn"], main') ? 'the column' : t.closest('article') ? 'posts' : 'page';
        names.set(`${n} on ${where}`, (names.get(`${n} on ${where}`) ?? 0) + 1);
      }
      w.__tabs.push({ pos, bg, anim: [...names].map(([k, v]) => `${k}×${v}`).join(', ') });
      if (!w.__tabStop) requestAnimationFrame(tick);
    };
    tick();
  });
  await p.waitForTimeout(300);
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
  await p.waitForTimeout(250);
  await p.mouse.down();
  await p.waitForTimeout(250);
  await p.mouse.up();
  await p.waitForTimeout(1800);
  const bad = await p.evaluate((wanted) => {
    const w = window as unknown as { __tabs: { pos: string; bg: string; anim: string }[]; __tabStop: boolean };
    w.__tabStop = true;
    const f = w.__tabs;
    const out: string[] = [];
    const now = [...document.querySelectorAll('main [role="tab"][aria-selected="true"]')].map((t) => (t.textContent ?? '').trim());
    if (!now.includes(wanted)) out.push(`the press did not change the tab to "${wanted.slice(0, 20)}" (check not run)`);
    const label = (pos: string) => new Map(pos.split(' ').map((x) => x.split('@') as [string, string]));
    const first = label(f[0]?.pos ?? '');
    const moved = new Set<string>();
    for (const fr of f)
      for (const [k, v] of label(fr.pos)) {
        const a = first.get(k)?.split(',').map(Number);
        const b = v.split(',').map(Number);
        if (a && (Math.abs(a[0]! - b[0]!) > 0.4 || Math.abs(a[1]! - b[1]!) > 0.4)) moved.add(`tab "${k}" moved ${(b[0]! - a[0]!).toFixed(1)},${(b[1]! - a[1]!).toFixed(1)}px`);
      }
    out.push(...moved);
    const steady = new Set([...(f[0]?.bg ?? '').split(', '), ...(f[f.length - 1]?.bg ?? '').split(', ')]);
    const flash = new Set<string>();
    for (const fr of f) for (const b of fr.bg.split(', ')) if (b && !steady.has(b)) flash.add(b);
    for (const b of flash) out.push(`flashes in the tab bar: ${b}`);
    const anims = new Set<string>();
    for (const fr of f)
      for (const a of fr.anim.split(', ')) {
        const m = a.match(/^(.*)×(\d+)$/);
        if (m && (m[1]!.endsWith('the column') || +m[2]! >= 4)) anims.add(m[1]!);
      }
    for (const a of anims) out.push(`starts again on the tab change: ${a}`);
    return out.slice(0, 6);
  }, wanted);
  await p.mouse.move(2, 2);
  return bad;
}

type Row = ReturnType<typeof measure> & { name: string; path: string; shots: string[]; errors: string[]; hover?: string[]; tabs?: string[] };
const findings = (r: Row): [string, string[]][] => [
  ['TABS', r.tabs ?? []],
  ['HOVER', r.hover ?? []],
  ['BASELINE', r.baseline],
  ['sizes', r.sizes],
  ['OVERLAP', r.overlap],
  ['DOUBLE-LINE', r.doubled],
  ['drift', r.drift],
  ['blue', r.blue],
  ['face', r.chirp],
];
const lines = (found: [string, string[]][]) => found.flatMap(([label, list]) => list.map((d) => `${label} ${d}`));
const rows: Row[] = [];

for (const pg of PAGES) {
  if (!pg.path || (only.length && !only.includes(pg.name))) continue;
  errors.length = 0;
  try {
    if (p.url().startsWith('https://x.com')) await setSettings(p, pg.set);
    await p.goto(`https://x.com/${pg.path}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await p.waitForSelector('main article, main [data-testid="cellInnerDiv"], main section, main h2', { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(Number(process.env.SETTLE ?? 3500));
    const shots = [`${pg.name}.png`];
    await p.screenshot({ path: `${out}/${pg.name}.png` });
    const m = await p.evaluate(measure);
    const hover = m.articles ? await hoverChecks(p) : [];
    if (m.articles > 1) {
      await p.evaluate(() => scrollTo(0, 900));
      await p.waitForTimeout(1200);
      await p.screenshot({ path: `${out}/${pg.name}-2.png` });
      shots.push(`${pg.name}-2.png`);
    }
    const tabs = TABBED.has(pg.name) ? await tabChecks(p).catch(() => []) : [];
    const row: Row = { name: pg.name, path: pg.path, shots, errors: [...errors], hover, tabs, ...m };
    rows.push(row);
    const flags = [...findings(row).map(([label, list]) => list.length && `${label} ${list.length}`), pg.media && m.mediaH < 200 && `MEDIA ${m.mediaH}px tall`, m.overflowX > 0 && `overflow ${m.overflowX}`, m.sidebar && 'sidebar'].filter(Boolean);
    console.log(`${pg.name.padEnd(20)} app=${m.app} route=${m.route} ${m.url}  ${flags.length ? '✗ ' + flags.join(', ') : '✓'}`);
  } catch (e) {
    console.log(`${pg.name.padEnd(20)} FAILED ${(e as Error).message.split('\n')[0]}`);
  }
}
if (process.env.THREAD !== '0' && (!only.length || only.includes('chat-thread'))) {
  try {
    await p.goto('https://x.com/i/chat', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await p.waitForTimeout(7000);
    const item = p.locator('[data-testid^="dm-conversation-item"] a').first();
    if (await item.count()) {
      await item.click();
      await p.waitForTimeout(4000);
      const shots: string[] = [];
      const snap = async (n: string) => {
        await p.waitForTimeout(1200);
        await p.screenshot({ path: `${out}/chat-${n}.png` });
        shots.push(`chat-${n}.png`);
      };
      await snap('thread');
      const msg = p.locator('[data-testid^="message-text"]').first();
      for (const [n, btn] of [['hover', ''], ['react', 'message-reaction-button'], ['menu', 'message-overflow-button'], ['reply', 'message-reply-button']] as const) {
        await p.keyboard.press('Escape');
        await msg.hover();
        if (btn) await p.locator(`[data-testid^="${btn}"]`).first().click({ timeout: 5000 }).catch(() => {});
        await snap(n);
      }
      await p.keyboard.press('Escape');
      const m = await p.evaluate(measure);
      rows.push({ name: 'chat-thread', path: 'i/chat/…', shots, errors: [], ...m });
      console.log(`${'chat-thread'.padEnd(20)} ${shots.length} states`);
    }
  } catch (e) {
    console.log(`chat-thread          FAILED ${(e as Error).message.split('\n')[0]}`);
  }
}
await ctx.close();

const report = `${out}/report.json`;
const before: Row[] = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')) : [];
const all = [...new Map([...before, ...rows].map((r) => [r.name, r])).values()];
writeFileSync(report, JSON.stringify(all, null, 2));
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
writeFileSync(
  `${out}/index.html`,
  `<!doctype html><meta charset=utf8><title>x–minimal audit · ${scheme}</title>
<style>body{font:13px/1.5 ui-monospace,monospace;background:#111;color:#ccc;margin:24px}h2{font-size:14px;color:#fff;margin:40px 0 8px}img{width:48%;border:1px solid #333}pre{white-space:pre-wrap;color:#e88}.ok{color:#8c8}a{color:#ccc}</style>
<p>${all.map((r) => `<a href="#${r.name}">${r.name}</a>`).join(' · ')}</p>
${all
  .map((r) => {
    const bad = [...lines(findings(r)), r.overflowX > 0 ? `overflow-x ${r.overflowX}px` : '', r.sidebar ? 'sidebar visible' : '', ...r.errors.map((e) => `error ${e}`)].filter(Boolean);
    return `<h2 id="${r.name}">${r.name} · /${esc(r.path)} · app=${r.app} route=${r.route} · gutters ${r.gutters.join(', ')}</h2>${r.shots.map((s) => `<a href="${s}"><img src="${s}"></a>`).join(' ')}${bad.length ? `<pre>${esc(bad.join('\n'))}</pre>` : '<p class=ok>✓ clean</p>'}`;
  })
  .join('\n')}`,
);
for (const r of all) {
  const loud = lines(findings(r).filter(([label]) => label === label.toUpperCase()));
  if (loud.length) console.log(`\n${r.name}\n  ${loud.join('\n  ')}`);
}
console.log(`\n${all.length} pages → ${out}/index.html`);
