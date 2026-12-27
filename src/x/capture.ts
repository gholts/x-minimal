import { send } from './send';

type Ctx = { app: string | null; route: string; settings: unknown };

const PAGE: Record<string, string> = {
  home: 'home', status: 'a post', profile: 'a profile', explore: 'explore or search', notifications: 'notifications',
  chat: 'chat', bookmarks: 'bookmarks', settings: 'settings', grok: 'grok', media: 'the photo or video viewer', modal: 'a dialog',
};

export function issueUrl(ctx: Ctx, kind: 'page' | 'popup'): string {
  const page = kind === 'popup' ? 'a menu, hover card or popup' : (PAGE[ctx.route] ?? 'another page');
  const where = `${page} (${ctx.app === 'classic' ? "X's classic app" : ctx.app === 'next' ? "X's new app" : "X's app not detected"})`;
  const browserName = /(Edg|OPR|Chrome)\/(\d+)/.exec(navigator.userAgent);
  const os = /Mac/.test(navigator.platform) ? 'macOS' : /Win/.test(navigator.platform) ? 'Windows' : /Linux/.test(navigator.platform) ? 'Linux' : navigator.platform;
  const q = new URLSearchParams({
    template: 'bug.yml',
    title: `[${page}] `,
    page: where,
    version: GM_info.script.version,
    browser: `${browserName ? `${{ Edg: 'Edge', OPR: 'Opera', Chrome: 'Chrome' }[browserName[1]!]} ${browserName[2]}` : 'unknown'} on ${os}`,
  });
  return `${GM_info.script.homepageURL}/issues/new?${q}`;
}

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'LINK', 'META', 'TEMPLATE', 'X-MINIMAL-UI']);
const MAX_ROWS = 8;
const MAX_LINES = 7000;
const REPORT_ROWS = 4;
// A GitHub issue holds 65,536 characters in all.
const REPORT_CHARS = 50_000;

let redact = false;

export async function capture(ctx: Ctx, mode: 'copy' | 'send' | 'report' = 'copy'): Promise<string> {
  redact = mode === 'report';
  const lines: string[] = [];
  const h = document.documentElement;
  if (redact) {
    const ua = /(Edg|OPR|Chrome)\/[\d.]+/.exec(navigator.userAgent)?.[0] ?? 'browser';
    lines.push(`x-minimal report · v${GM_info.script.version} · ${ua} · ${navigator.platform} · names, text and links removed`, `settings ${JSON.stringify(ctx.settings)}`);
  }
  lines.push(
    `x-minimal capture · ${redact ? safePath(location.pathname) : location.pathname.replace(/\d{6,}/g, '#')} · app=${ctx.app} route=${ctx.route} · ${innerWidth}x${innerHeight}`,
    `html ${attrs(h)}`,
    `body bg=${getComputedStyle(document.body).backgroundColor}`,
    '',
  );

  const layers: [string, Element | null] = ['layers', document.getElementById('layers')];
  const roots: [string, Element | null][] = [
    ...(redact ? [layers] : []),
    ['nav', document.querySelector('header[role="banner"], [data-rx-navcol]')],
    ['main', document.querySelector('main')],
    ['aside', document.querySelector('[data-testid="sidebarColumn"], main ~ aside')],
    ...(redact ? [] : [layers]),
  ];
  for (const [name, el] of roots) {
    if (!el) continue;
    lines.push(`── ${name} ──`);
    walk(el, 0, lines);
    lines.push('');
  }
  let text = lines.slice(0, MAX_LINES).join('\n') + (lines.length > MAX_LINES ? `\n… cut at ${MAX_LINES} lines` : '');
  if (redact && text.length > REPORT_CHARS) text = text.slice(0, text.lastIndexOf('\n', REPORT_CHARS)) + `\n… cut at ${REPORT_CHARS} characters, to fit a GitHub issue`;

  const kb = Math.round(text.length / 1024);
  if (mode === 'send') {
    const name = `${ctx.app ?? 'x'}-${ctx.route || 'page'}`;
    const res = await send(name, text);
    return res.ok ? `sent ${kb} KB to the receiver as ${name}` : `send failed (${res.error}). is the receiver running?`;
  }
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0';
    document.documentElement.append(ta);
    ta.select();
    copied = document.execCommand('copy');
    ta.remove();
  }
  if (!copied) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = `x-minimal-capture-${ctx.route || 'page'}.txt`;
    a.click();
  }
  if (redact) return copied ? `copied a ${kb} KB report with names and text left out. paste it into your bug report` : `saved a ${kb} KB report as a file, with names and text left out`;
  return copied ? `copied ${kb} KB of page structure` : `saved ${kb} KB as a file`;
}

function walk(el: Element, depth: number, out: string[]) {
  if (out.length > MAX_LINES || SKIP.has(el.tagName)) return;
  const chain: string[] = [];
  let cur = el;
  while (isPlain(cur) && cur.children.length === 1 && !ownText(cur)) {
    chain.push(tag(cur));
    cur = cur.children[0]!;
  }
  const pad = '  '.repeat(depth);
  const tx = ownText(cur);
  out.push(`${pad}${chain.length ? chain.join(' › ') + ' › ' : ''}${tag(cur)}${attrs(cur) ? ' ' + attrs(cur) : ''}${tx ? ` "${tx}"` : ''}`);

  const name = cur.tagName.toLowerCase();
  if (name === 'svg' || name === 'img' || name === 'video' || name === 'canvas') return;

  if (cur.shadowRoot) {
    out.push(`${pad}  #shadow-root`);
    let srows = 0;
    for (const c of cur.shadowRoot.children) if (!SKIP.has(c.tagName) && ++srows <= 40) walk(c, depth + 2, out);
  }

  const msgs = [...cur.children].filter((c) => c.hasAttribute('data-dm-item-key') || !!c.querySelector(':scope > [data-dm-item-key]'));
  if (msgs.length > 12) {
    out.push(`${pad}  … ${msgs.length - 12} earlier messages`);
    for (const c of cur.children) if (msgs.indexOf(c) === -1 || msgs.indexOf(c) >= msgs.length - 12) walk(c, depth + 1, out);
    return;
  }
  let rows = 0;
  let skipped = 0;
  for (const c of cur.children) {
    const isRow = c.tagName === 'LI' || c.getAttribute('data-testid') === 'cellInnerDiv' || !!c.querySelector(':scope > [data-inbox-row]');
    if (isRow && ++rows > (redact ? REPORT_ROWS : MAX_ROWS)) {
      skipped++;
      continue;
    }
    walk(c, depth + 1, out);
  }
  if (skipped) out.push(`${pad}  … ${skipped} more rows`);
}

function tag(el: Element) {
  const t = el.tagName.toLowerCase();
  const cls = typeof el.className === 'string' ? el.className.trim() : '';
  if (!cls) return t;
  const parts = cls.split(/\s+/);
  const keep = parts[0]?.startsWith('css-') ? parts.slice(0, redact ? 3 : 6) : parts.slice(0, redact ? 8 : 14);
  return `${t}.${keep.join('.')}${parts.length > keep.length ? '…' : ''}`;
}

function attrs(el: Element) {
  const out: string[] = [];
  for (const a of el.attributes) {
    const n = a.name;
    if (!/^(id|role|href|type|dir|tabindex|alt|data-.*|aria-.*)$/.test(n)) continue;
    let v = a.value.replace(/\s+/g, ' ');
    if (redact) {
      out.push(v === '' ? n : `${n}=${JSON.stringify(safeValue(n, v))}`);
      continue;
    }
    if (n === 'href') v = v.replace(/^https?:\/\/(x|twitter)\.com/, '').replace(/\d{6,}/g, '#').replace(/\?.*/, '?…');
    if (n === 'id' && /^(_R_|base-ui|id__)/.test(v)) v = '…';
    if (v.length > 48) v = v.slice(0, 48) + '…';
    out.push(v === '' ? n : `${n}=${JSON.stringify(v)}`);
  }
  return out.join(' ');
}

function isPlain(el: Element) {
  if (el.tagName !== 'DIV' && el.tagName !== 'SPAN') return false;
  for (const a of el.attributes) if (a.name !== 'class' && a.name !== 'style' && a.name !== 'dir') return false;
  return true;
}

function ownText(el: Element) {
  let t = '';
  for (const n of el.childNodes) if (n.nodeType === Node.TEXT_NODE) t += n.textContent ?? '';
  t = t.replace(/\s+/g, ' ').trim();
  if (redact) return t ? `‹${t.length}›` : '';
  return t.length > 40 ? t.slice(0, 40) + '…' : t;
}

const SAFE = /^(role|type|dir|tabindex|data-slot|data-state|data-theme|data-index|data-side|data-icon|data-active|data-selected|data-send-status|aria-(selected|expanded|hidden|haspopup|disabled|checked|modal|level|live|orientation|current|atomic|relevant))$/;
// X's own pages: any other first segment is somebody's handle.
const SYSTEM = new Set(['home', 'explore', 'search', 'notifications', 'messages', 'i', 'settings', 'compose', 'jobs', 'tos', 'privacy', 'hashtag', 'intent', 'login', 'logout', 'follower_requests']);
// Marks that only ever hold one of our own fixed words; every other mark, and any added later, is reported as its length.
const SAFE_RX = new Set(['data-rx-app', 'data-rx-route', 'data-rx-scroll', 'data-rx-run', 'data-rx-kind', 'data-rx-hide', 'data-rx-jf', 'data-rx-phrow', 'data-rx-layer', 'data-rx-sys', 'data-rx-font', 'data-rx-density', 'data-rx-badges', 'data-rx-links', 'data-rx-hometabs', 'data-rx-counts', 'data-rx-banner', 'data-rx-avatars']);
const ids = (v: string) => v.replace(/[0-9a-f]{8}-[0-9a-f-]{20,}/gi, '#').replace(/\d{5,}/g, '#');

function safePath(path: string) {
  const [, first = '', ...rest] = path.split('/');
  if (!first) return '/';
  if (first === 'hashtag') return '/hashtag/‹tag›';
  if (first === 'search') return '/search';
  const tail = rest.map((seg) => (/^(status|photo|video|followers|following|verified_followers|followers_you_follow|with_replies|media|likes|highlights|articles|lists|quotes|retweets|analytics|media_tags|about|members|\d+|#)$/.test(ids(seg)) || (SYSTEM.has(first) && /^([a-z_]+|#)$/.test(ids(seg))) ? ids(seg) : '‹…›'));
  return '/' + [SYSTEM.has(first) ? first : '‹user›', ...tail].join('/');
}

function safeValue(name: string, v: string) {
  if (SAFE.test(name)) return v.length > 48 ? v.slice(0, 48) + '…' : v;
  if (name === 'href') {
    if (/^https?:\/\/(x|twitter)\.com/.test(v) || v.startsWith('/')) return safePath(v.replace(/^https?:\/\/(x|twitter)\.com/, '').replace(/[?#].*/, ''));
    return '‹external link›';
  }
  if (name === 'data-testid') return ids(v.replace(/^(UserAvatar-Container-).*/, '$1‹user›')).replace(/[A-Za-z]*\d[A-Za-z0-9]*|[A-Za-z]+\d+[A-Za-z0-9]*/g, (m) => (/^\d+$/.test(m) ? m : '‹…›'));
  if (SAFE_RX.has(name) && /^[a-z0-9 _-]{0,32}$/i.test(v) && !/\d{5}/.test(v)) return v;
  return `‹${v.length}›`;
}
