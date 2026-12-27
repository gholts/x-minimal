type App = 'next' | 'classic';
type Alias = { name: string; op: string; v: string; attr: string };
export const aliases: Alias[] = [];
const NEXT = /\.x-[a-z]|\[data-engagement|\[data-slot|\[data-post-avatar|\[data-navigation-stop|\[data-pinned-timeline|\.text-(secondary|tertiary|primary|subtext|headline|body)|\[data-who-to-follow|\[data-ad-disclosure|\.sticky\b|\[data-icon|\.whitespace-pre|\[data-grok-composer|\[data-subscription|\[data-claim|\[data-spaces-dock|\.shadow-popup/;
const CLASSIC = /data-testid|aria-label|role=|#layers|\.r-[a-z0-9]{5,}|data-rx-(?!route|app)|href|#react-root|\[dir/;
const COMPOSER = /inline_reply|DraftEditor|toolBar|tweetTextarea|tweetButton|attachments|Add photos|Add a GIF/;
const NOT_ONLY_COMPOSER = /\barticle\b|#layers :not|primaryColumn\] \[role='tab/;
function groupOfSelector(sel: string): string {
  const m = /^html\[data-rx-route=['"]?([\w-]+)['"]?\]/.exec(sel);
  if (m) return m[1]!;
  if (sel.includes('[data-rx-an]')) return 'other';
  if (COMPOSER.test(sel) && !NOT_ONLY_COMPOSER.test(sel)) return 'composer';
  if (/data-testid=['"]?(trend|news_)/.test(sel)) return 'explore';
  if (/data-testid=['"]?(listCell|inlinePrompt|cellThumbnail)/.test(sel)) return 'lists';
  if (/data-testid=['"]?notification/.test(sel)) return 'notifications';
  if (/UserProfileHeader|data-rx-profile|data-rx-banner|data-rx-affil|data-rx-ptitle|data-testid=['"]?(UserName|UserJoinDate|UserUrl|UserLocation|userActions|editProfileButton)/.test(sel) && !/HoverCard|data-rx-hc/.test(sel)) return 'profile';
  if (NEXT.test(sel) && !CLASSIC.test(sel)) return 'next';
  return 'base';
}
function splitTop(text: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === sep && depth === 0) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return out;
}
const LAYER_ONLY = /data-testid=['"]?(toast|HoverCard|sheetDialog|mask)|role=['"]?(menu|menuitem|tooltip)|data-rx-popover/;
const NOT_LAYER_ONLY = /\barticle\b|\bmain\b|primaryColumn|UserDescription|data-rx-hc|#layers|aria-modal|form\[role|hoverCardParent/;
function firstTopIs(sel: string): [number, number] | null {
  let depth = 0;
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (depth === 0 && sel.startsWith(':is(', i)) {
      let d = 0;
      for (let j = i + 3; j < sel.length; j++) {
        if (sel[j] === '(' || sel[j] === '[') d++;
        else if (sel[j] === ')' || sel[j] === ']') {
          if (--d === 0) return [i, j];
        }
      }
      return null;
    }
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
  }
  return null;
}
function rewrite(sel: string, app: App | null): string[] {
  let out = [sel.trim()];
  if (app === 'classic') {
    out = out.flatMap((x) => {
      if (!NEXT.test(x) || x.includes('[data-rx-an]') || /:not\([^)]*(\.x-|\.text-|data-slot|data-engagement)/.test(x)) return [x];
      const at = firstTopIs(x);
      if (!at) return [];
      const args = splitTop(x.slice(at[0] + 4, at[1]), ',').map((a) => a.trim()).filter((a) => !NEXT.test(a));
      if (!args.length) return [];
      const y = `${x.slice(0, at[0])}:is(${args.join(',')})${x.slice(at[1] + 1)}`;
      return NEXT.test(y.replace(`:is(${args.join(',')})`, '')) ? [] : [y];
    });
  }
  out = out.flatMap((x) => {
    const at = firstTopIs(x);
    if (!at) return [x];
    const before = x.slice(0, at[0]);
    const after = x.slice(at[1] + 1);
    const leading = before === '' && !after.startsWith('::');
    const trailing = after === '' && /[\s>+~]$/.test(before);
    if (!leading && !trailing) return [x];
    return splitTop(x.slice(at[0] + 4, at[1]), ',').map((a) => `${before}${a.trim()}${after}`);
  });
  for (let pass = 0; pass < 2; pass++) {
    out = out.flatMap((x) => {
      if (out.length > 12) return [x];
      const at = firstTopIs(x);
      if (!at) return [x];
      const before = x.slice(0, at[0]);
      const after = x.slice(at[1] + 1);
      if (after.startsWith('::') || !before || !after) return [x];
      const args = splitTop(x.slice(at[0] + 4, at[1]), ',').map((a) => a.trim());
      if (args.length > 4 || !args.every((a) => /^([a-z][a-z0-9]*|\[[^\]]+\]|[a-z][a-z0-9]*\[[^\]]+\])$/.test(a))) return [x];
      const spec = (a: string) => (/\[/.test(a) ? 10 : 0) + (/^[a-z]/.test(a) ? 1 : 0);
      const max = Math.max(...args.map(spec));
      return args.map((a) => `${before}${a}${max - spec(a) >= 9 ? ':not([_])' : ''}${after}`);
    });
  }
  out = out.map((x) => x.replace(/(^|[\s>])(div|span|\*)?:nth-child\(2\)/g, (_m, pre: string, tag?: string) => `${pre}:first-child + ${tag ?? '*'}`));
  out = out.map((x) => {
    if (!LAYER_ONLY.test(x) || NOT_LAYER_ONLY.test(x)) return x;
    const m = /^(html\S*\s+)?(.*)$/.exec(x)!;
    return `${m[1] ?? ''}#layers ${m[2]}`;
  });
  return out;
}
const ALIAS_PREFIX: Record<string, string> = { 'data-testid': 'data-rxt-', role: 'data-rxr-', 'aria-modal': 'data-rxm-', 'aria-label': 'data-rxl-' };
const ALIAS_RE = /\[(data-testid|role|aria-modal|aria-label)([\^$*]?)=(['"]?)([^'"\]]+)\3\]/g;
function alias(name: string, op: string, raw: string): string {
  const v = raw.replace(/\\(.)/g, '$1'); // the minifier writes card.wrapper as card\.wrapper
  const attr = `${ALIAS_PREFIX[name]}${v.toLowerCase().replace(/[^a-z0-9]+/g, '-')}${op === '^' ? '-pre' : op === '$' ? '-suf' : op === '*' ? '-has' : ''}`;
  if (!aliases.some((a) => a.attr === attr && a.op === op && a.v === v)) aliases.push({ name, op, v, attr });
  return `[${attr}]`;
}
function aliasTestids(sel: string): string {
  return sel.replace(ALIAS_RE, (_m, name: string, op: string, _q: string, raw: string) => alias(name, op, raw));
}
function near(sel: string): string {
  return sel.replace(/^((?:(?!:has\().)*?[^\s>+~(])(:not\(:has\(|:has\()(?!\s*[+~])((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)(\)+)(?=[\s>+~])/, (all, x: string, open: string, y: string, close: string) =>
    x.split('(').length !== x.split(')').length ? all : `${x}${open}${splitTop(y, ',').map((a) => `${a}:where(${x} *)`).join(',')}${close}`,
  );
}
export function compile(css: string, app: App | null): string {
  let out = '';
  let depth = 0;
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) {
      const rule = css.slice(start, i + 1).trim();
      start = i + 1;
      const brace = rule.indexOf('{');
      if (rule.startsWith('@') || rule.indexOf('{', brace + 1) !== -1) {
        out += `${rule}\n`;
        continue;
      }
      const by = new Map<string, string[]>();
      for (const sel of splitTop(rule.slice(0, brace), ',').flatMap((x) => rewrite(x, app))) {
        const group = groupOfSelector(sel);
        if (app === 'classic' && group === 'next') continue;
        const gated = group !== 'composer' ? sel : /^html\b/.test(sel) ? sel.replace('html', 'html:where([rx-composer])') : `:where(html[rx-composer]) ${sel}`;
        const tag = /base|next|composer/.test(group) ? '' : `/*${group}*/`;
        by.set(tag, [...(by.get(tag) ?? []), aliasTestids(near(gated))]);
      }
      for (const [tag, sels] of by) out += `${tag}${sels.join(',')}${rule.slice(brace)}\n`;
    }
  }
  return out;
}
