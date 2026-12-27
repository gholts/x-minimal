import { CHOICES, DEFAULTS, type Settings } from '../settings';
import STYLE from './ui.css';

type Counts = { notifications: string; chat: string; me: string };
export type Person = { handle: string; name: string; avatar: string; verified: boolean; note: string };
type Deps = {
  settings: () => Settings;
  save: (s: Partial<Settings>) => void;
  go: (path: string) => void;
  write: () => void;
  search: (q: string) => void;
  people: (q: string) => Promise<Person[]>;
  counts: () => Counts;
  capture: (mode: 'copy' | 'send' | 'report') => Promise<string>;
  check: () => Promise<string>;
  captureNext: (mode: 'copy' | 'send' | 'report') => Promise<string>;
  report: (kind: 'page' | 'popup') => Promise<string>;
  measure: () => Promise<string>;
};
export type Ui = {
  hide: (on: boolean) => void;
  update: (s: Settings) => void;
  route: (path: string, route: string) => void;
  modal: (kind: 'sheet' | 'viewer' | null) => void;
  railRight: () => number;
  toast: (msg: string, action?: { label: string; run: () => void }) => void;
  scrolling: (on: boolean) => void;
};

type Cmd = {
  group: 'go' | 'do' | 'people' | 'tune' | 'debug';
  person?: Person;
  label: string;
  hint?: string;
  run?: () => void;
  key?: keyof Settings;
  options?: readonly string[];
  note?: string;
  section?: string;
  show?: Record<string, string>;
};

type Tune = { section: string; key: keyof Settings; label: string; options: readonly string[]; note: string; show?: Record<string, string> };
const ONOFF = ['on', 'off'] as const;
const VERIFIED =
  'M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34zm-11.71 4.2L6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36-6.2 6.77z';
const TUNE: Tune[] = [
  { section: 'look', key: 'font', label: 'font', options: CHOICES.font, show: { x: 'x default' }, note: 'your system’s sans, its mono, or x’s own font' },
  { section: 'look', key: 'readSize', label: 'post text size', options: CHOICES.readSize, note: 'in px' },
  { section: 'look', key: 'case', label: 'labels', options: CHOICES.case, show: { lower: 'lowercase', x: 'as x writes' }, note: 'menus, tabs and buttons; names and posts never change' },
  { section: 'look', key: 'density', label: 'spacing', options: CHOICES.density, note: 'room between posts' },
  { section: 'look', key: 'banner', label: 'profile banners', options: CHOICES.banner, note: 'the photo across the top of a profile' },

  { section: 'posts', key: 'counts', label: 'counts in the feed', options: CHOICES.counts, show: { hover: 'on hover', on: 'always' }, note: 'reply, repost and like numbers under posts' },
  { section: 'posts', key: 'views', label: 'view counts', options: CHOICES.views, show: { post: 'opened post' }, note: 'on an opened post’s date line, or nowhere' },
  { section: 'posts', key: 'avatars', label: 'avatars', options: CHOICES.avatars, show: { color: 'color', mono: 'gray' }, note: 'in color, gray until you point at them, or none' },
  { section: 'posts', key: 'badges', label: 'verified badges', options: CHOICES.badges, show: { ink: 'plain' }, note: 'the check beside names: text color, x’s blue, or hidden' },
  { section: 'posts', key: 'links', label: 'link cards', options: CHOICES.links, note: 'links with no picture: an outlined card, or two plain lines' },
  { section: 'posts', key: 'boosted', label: 'boosted posts', options: CHOICES.boosted, note: 'posts someone paid to push into your feed' },

  { section: 'home', key: 'homeTabs', label: 'feed tabs', options: CHOICES.homeTabs, note: 'the for you and following bar at the top of home' },
  { section: 'home', key: 'marker', label: 'left-off line', options: ONOFF, note: 'in following, a line where you stopped reading last time' },
  { section: 'home', key: 'railLists', label: 'lists link', options: ONOFF, note: 'lists in the left rail, under bookmarks' },

  { section: 'general', key: 'enabled', label: 'kill switch', options: ['off', 'on'], show: { off: 'on', on: 'off' }, note: 'on is stock x (also ⌥⇧r or the violentmonkey menu)' },
];

const X_LOGO =
  'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z';

export function mountUi(d: Deps): Ui {
  const host = document.createElement('x-minimal-ui');
  host.style.cssText = 'all:initial;position:fixed;inset:0 auto auto 0;z-index:2147483000;';
  const root = host.attachShadow({ mode: __E2E__ ? 'open' : 'closed' });
  root.innerHTML = `<style>${STYLE}</style>
    <nav class="rail" aria-label="x–minimal">
      <a class="mark" href="/home" data-go="/home" aria-label="X, home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${X_LOGO}"/></svg></a>
      <div class="items"></div>
      <div class="gap"></div>
      <a href="#" data-act="write">write <kbd>n</kbd></a>
      <a href="#" data-act="search">search <kbd>/</kbd></a>
      <a href="#" data-act="tune">tune <kbd>${navigator.platform.includes('Mac') ? '⌘' : 'ctrl '}k</kbd></a>
    </nav>
    <div class="toast" hidden></div>
    <div class="scrim" hidden>
      <div class="pal" role="dialog" aria-label="x–minimal palette">
        <label class="bar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0m3 10-5-5"/></svg><input spellcheck="false" autocomplete="off"></label>
        <div class="secs" hidden></div>
        <div class="list" role="listbox"></div>
      </div>
    </div>`;
  document.documentElement.append(host);

  const $ = <T extends Element>(q: string) => root.querySelector(q) as T;
  const rail = $<HTMLElement>('.rail');
  const items = $<HTMLElement>('.items');
  const scrim = $<HTMLElement>('.scrim');
  const input = $<HTMLInputElement>('input');
  const list = $<HTMLElement>('.list');
  const pal = $<HTMLElement>('.pal');
  const secs = $<HTMLElement>('.secs');
  scrim.addEventListener(
    'wheel',
    (e) => {
      const overList = e.composedPath().includes(list) && list.scrollHeight > list.clientHeight + 1;
      if (!overList) e.preventDefault();
    },
    { passive: false },
  );
  const toastEl = $<HTMLElement>('.toast');
  let toastTimer = 0;
  function toast(msg: string, action?: { label: string; run: () => void }) {
    toastEl.textContent = msg;
    if (action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = action.label;
      b.onclick = () => {
        toastEl.hidden = true;
        action.run();
      };
      toastEl.append(b);
    }
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastEl.hidden = true), action ? 3200 : 4200);
  }

  for (const t of ['keydown', 'keyup', 'keypress'] as const) root.addEventListener(t, (e) => e.stopPropagation());

  let path = location.pathname;

  function nav(): { label: string; path: string; count?: string; also?: RegExp }[] {
    const c = d.counts();
    const me = /^[A-Za-z0-9_]{1,15}$/.test(c.me) ? c.me : '';
    return [
      { label: 'home', path: '/home' },
      { label: 'explore', path: '/explore' },
      { label: 'notifications', path: '/notifications', count: c.notifications },
      { label: 'chat', path: '/i/chat', count: c.chat },
      {
        label: 'bookmarks',
        path: '/i/bookmarks',
        also: new RegExp(`^/i/(bookmarks|history|saved)(/|$)|/bookmarks(/|$)${me ? `|^/${me}/likes/?$` : ''}`, 'i'),
      },
      ...(me
        ? [
            ...(d.settings().railLists ? [{ label: 'lists', path: `/${me}/lists` }] : []),
            { label: 'profile', path: `/${me}` },
          ]
        : []),
    ];
  }

  function drawRail() {
    const all = nav();
    const current = all
      .filter((n) => path === n.path || (n.path !== '/home' && path.startsWith(n.path + '/')) || !!n.also?.test(path))
      .map((n) => ({ path: n.path, rank: n.also?.test(path) ? 1e3 : n.path.length }))
      .sort((a, b) => b.rank - a.rank)[0]?.path;
    items.innerHTML = all
      .map((n) => {
        const on = n.path === current;
        return `<a href="${esc(n.path)}" data-go="${esc(n.path)}" class="${on ? 'on' : ''}">${n.label}${n.count ? `<span class="n">${esc(n.count)}</span>` : ''}</a>`;
      })
      .join('');
  }

  rail.addEventListener('click', (e) => {
    const a = (e.target as Element).closest('a');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (a.dataset.go) d.go(a.dataset.go);
    else if (a.dataset.act === 'write') d.write();
    else if (a.dataset.act === 'search') open('');
    else if (a.dataset.act === 'tune') open('', 'tune');
  });

  let sel = 0;
  let shown: Cmd[] = [];
  let tuneOnly = false;
  let people: Person[] = [];
  let peopleTimer = 0;
  let peopleAsk = 0;
  const who = (q: string) => q.trim().replace(/^@/, '').trim();
  function askPeople() {
    clearTimeout(peopleTimer);
    const q = who(input.value);
    if (tuneOnly || !q) {
      people = [];
      return;
    }
    const ask = ++peopleAsk;
    peopleTimer = window.setTimeout(() => {
      void d.people(q).then((list) => {
        if (ask !== peopleAsk || scrim.hidden) return;
        people = list;
        drawList();
      });
    }, 130);
  }

  function commands(q: string): Cmd[] {
    const s = d.settings();
    const go: Cmd[] = nav().map((n) => ({
      group: 'go',
      label: n.label,
      hint: n.count,
      run: () => d.go(n.path),
    }));
    const act: Cmd[] = [
      { group: 'do', label: 'write a post', hint: 'n', run: d.write },
      { group: 'do', label: 'tune x–minimal', run: () => open('', 'tune') },
    ];
    const say = (what: string, job: Promise<string>) => void job.then(toast, (e) => toast(`${what} failed: ${e}`));
    const debug: Cmd[] = [
      ...(__DEV__
        ? ([
            { group: 'debug', label: 'measure lag (27s)', hint: 'scroll as usual', run: () => { toast('measuring for about 27s. scroll and hover as usual; x will switch looks partway'); say('measure', d.measure()); } },
            { group: 'debug', label: 'send page structure', hint: 'dev receiver', run: () => say('send', d.capture('send')) },
            { group: 'debug', label: 'check styles', hint: 'what still looks like x', run: () => say('check', d.check()) },
            { group: 'debug', label: 'send the next popup', hint: 'hover card, menu…', run: () => { toast('open a hover card or menu: it sends when it appears'); say('send', d.captureNext('send')); } },
            { group: 'debug', label: 'copy the next popup', hint: 'hover card, menu…', run: () => { toast('open a hover card or menu: it is copied when it appears'); say('copy', d.captureNext('copy')); } },
            { group: 'debug', label: 'copy page structure', hint: 'clipboard', run: () => say('capture', d.capture('copy')) },
          ] satisfies Cmd[])
        : []),
      { group: 'debug', label: 'report a problem', note: 'copies this page’s outline (names, text and links removed) and opens a github bug report to paste it into', run: () => say('report', d.report('page')) },
      { group: 'debug', label: 'report a popup', note: 'the same for a menu or hover card: choose this, then open it', run: () => { toast('open the menu or hover card: the report is made as it appears'); say('report', d.report('popup')); } },
      { group: 'debug', label: 'copy a report', note: 'the same outline, only copied, to send another way', run: () => say('report', d.capture('report')) },
    ];
    const tune: Cmd[] = TUNE.map((t) => ({ group: 'tune', label: t.label, key: t.key, options: t.options, note: t.note, section: t.section, show: t.show }));
    const all = [...go, ...act, ...tune, ...debug];
    const query = q.trim().toLowerCase();
    if (!query && tuneOnly) return [...tune, ...debug];
    if (!query) return [...(s.enabled ? [] : tune.filter((t) => t.key === 'enabled')), ...go, ...act];
    const hits = all.filter((c) => c.label.includes(query) || c.group.startsWith(query) || !!c.section?.startsWith(query) || (tuneOnly && !!c.note?.includes(query)) || !!c.options?.some((o) => (c.show?.[o] ?? o) === query));
    if (tuneOnly) return hits.filter((c) => c.group === 'tune' || c.group === 'debug');
    const folk: Cmd[] = (query === 'tune' ? [] : people).map((p) => ({ group: 'people', label: p.name, hint: p.note, person: p, run: () => d.go(`/${p.handle}`) }));
    const find: Cmd[] = query !== 'tune' && who(q) ? [{ group: 'do', label: `search x for “${q.trim()}”`, run: () => d.search(q.trim()) }] : [];
    if (query.startsWith('@')) return [...folk, ...find];
    const named = hits.filter((c) => c.label.startsWith(query));
    const rest = hits.filter((c) => !named.includes(c));
    return [...named, ...rest.filter((c) => c.group === 'go' || c.group === 'do'), ...folk, ...rest.filter((c) => c.group !== 'go' && c.group !== 'do'), ...find];
  }

  function value(c: Cmd) {
    const v = d.settings()[c.key!];
    return typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v);
  }

  function defVal(c: Cmd) {
    const v = DEFAULTS[c.key!];
    return typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v);
  }

  function set(c: Cmd, opt: string) {
    const cur = d.settings()[c.key!];
    d.save({ [c.key!]: typeof cur === 'boolean' ? opt === 'on' : opt } as Partial<Settings>);
    armed = false;
    drawList();
  }

  let armed = false;
  let litSec = '';
  let secHold = 0;
  function drawSections() {
    secs.hidden = !tuneOnly || !!input.value.trim();
    if (secs.hidden) return;
    const names = [...new Set(TUNE.map((x) => x.section))];
    if (!names.includes(litSec)) litSec = names[0]!;
    secs.innerHTML = names.map((n) => `<span data-sec="${n}" class="${n === litSec ? 'on' : ''}">${n}</span>`).join('');
  }
  const secTop = (g: HTMLElement) => g.offsetTop - list.offsetTop;
  secs.addEventListener('click', (e) => {
    const name = (e.target as Element).closest<HTMLElement>('[data-sec]')?.dataset.sec;
    if (!name) return;
    const i = shown.findIndex((c) => c.section === name);
    if (i >= 0) sel = i;
    litSec = name;
    secHold = Date.now() + 300;
    drawList();
    const g = list.querySelector<HTMLElement>(`.g[data-sec="${name}"]`);
    if (g) list.scrollTop = secTop(g);
    input.focus();
  });
  list.addEventListener('scroll', () => {
    if (secs.hidden || Date.now() < secHold) return;
    let cur = '';
    for (const g of list.querySelectorAll<HTMLElement>('.g[data-sec]')) if (secTop(g) <= list.scrollTop + 12) cur = g.dataset.sec!;
    if (list.scrollTop + list.clientHeight >= list.scrollHeight - 2) cur = TUNE[TUNE.length - 1]!.section;
    if (!cur || cur === litSec) return;
    litSec = cur;
    for (const el of secs.children) el.classList.toggle('on', (el as HTMLElement).dataset.sec === cur);
  }, { passive: true });
  function resetAll() {
    if (armed) d.save(Object.fromEntries(TUNE.map((x) => [x.key, DEFAULTS[x.key]])) as Partial<Settings>);
    armed = !armed;
    drawList();
    input.focus();
  }

  function step(c: Cmd, dir: 1 | -1) {
    const o = c.options!;
    set(c, o[(o.indexOf(value(c)) + dir + o.length) % o.length] ?? o[0]!);
  }

  function lit(label: string) {
    const q = input.value.trim().toLowerCase();
    const at = q ? label.toLowerCase().indexOf(q) : -1;
    return at < 0 ? esc(label) : `${esc(label.slice(0, at))}<mark>${esc(label.slice(at, at + q.length))}</mark>${esc(label.slice(at + q.length))}`;
  }

  function drawList() {
    shown = commands(input.value);
    drawSections();
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    let last = '';
    list.innerHTML = shown
      .map((c, i) => {
        const title = c.section ?? c.group;
        const head = title !== last ? `<div class="g"${c.section ? ` data-sec="${c.section}"` : ''}>${title}</div>` : '';
        last = title;
        const chg = !!c.options && value(c) !== defVal(c);
        const right = c.options
          ? `${chg ? '<u class="rs" data-reset>reset</u>' : ''}<span class="seg">${c.options.map((o) => `<span data-opt="${o}" class="${o === value(c) ? 'on' : ''}">${c.show?.[o] ?? o}</span>`).join('')}</span>`
          : `<span class="hint">${esc(String(c.hint ?? ''))}</span>`;
        const face = c.person ? (c.person.avatar ? `<img class="av" src="${esc(c.person.avatar)}" alt="">` : '<span class="av"></span>') : '';
        const lab = c.person ? `<span class="who"><b>${esc(c.label)}</b>${c.person.verified && d.settings().badges !== 'hide' ? `<svg class="vf${d.settings().badges === 'blue' ? ' blue' : ''}" viewBox="0 0 24 24" role="img" aria-label="verified"><path d="${VERIFIED}"/></svg>` : ''}<span>@${esc(c.person.handle)}</span></span>` : `<span class="lab"><span>${lit(c.label)}</span>${c.note ? `<small>${esc(c.note)}</small>` : ''}</span>`;
        return `${head}<div class="it ${i === sel ? 'sel' : ''}" data-i="${i}" role="option">${face}${lab}${right}</div>`;
      })
      .join('');
    if (tuneOnly) {
      const saved = d.settings();
      const n = TUNE.filter((x) => saved[x.key] !== DEFAULTS[x.key]).length;
      if (n) list.insertAdjacentHTML('beforeend', `<div class="foot"><u data-resetall>${armed ? `reset ${n} ${n === 1 ? 'setting' : 'settings'}?` : 'reset all'}</u></div>`);
    }
    list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  }

  function open(q: string, focus?: 'tune') {
    scrim.hidden = false;
    input.value = q;
    input.placeholder = focus === 'tune' ? 'tune' : 'search';
    tuneOnly = focus === 'tune';
    pal.classList.toggle('tune', tuneOnly);
    armed = false;
    litSec = '';
    sel = 0;
    people = [];
    askPeople();
    drawList();
    requestAnimationFrame(() => input.focus());
  }
  function close() {
    scrim.hidden = true;
    input.blur();
  }

  input.addEventListener('input', () => {
    sel = 0;
    askPeople();
    drawList();
  });
  input.addEventListener('keydown', (e) => {
    const c = shown[sel];
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown') sel = Math.min(sel + 1, shown.length - 1);
    else if (e.key === 'ArrowUp') sel = Math.max(sel - 1, 0);
    else if (c?.options && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) step(c, e.key === 'ArrowRight' ? 1 : -1);
    else if (e.key === 'Enter' && c) {
      if (c.options) step(c, 1);
      else {
        close();
        c.run?.();
      }
    } else return;
    e.preventDefault();
    drawList();
  });
  list.addEventListener('mousemove', (e) => {
    const it = (e.target as Element).closest<HTMLElement>('.it');
    if (!it) return;
    const i = Number(it.dataset.i);
    if (i === sel) return;
    list.querySelector('.sel')?.classList.remove('sel');
    it.classList.add('sel');
    sel = i;
  });
  list.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('[data-resetall]')) {
      resetAll();
      return;
    }
    const it = t.closest<HTMLElement>('.it');
    if (!it) return;
    const c = shown[Number(it.dataset.i)];
    if (!c) return;
    const opt = t.closest<HTMLElement>('[data-opt]')?.dataset.opt;
    if (c.options && t.closest('[data-reset]')) set(c, defVal(c));
    else if (c.options) opt ? set(c, opt) : step(c, 1);
    else {
      close();
      c.run?.();
    }
  });
  scrim.addEventListener('mousedown', (e) => {
    if (e.target === scrim) close();
  });

  addEventListener(
    'keydown',
    (e) => {
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && k === 'k') {
        e.preventDefault();
        e.stopImmediatePropagation();
        scrim.hidden ? open('') : close();
      } else if (k === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !editing(e) && d.settings().enabled) {
        e.preventDefault();
        e.stopImmediatePropagation();
        open('');
      }
    },
    true,
  );

  return {
    hide(on) {
      host.style.display = on ? 'none' : '';
    },
    update(s) {
      host.toggleAttribute('data-off', !s.enabled);
      rail.hidden = !s.enabled;
      drawRail();
      if (!scrim.hidden) drawList();
    },
    route(p, route) {
      path = p;
      host.dataset.route = route;
      drawRail();
    },
    modal(kind) {
      if (kind) host.dataset.modal = kind;
      else delete host.dataset.modal;
    },
    railRight() {
      return rail.getBoundingClientRect().right;
    },
    toast,
    scrolling(on) {
      host.toggleAttribute('data-scrolling', on);
    },
  };
}

function editing(e: KeyboardEvent) {
  const t = e.composedPath()[0] as HTMLElement | undefined;
  return !!t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName));
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
