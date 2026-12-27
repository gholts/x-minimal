import css from './base.css';
import classicCss from './classic.css';
import nextCss from './next.css';
import chatCss from './chat.css';
import callsCss from './calls.css';
import { DEFAULTS, KEY, sanitize, type Settings } from '../settings';
import { ALIAS_NAMES, aliasesOf } from '../stamp';
import { mountUi, type Person, type Ui } from './ui';
import { capture, issueUrl } from './capture';
import { send } from './send';
import { measure, timed } from './perf';
import { checkStyles } from './check';

type App = 'next' | 'classic';
const GAP = '\u2003';
const MAP = css.slice(css.indexOf('--rx-map-start'), css.indexOf('--rx-map-end'));
const SHADOWED = '[data-testid="xchatEmbedRoute"], [data-testid="xchatEmbedShare"], [data-testid="xcallsRemoteHost"]';

export default {
  main() {
    const html = document.documentElement;
    let s: Settings = readSettings();
    let wasOn = s.enabled;
    let ui: Ui | null = null;
    let app: App | null = null;
    let href = '';
    let route = '';
    let landed = 0;
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
    const ground = () => (systemDark.matches ? 'ink' : 'paper');
    systemDark.addEventListener('change', () => applyGround());
    let hoverEl: Element | null = null;
    let xTheme: string | null = null;

    const [BASE = '', GATED = ''] = css.split(/rx-gate\s*\{[^}]*\}/);
    const base = new CSSStyleSheet();
    const sheet = new CSSStyleSheet();
    let shown = '';
    base.replaceSync(BASE);
    let composerOn = false;
    const signedOut = () => !/(?:^|;\s*)twid=/.test(document.cookie);
    let bare = signedOut();
    const chatRuns = new Map<string, 'first' | 'cont'>();
    let chatTries = 0;
    let composerGone = 0;
    const active = () => s.enabled && !bare;
    function syncOn() {
      if (active() && !html.hasAttribute('data-rx')) {
        stampTree(html);
        fresh.add(document);
        said = new WeakMap();
      }
      html.toggleAttribute('data-rx', active());
      syncSheets();
    }
    function syncSheets() {
      html.toggleAttribute('rx-composer', composerOn || route === 'status');
      sheet.disabled = !active();
      if (sheet.disabled || !document.body) return;
      const lists = /\/lists\b|\/i\/communities|\/communities\b/.test(location.pathname) || /[?&]f=list\b/.test(location.search);
      const groups = `${route}|${lists && 'lists'}`;
      if (shown === `${app} ${groups}`) return;
      shown = `${app} ${groups}`;
      const rules = app === 'classic' ? classicCss : app ? nextCss : GATED;
      sheet.replaceSync(rules.replace(new RegExp(`^/\\*(?!(${groups})\\*/).*\\n`, 'gm'), ''));
    }
    function adopt() {
      const now = document.adoptedStyleSheets;
      if (!now.includes(sheet)) document.adoptedStyleSheets = [...now.filter((x) => x !== base), base, sheet];
    }
    const fresh = new Set<Document | Element>([document]);
    let said = new WeakMap<Element, string>();
    new MutationObserver((records) => {
      for (const r of records) stamp(r.target as Element, r.attributeName, r.oldValue);
    }).observe(html, { attributes: true, attributeFilter: ALIAS_NAMES, attributeOldValue: true, subtree: true });
    if (s.enabled) nightCookie();
    apply();

    GM_addValueChangeListener<Settings>(KEY, (_key, _old, value, remote) => {
      if (!remote) return;
      s = sanitize(value);
      apply();
    });

    function save(next: Partial<Settings>) {
      s = { ...s, ...next };
      apply();
      GM_setValue(KEY, s);
    }
    const toggle = () => save({ enabled: !s.enabled });
    GM_registerMenuCommand('kill switch (⌥⇧r)', toggle);
    addEventListener(
      'keydown',
      (e) => {
        if (e.code !== 'KeyR' || !e.altKey || !e.shiftKey || e.metaKey || e.ctrlKey || e.repeat) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        toggle();
      },
      true,
    );

    function apply() {
      if (s.enabled && !wasOn) kick();
      wasOn = s.enabled;
      adopt();
      syncOn();
      for (const h of document.querySelectorAll(SHADOWED))
        for (const el of h.shadowRoot?.querySelectorAll<HTMLStyleElement>('#x-minimal-chat, #x-minimal-calls') ?? []) el.media = s.enabled ? '' : 'not all';
      const size = Number(s.readSize) - (s.font === 'mono' ? 1 : 0);
      html.style.setProperty('--rx-read-size', `${size}px`);
      html.style.setProperty('--rx-read-lh', `${Math.round(size * (s.font === 'mono' ? 1.62 : 1.53))}px`);
      Object.assign(html.dataset, { rxFont: s.font, rxHometabs: s.homeTabs, rxCounts: s.counts, rxAvatars: s.avatars, rxBanner: s.banner, rxDensity: s.density, rxBadges: s.badges, rxLinks: s.links });
      chatSheets();
      html.style.setProperty('--rx-case', s.case === 'x' ? 'none' : 'lowercase');
      applyGround();
      ui?.update(s);
    }

    function groundWanted() {
      if (!s.enabled || app === 'classic') return null;
      return ground() === 'ink' ? 'dark' : 'light';
    }

    function applyGround() {
      if (app === 'classic') {
        themeDirty = true;
        return classicTheme();
      }
      const want = groundWanted();
      if (want) {
        if (xTheme === null) xTheme = html.getAttribute('data-theme') ?? 'light';
        html.setAttribute('data-theme', want);
      } else if (xTheme !== null) {
        html.setAttribute('data-theme', xTheme);
        xTheme = null;
      }
    }

    let classicBg = '';
    let themeDirty = true;
    let bodyWatched = false;
    let offSince = 0;
    function nightCookie() {
      const v = `night_mode=${ground() === 'ink' ? 2 : 0}`;
      if (!document.cookie.split('; ').includes(v)) document.cookie = `${v}; domain=.${location.hostname.replace(/^(www|pro)\./, '')}; path=/; max-age=31536000; secure; samesite=lax`;
    }
    function classicTheme() {
      if (!document.body) return;
      if (s.enabled && document.getElementById('placeholder')) return html.setAttribute('data-theme', ground() === 'ink' ? 'dark' : 'light');
      if (!bodyWatched) {
        bodyWatched = true;
        new MutationObserver(() => (themeDirty = true)).observe(document.body, { attributes: true, attributeFilter: ['style', 'class'] });
      }
      if (!themeDirty) return;
      themeDirty = false;
      // X's own inline color first: the sheet repaints <body> from the palette, so the computed one is ours.
      const bg = document.body.style.backgroundColor || getComputedStyle(document.body).backgroundColor;
      if (!bg || bg === 'rgba(0, 0, 0, 0)') return;
      const [r = 0, g = 0, b = 0] = bg.match(/\d+/g)?.map(Number) ?? [];
      const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
      const lend = (st: CSSStyleDeclaration) => {
        for (const p of ['--rx-bg', '--rx-surface'])
          if (dark) st.setProperty(p, bg);
          else st.removeProperty(p);
      };
      if (!dark || document.body.style.getPropertyValue('--rx-bg') !== bg) lend(document.body.style);
      const want = ground();
      if (!s.enabled || dark === (want === 'ink')) offSince = 0;
      else if (!offSince) {
        offSince = performance.now();
        themeDirty = true;
        window.setTimeout(applyGround, 1000);
      } else if (performance.now() - offSince < 900) themeDirty = true;
      else {
        const ae = document.activeElement as HTMLElement | null;
        const typing = !!ae && (ae.isContentEditable || /^(INPUT|TEXTAREA)$/.test(ae.tagName));
        try {
          if (sessionStorage.getItem('rx:ground') !== want) {
            if (typing) themeDirty = true;
            else {
              sessionStorage.setItem('rx:ground', want);
              nightCookie();
              location.reload();
              return;
            }
          }
        } catch {}
      }
      if (bg === classicBg) return;
      classicBg = bg;
      html.setAttribute('data-theme', dark ? 'dark' : 'light');
      lend(html.style);
    }

    new MutationObserver(() => {
      const want = groundWanted();
      const now = html.getAttribute('data-theme');
      if (want && now !== want) {
        xTheme = now;
        applyGround();
      }
      adopt();
    }).observe(html, { attributes: true, attributeFilter: ['data-theme'] });

    function detectApp() {
      if (app) return;
      if (document.getElementById('react-root') || document.querySelector('[data-testid="primaryColumn"]')) app = 'classic';
      else if (html.hasAttribute('data-app-env') || document.querySelector('[data-engagement-action], [data-navigation-stop]')) app = 'next';
      if (!app) return;
      html.dataset.rxApp = app;
      if (route) syncSheets();
      else checkRoute();
      applyGround();
    }

    const ctx = () => ({ app, route, settings: s });
    const captureNext = (mode: 'copy' | 'send' | 'report') =>
      new Promise<string>((resolve) => {
        const SEL = '#layers :is([data-testid="HoverCard"], [role="menu"], [data-rx-popover], [role="dialog"])';
        const before = new Set(document.querySelectorAll(SEL));
        const t0 = performance.now();
        const tick = () => {
          const fresh = [...document.querySelectorAll(SEL)].find((el) => !before.has(el) && el.getBoundingClientRect().width > 0);
          if (fresh) {
            window.setTimeout(() => void capture(ctx(), mode).then(resolve, (e) => resolve(`${mode} failed: ${e}`)), 600);
            return;
          }
          if (performance.now() - t0 > 60000) return resolve('no popup opened within a minute');
          window.setTimeout(tick, 150);
        };
        tick();
      });
    const startUi = () => {
      if (ui || !document.body) return;
      ui = mountUi({
        settings: () => s,
        save,
        go,
        write,
        search,
        people: findPeople,
        counts: () => counts,
        capture: (mode) => capture(ctx(), mode),
        captureNext,
        report: async (kind) => {
          const done = kind === 'popup' ? await captureNext('report') : await capture(ctx(), 'report');
          if (!/^(copied|saved)/.test(done)) return done;
          GM_openInTab(issueUrl(ctx(), kind), { active: true, insert: true });
          const paste = navigator.platform.includes('Mac') ? '⌘v' : 'ctrl v';
          return done.startsWith('copied')
            ? `report copied, and a github issue is open in a new tab: write a line, add a screenshot, and paste (${paste}) into "page outline"`
            : `${done}. a github issue is open in a new tab: attach the file there`;
        },
        check: async () => {
          const text = checkStyles(ctx());
          const bad = (text.match(/✗/g) ?? []).length;
          const res = await send(`check-${route || 'page'}`, text);
          return res.ok ? `style check sent (${bad} part${bad === 1 ? '' : 's'} off)` : `send failed (${res.error})`;
        },
        measure: async () => {
          const on = await measure(6);
          sheet.disabled = true;
          ui?.toast('now 6s of stock x, keep scrolling');
          await new Promise((r) => setTimeout(r, 800));
          const off = await measure(6);
          syncSheets();
          const res = await send(`lag-${route || 'page'}`, `── WITH x-minimal ──\n${on}\n\n── WITHOUT x-minimal ──\n${off}`);
          return res.ok ? 'lag report sent' : `send failed (${res.error}). is the receiver running?`;
        },
      });
      ui.hide(bare);
      ui.update(s);
      ui.route(location.pathname, route);
    };

    const ABOUT = /^\/\w{1,15}\/about\/?$/;
    function routeOf(p: string): string {
      if (p === '/home' || p === '/') return 'home';
      if (/^\/[^/]+\/status\/\d+\/media_tags\b/.test(p)) return 'modal';
      if (/^\/[^/]+\/status\/\d+\/(photo|video|analytics|quotes|retweets|likes)\b/.test(p)) return 'media';
      if (/^\/[^/]+\/status\/\d+/.test(p)) return 'status';
      if (/^\/[A-Za-z0-9_]{1,15}\/(photo|header_photo)\/?$/.test(p)) return 'modal';
      if (p.startsWith('/notifications')) return 'notifications';
      if (p.startsWith('/explore') || p.startsWith('/search') || p.startsWith('/i/trends')) return 'explore';
      if (p.startsWith('/messages/compose')) return 'modal';
      if (p.startsWith('/i/chat') || p.startsWith('/messages')) return 'chat';
      if (/^\/i\/(bookmarks|history|saved)(\/|$)/.test(p)) return 'bookmarks';
      if (/^\/(compose\/|intent\/|i\/display|i\/keyboard_shortcuts|i\/premium_sign_up|i\/flow\/|i\/lists\/create|i\/lists\/add_member|i\/communitynotes\/noterequest|i\/bookmarks\/(add|folders?|new)|i\/verified-get-verified|i\/verified-choose|i\/safety\/report|i\/report|i\/foundmedia|settings\/profile)/.test(p)) return 'modal';
      if (p.startsWith('/i/grok')) return 'grok';
      if (p.startsWith('/settings')) return 'settings';
      if (/^\/(i|compose|jf)\b/.test(p) || ABOUT.test(p)) return 'other';
      if (/^\/[A-Za-z0-9_]{1,15}(\/[a-z_]+)?\/?$/.test(p)) return 'profile';
      return 'other';
    }

    const reading = () => route === 'status' || html.hasAttribute('data-rx-layer');
    let underHref = '';
    let composeBody: Element | null = null;
    function composeMarks() {
      const onPath = /^\/(compose\/|intent\/(post|tweet)\b)/.test(location.pathname);
      if (onPath) composeBody = document.querySelector('#layers [aria-modal="true"] [data-testid="toolBar"]') ?? composeBody;
      const drawn = onPath || !!composeBody?.isConnected;
      if (!drawn) composeBody = null;
      html.toggleAttribute('data-rx-compose', drawn);
      const sheet = /^\/(compose|intent)\/(post|tweet)(\/unsent\b|\/?$)/.test(location.pathname) || (!onPath && drawn && html.hasAttribute('data-rx-csheet'));
      html.toggleAttribute('data-rx-csheet', sheet);
    }
    function checkRoute() {
      if (location.href === href) return;
      const next = routeOf(location.pathname);
      const nowBare = signedOut() || /^\/i\/(broadcasts|spaces)\/(?!start\b)/.test(location.pathname);
      if (nowBare !== bare) {
        bare = nowBare;
        ui?.hide(bare);
        syncOn();
      }
      html.toggleAttribute('data-rx-results', location.pathname.startsWith('/search'));
      composeMarks();
      const anPath = location.pathname.startsWith('/i/account_analytics');
      if (anPath !== html.hasAttribute('data-rx-an')) {
        html.toggleAttribute('data-rx-an', anPath);
        syncSheets();
      }
      html.toggleAttribute('data-rx-wide', anPath || location.pathname.startsWith('/i/calls'));
      html.toggleAttribute('data-rx-about', ABOUT.test(location.pathname));
      html.toggleAttribute('data-rx-comm', /^\/i\/communities\/\d/.test(location.pathname));
      if (next === 'media' || next === 'modal') {
        underHref ||= href;
        href = location.href;
        if (!route) {
          route = next === 'media' ? 'status' : 'home';
          html.dataset.rxRoute = route;
          syncSheets();
        }
        if (next === 'media') {
          html.setAttribute('data-rx-layer', '');
          topViewer();
          ui?.route(location.pathname, 'media');
        }
        return;
      }
      html.removeAttribute('data-rx-layer');
      if (underHref && location.href === underHref) {
        underHref = '';
        href = location.href;
        ui?.route(location.pathname, route);
        return;
      }
      underHref = '';
      href = location.href;
      landed = performance.now();
      route = next;
      html.dataset.rxRoute = route;
      syncSheets();
      unmark(document, 'data-rx-seen');
      fresh.add(document);
      markedId = null;
      document.querySelector('[data-rx-header]')?.removeAttribute('data-rx-header');
      html.dataset.rxScroll = 'up';
      ui?.route(location.pathname, route);
    }

    function nativeLink(path: string): HTMLAnchorElement | null {
      const col = document.querySelector('[data-rx-navcol]');
      const sel = `a[href="${CSS.escape(path)}"]`;
      return col?.querySelector<HTMLAnchorElement>(sel) ?? document.querySelector<HTMLAnchorElement>(sel);
    }

    function go(path: string) {
      const a = nativeLink(path);
      if (a) return a.click();
      history.pushState(history.state, '', path);
      dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    }

    function write() {
      const a = nativeLink('/compose/post') ?? document.querySelector<HTMLElement>('[data-testid="SideNav_NewTweet_Button"]');
      if (a) a.click();
      else go('/compose/post');
    }

    function search(q: string) {
      go(`/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`);
    }

    let counts = { notifications: '', chat: '', me: '' };
    let mutedChats = GM_getValue<number>('rx:muted') ?? 0;
    function readNav() {
      const col = document.querySelector('[data-rx-navcol]');
      if (!col) return;
      const badge = (a: Element | null) => a?.textContent?.match(/\d+\+?/)?.[0] ?? '';
      const me = [...col.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')]
        .find((a) => a.dataset.testid === 'AppTabBar_Profile_Link' || /^profile$/i.test((a.getAttribute('aria-label') ?? a.textContent ?? '').trim()))
        ?.getAttribute('href')
        ?.slice(1);
      const chat = badge(col.querySelector('a[href^="/i/chat"], a[href^="/messages"]'));
      const next = {
        notifications: badge(col.querySelector('a[href="/notifications"]')),
        chat: mutedChats && !chat.endsWith('+') ? `${Number(chat) + mutedChats}` : chat,
        me: me && /^[A-Za-z0-9_]{1,15}$/.test(me) ? me : counts.me,
      };
      if (JSON.stringify(next) !== JSON.stringify(counts)) {
        counts = next;
        ui?.update(s);
      }
    }

    function markShell() {
      if (app === 'classic' && !document.querySelector('[data-rx-colwrap]')) document.querySelector('[data-testid="primaryColumn"]')?.parentElement?.setAttribute('data-rx-colwrap', '');
      if (document.querySelector('[data-rx-navcol]')) return;
      if (app === 'classic') return document.querySelector('header[role="banner"]')?.setAttribute('data-rx-navcol', '');
      const main = document.querySelector('main');
      const wrap = main?.parentElement;
      if (!wrap) return;
      wrap.setAttribute('data-rx-wrap', '');
      const col = wrap.previousElementSibling;
      if (col && !col.contains(main)) col.setAttribute('data-rx-navcol', '');
    }

    function shadowSheet(root: ShadowRoot, name: 'chat' | 'calls', rules: string) {
      if (root.querySelector(`#x-minimal-${name}`)) return false;
      const el = document.createElement('style');
      el.id = `x-minimal-${name}`;
      const top = `[data-x${name}-root]:not(#rx)`;
      el.textContent = `${top}, ${top} [data-theme] {${MAP}}\n${rules}`;
      if (!s.enabled) el.media = 'not all';
      root.append(el);
      return true;
    }
    function chatSheets() {
      if (route === 'chat' || location.pathname.startsWith('/i/calls') || document.querySelector('#layers [data-testid="xchatEmbedShare"]')) chatSheet();
    }
    function chatSheet() {
      let waiting = false;
      for (const h of document.querySelectorAll<HTMLElement>(SHADOWED)) {
        if (!h.shadowRoot) waiting = true;
        else if (h.dataset.testid === 'xcallsRemoteHost') shadowSheet(h.shadowRoot, 'calls', callsCss);
        else chatSheetFor(h, h.shadowRoot);
      }
      if (waiting && chatTries < 20) {
        chatTries++;
        window.setTimeout(chatSheet, 100);
      } else if (!waiting) chatTries = 0;
    }
    function chatSheetFor(hostEl: HTMLElement, root: ShadowRoot) {
      if (hostEl.dataset.rxBadges !== s.badges) hostEl.dataset.rxBadges = s.badges;
      if (shadowSheet(root, 'chat', chatCss)) {
        let seenOpen = 0;
        const SEEN = '[data-testid="message-status-seen"], [data-testid="message-status-line"]';
        for (const type of ['pointerover', 'pointerenter', 'pointermove', 'mouseover', 'mouseenter', 'mousemove'] as const)
          root.addEventListener(
            type,
            (e) => {
              if (!s.enabled || performance.now() < seenOpen) return;
              if ((e.target as Element | null)?.closest?.(SEEN)) e.stopPropagation();
            },
            true,
          );
        root.addEventListener(
          'click',
          (e) => {
            const t = (e.target as Element | null)?.closest?.<HTMLElement>(SEEN);
            if (!t || !s.enabled) return;
            seenOpen = performance.now() + 400;
            const at = { bubbles: true, composed: true, clientX: (e as MouseEvent).clientX, clientY: (e as MouseEvent).clientY, pointerType: 'mouse' };
            const inner = (e.target as Element);
            inner.dispatchEvent(new PointerEvent('pointerover', at));
            inner.dispatchEvent(new PointerEvent('pointerenter', { ...at, bubbles: false }));
            inner.dispatchEvent(new MouseEvent('mouseover', at));
            inner.dispatchEvent(new PointerEvent('pointermove', at));
            inner.dispatchEvent(new MouseEvent('mousemove', at));
          },
          true,
        );
        let queued = false;
        const mark = () => {
          queued = false;
          const muted = root.querySelectorAll('#x-chat-conversation-list a[aria-label$=", unread, muted"]').length;
          if (muted !== mutedChats && root.querySelector('#x-chat-conversation-list a')) {
            GM_setValue('rx:muted', (mutedChats = muted));
            readNav();
          }
          for (const item of root.querySelectorAll<HTMLElement>('[data-dm-item-key]:not([data-rx-sys])')) {
            if (item.querySelector('[data-dm-message-row]') || item.dataset.dmItemKey?.startsWith('dateBoundary') || item.dataset.dmItemKey === 'ConversationHeader') continue;
            const text = words(item);
            if (!text) continue;
            const prev = item.previousElementSibling as HTMLElement | null;
            item.dataset.rxSys = prev?.dataset.rxSys !== undefined && words(prev) === text ? 'dup' : '';
          }
          for (const row of root.querySelectorAll<HTMLElement>('[data-dm-message-row][data-rx-for]')) {
            if (row.dataset.rxFor === row.dataset.dmMessageRow) continue;
            row.removeAttribute('data-rx-who');
            row.removeAttribute('data-rx-run');
          }
          for (const row of root.querySelectorAll<HTMLElement>('[data-dm-message-row]:not([data-rx-who])')) {
            row.dataset.rxFor = row.dataset.dmMessageRow ?? '';
            const [who, when] = row.querySelectorAll(':scope > span[hidden]');
            row.dataset.rxWho = words(who);
            row.dataset.rxWhen = words(when);
            const mine = row.classList.contains('justify-end');
            const src = mine
              ? document.querySelector<HTMLImageElement>('[data-testid="SideNav_AccountSwitcher_Button"] img')?.src
              : root.querySelectorAll('[data-testid="dm-conversation-header"] img').length === 1
                ? root.querySelector<HTMLImageElement>('[data-testid="dm-conversation-header"] img')?.src
                : undefined;
            if (src && /^https:\/\/pbs\.twimg\.com\//.test(src)) row.style.setProperty('--rx-av', `url("${src}")`);
          }
          for (const row of root.querySelectorAll<HTMLElement>('[data-dm-message-row]:not([data-rx-run]), [data-dm-message-row][data-rx-run-open]')) {
            const item = row.closest<HTMLElement>('[data-dm-item-key]');
            const key = item?.dataset.dmItemKey ?? '';
            let run = key ? chatRuns.get(key) : undefined;
            if (!run) {
              const idx = Number(item?.dataset.index ?? NaN);
              const prev = Number.isFinite(idx)
                ? idx > 0 ? item!.parentElement!.querySelector<HTMLElement>(`:scope > [data-index="${idx - 1}"]`) : null
                : (item?.previousElementSibling as HTMLElement | null);
              const prow = prev?.querySelector<HTMLElement>('[data-dm-message-row]');
              if (prow) run = prow.classList.contains('justify-end') === row.classList.contains('justify-end') && (!prow.dataset.rxWho || !row.dataset.rxWho || prow.dataset.rxWho === row.dataset.rxWho) ? 'cont' : 'first';
              else if (prev || idx === 0) run = 'first';
              if (run && key) {
                chatRuns.set(key, run);
                if (chatRuns.size > 4000) chatRuns.delete(chatRuns.keys().next().value!);
              }
            }
            row.toggleAttribute('data-rx-run-open', !run);
            if (row.dataset.rxRun !== (run ?? 'first')) row.dataset.rxRun = run ?? 'first';
          }
        };
        new MutationObserver(() => {
          if (queued) return;
          queued = true;
          requestAnimationFrame(mark);
        }).observe(root, { childList: true, subtree: true });
        mark();
      }
    }

    const dirty = new Set<Element>();
    const CELL = '[data-testid="cellInnerDiv"]';
    const ROW = `li, ${CELL}`;
    const TEXT = '[dir="auto"].whitespace-pre-wrap, [data-testid="tweetText"]';
    const NOISE =
      /^(who to follow|you might like|relevant people|creators for you|topics to follow|trending( now)?|what[’']s happening|subscribe to premium|get verified|discover more|more posts|related posts|spaces)$/i;
    const META = /^(show translation|translate post|show original|translated from .+|replying to|made with ai|show more|show this thread|show replies|show more replies|show probable spam|relevant|recent|most liked|view quotes|view activity|view post activity)$/i;
    const SHOWROW = /^show (replies|more replies|probable spam|additional replies.*|\d+ more repl(y|ies))$/i;

    const over = (): ParentNode => (app === 'classic' && document.getElementById('layers')) || document;
    const find = (roots: Iterable<ParentNode>, sel: string) => [...roots].flatMap((r) => [...(r instanceof Element && r.matches(sel) ? [r as HTMLElement] : []), ...r.querySelectorAll<HTMLElement>(sel)]);
    const outline = (el: Element) => `${el.getElementsByTagName('*').length} ${el.textContent}`;
    function scan() {
      adopt();
      detectApp();
      checkRoute();
      markShell();
      readNav();
      if (app === 'classic') {
        classicTheme();
        markAccent();
      }
      chatSheets();
      const comp = html.hasAttribute('data-rx-layer') || !!document.querySelector('[data-testid="toolBar"]:not([data-rx-hide] *)');
      if (html.hasAttribute('data-rx-compose')) composeMarks();
      if (comp) composerGone = 0;
      else if (composerOn && !composerGone) composerGone = performance.now();
      if (comp !== composerOn && (comp || performance.now() - composerGone > 2000)) {
        composerOn = comp;
        syncSheets();
      }
      const all = fresh.has(document);
      const roots = all ? [document] : [...fresh];
      const layers = over();
      const posts = [...document.querySelectorAll<HTMLElement>('main article, [aria-modal="true"] article')].filter((art) => {
        const now = outline(art);
        if (art.hasAttribute('data-rx-seen') && said.get(art) === now) return false;
        said.set(art, now);
        return true;
      });
      timed('scan.markPosts', () => markPosts(posts));
      for (const art of posts) if (!art.hasAttribute('data-rx-meta-done')) dirty.add(art);
      if (html.hasAttribute('data-rx-layer')) markViewer();
      if (route === 'explore') hideTrendAds(roots);

      timed('scan.metaLines', () => metaLines(true));
      timed('scan.watchTranslations', () => watchTranslations(posts));
      if (app !== 'classic') pills();
      else if (route === 'home') newPostsRow();
      timed('scan.markHeader', markHeader);
      if (app === 'classic') {
        timed('scan.classicMarks', () => {
          if (all) frameMarks();
          if (route === 'profile') profileHead();
          if (route === 'home') hideHomeComposer();
          classicMarks([...roots, ...document.querySelectorAll('[data-rx-emptycell]')]);
          rowMarks(roots, posts);
        });
        timed('scan.tombstones', tombstones);
        timed('scan.ledger', () => ledger(posts));
      }
      timed('scan.code', () => codeText(posts));
      moreMarks(posts);
      if (reading()) replyingRows(roots);
      markNotifications(roots);
      fillNames((route === 'profile' ? document : layers).querySelectorAll('[data-testid="UserName"], [data-rx-hc-name]'));
      for (const x of find(roots, 'main :is([aria-label="Close" i], [aria-label="Dismiss" i]):is(button, [role="button"]):not([data-rx-co])')) {
        x.setAttribute('data-rx-co', '');
        if (x.closest('article, form, [role="dialog"]')) continue;
        for (let i = 0, box = x.parentElement; i < 5 && box; i++, box = box.parentElement) {
          if (box.querySelector('article, img, video, input, textarea, [role="tab"], [data-testid="tweetText"]') || (box.textContent ?? '').length > 140) break;
          const m = getComputedStyle(box).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [];
          if (m.length < 3 || m[3] === 0) continue;
          if (m[2]! > m[0]! + 40 && m[2]! > m[1]! + 20) {
            const p = box.parentElement;
            const whole = p && !p.querySelector('article, [role="tab"], img') && (p.textContent ?? '') === (box.textContent ?? '') ? p : box;
            whole.setAttribute('data-rx-hide', 'callout');
          }
          break;
        }
      }
      for (const t of find(roots, '[data-testid="userFollowIndicator"]:not([data-rx-follows])')) t.setAttribute('data-rx-follows', '');
      const modal = layers.querySelector('[aria-modal="true"]');
      ui?.modal(modal && (layers.querySelector('[data-testid="swipe-to-dismiss"]') ? 'viewer' : 'sheet'));
      timed('scan.hoverCards', () => {
        hoverCards();
        hoverCardParts();
      });
      nudge();
      for (const menu of layers.querySelectorAll<HTMLElement>('[role="menu"]')) {
        for (const it of menu.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([data-rx-danger])')) {
          if (/^(delete|block @|report )/i.test(words(it))) {
            it.setAttribute('data-rx-danger', '');
            it.parentElement?.setAttribute('data-rx-danger-list', '');
          }
        }
        for (const el of leaves(menu, 'span, div'))
          if (!el.closest('[role^="menuitem"]')) climb(el, (p) => p === menu || p.querySelector(':scope > [role^="menuitem"]')).setAttribute('data-rx-menu-head', '');
      }
      for (const t of layers.querySelectorAll<HTMLElement>('[role="tooltip"]:not([data-rx-tip])')) {
        t.setAttribute('data-rx-tip', '');
        const tip = (t.textContent ?? '').trim().toLowerCase();
        const said = ((hoverEl?.closest('button, a, [role="button"], [role="link"], [role="tab"]') as HTMLElement | null)?.innerText ?? '').trim().toLowerCase().replace(/\s+[\d.,]+[kmb]?$/, '');
        if (/^(reply|repost|undo repost|like|unlike|bookmark|remove bookmark|share|share post|views?|more)$/.test(tip) || (tip && tip === said)) t.setAttribute('data-rx-hide', 'tip');
      }
      for (const el of layers.querySelectorAll<HTMLElement>('#layers span:not([data-rx-seen])')) {
        el.setAttribute('data-rx-seen', '');
        if (el.querySelector('span span') || !/^(about this account|verified account|.{0,24} account)$/i.test(words(el)) || el.closest('[role="menu"], [data-rx-hc-inner], [data-rx-pop-title], [aria-modal="true"], [role="tooltip"]')) continue;
        el.setAttribute('data-rx-pop-title', '');
        let box: HTMLElement | null = el;
        while (box && box.id !== 'layers' && parseFloat(getComputedStyle(box).borderTopLeftRadius) < 10) box = box.parentElement;
        if (box && box.id !== 'layers') box.setAttribute('data-rx-popover', '');
      }

      modules(roots);

      if (route === 'home' && app !== 'classic') home();
      if (route === 'profile') profileMeta();
      if (all || route === 'profile') highlightsTab();
      fresh.clear();
    }

    const spots = new WeakMap<Element, number>();
    function nudge() {
      let moved = false;
      for (const f of over().querySelectorAll<HTMLElement>('#layers :is([data-testid="HoverCard"], [role="menu"], [data-rx-popover])')) {
        const left = f.getBoundingClientRect().left - (parseFloat(f.style.translate) || 0);
        if (spots.get(f) === left) continue;
        spots.set(f, left);
        moved = true;
        const dx = Math.ceil((ui?.railRight() ?? 0) + 16 - left);
        f.style.translate = dx > 0 ? `${dx}px 0` : '';
      }
      if (moved) beforePaint(nudge);
    }

    function boxMedia(q: Element) {
      for (const m of q.querySelectorAll('[data-testid="tweetPhoto"], [data-testid="videoPlayer"], [data-testid="card.wrapper"]')) {
        if (m.closest('[data-rx-qbox]')) continue;
        const box = climb(m, (p) => p === q || p.querySelector(':scope > * [data-testid="User-Name"], :scope > * [data-testid="tweetText"]'));
        box.setAttribute('data-rx-qbox', '');
        if (!box.nextElementSibling) q.setAttribute('data-rx-qmedia', '');
      }
    }

    function markPosts(arts: Iterable<HTMLElement>): HTMLElement[] {
      const fresh: HTMLElement[] = [];
      const [, opHandle, focalId] = location.pathname.toLowerCase().match(/^\/([^/]+)\/status\/(\d+)/) ?? [];

      for (const art of arts) {
        if (!art.isConnected || art.parentElement?.closest('article')) continue;
        const pid =
          art.querySelector('time')?.closest('a')?.getAttribute('href') ??
          art.querySelector('[data-testid="User-Name"] a')?.getAttribute('href') ??
          '';
        const un = art.querySelector('[data-testid="User-Name"]');
        const quotes = [...art.querySelectorAll('div[role="link"][tabindex="0"]')].filter((q) => !q.contains(un) && q.querySelector('[data-testid="User-Name"]'));
        if (art.hasAttribute('data-rx-seen') && art.dataset.rxPid === pid && quotes.every((q) => q.hasAttribute('data-rx-quote'))) {
          quotes.forEach(boxMedia);
          continue;
        }
        if (art.hasAttribute('data-rx-pid')) {
          for (const a of ['data-rx-op', 'data-rx-pinned', 'data-rx-focal', 'data-rx-meta-done', 'data-rx-translated', 'data-rx-hastr']) art.removeAttribute(a);
          for (const box of art.querySelectorAll('[data-rx-trbox], [data-rx-codecopy]')) box.remove();
          unmark(art, 'data-rx-coded', 'data-rx-qav', 'data-rx-quote', 'data-rx-affbadge', 'data-rx-ctxicon');
          for (const l of art.querySelectorAll<HTMLElement>('[data-rx-stocklist]')) {
            l.style.marginInlineStart = '';
            l.removeAttribute('data-rx-stocklist');
          }
        }
        art.dataset.rxPid = pid;
        art.closest('[data-rx-focalcell]')?.removeAttribute('data-rx-focalcell');
        const row = art.closest(ROW);
        if (row?.getAttribute('data-rx-hide') === 'ad') row.removeAttribute('data-rx-hide');
        art.setAttribute('data-rx-seen', '');
        fresh.push(art);
        for (const q of quotes) {
          q.setAttribute('data-rx-quote', '');
          const qt = q.querySelector<HTMLElement>('[data-testid="tweetText"]');
          if (qt && !qt.hasAttribute('data-rx-longq') && (qt.textContent?.length ?? 0) >= 200) markLong(qt);
          const av = q.querySelector('[data-testid^="UserAvatar-Container"]');
          if (av) climb(av, (p) => p === q || words(p)).setAttribute('data-rx-qav', '');
          q.removeAttribute('data-rx-qmedia');
          unmark(q, 'data-rx-qbox');
          boxMedia(q);
        }
        for (const img of art.querySelectorAll('[data-testid="User-Name"] img[src*="profile_images"]')) (img.closest('div[role="link"]') ?? img.parentElement)?.setAttribute('data-rx-affbadge', '');
        if (un) {
          const un2 = un.parentElement?.parentElement;
          un.children[1]?.setAttribute('data-rx-unh', '');
          un.parentElement?.setAttribute('data-rx-un1', '');
          un2?.setAttribute('data-rx-un2', '');
          un2?.parentElement?.setAttribute('data-rx-un3', '');
          un2?.nextElementSibling?.setAttribute('data-rx-caret', '');
          un.querySelector('a > time')?.parentElement?.parentElement?.setAttribute('data-rx-time', '');
        }
        const mg = art.querySelector('.x-middot-group');
        if (mg) {
          mg.parentElement?.setAttribute('data-rx-un3', '');
          mg.nextElementSibling?.setAttribute('data-rx-caret', '');
          mg.querySelector(':scope > span:last-child')?.setAttribute('data-rx-time', '');
        }
        const ctx = art.querySelector('[data-testid="socialContext"], article > .text-subtext2');
        if (ctx?.matches('[data-testid="socialContext"]')) {
          ctx.toggleAttribute('data-rx-rp', /\breposted$/i.test(words(ctx)));
          for (let i = 0, up = ctx.parentElement; up && up !== art && i < 6; i++, up = up.parentElement) {
            const first = up.firstElementChild;
            if (first && !first.contains(ctx) && first.tagName === 'DIV' && first.querySelector('svg')) {
              first.setAttribute('data-rx-ctxicon', '');
              break;
            }
          }
        }
        if (/^pinned$/i.test(words(ctx))) art.setAttribute('data-rx-pinned', '');

        if (row && isAd(art)) {
          row.setAttribute('data-rx-hide', 'ad');
          continue;
        }
        if (!focalId || !(route === 'status' || art.closest('#layers'))) continue;

        if (isFocal(art, focalId)) {
          art.setAttribute('data-rx-focal', '');
          art.closest('[data-navigation-stop]')?.setAttribute('data-rx-focal-row', '');
          const box = art.querySelector('[role="group"]')?.parentElement?.parentElement;
          const actbox = box && !box.querySelector('[data-testid="twitterArticleRichTextView"], [data-testid="tweetText"]') ? box : undefined;
          actbox?.setAttribute('data-rx-actbox', '');
          const sortrow = actbox?.lastElementChild;
          if (sortrow && !sortrow.querySelector('[role="group"]')) sortrow.setAttribute('data-rx-sortrow', '');
          focals.add(art);
          beforePaint(focalLines);
          const time = art.querySelector('a > time');
          if (time) climb(time, (p) => p.querySelector('[data-testid="tweetText"]')).setAttribute('data-rx-fmeta', '');
          art.closest('[data-testid="cellInnerDiv"]')?.setAttribute('data-rx-focalcell', '');
          if (s.views === 'off') hideViews(art);
          fullDate(art);
          continue;
        }

        const author = authorOf(art);
        if (author && author === opHandle) art.setAttribute('data-rx-op', '');
      }

      return fresh;
    }

    // X cuts long quotes with no mark in the DOM; only its own data on the element says so.
    function markLong(el: HTMLElement) {
      const key = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
      type Fiber = { return?: Fiber; memoizedProps?: { tweet?: { note_tweet?: { is_expandable?: boolean } } } };
      let f = key && (el as unknown as Record<string, Fiber | undefined>)[key];
      for (let i = 0; i < 45 && f; i++, f = f.return) {
        const t = f.memoizedProps?.tweet;
        if (!t || typeof t !== 'object') continue;
        if (t.note_tweet?.is_expandable) el.setAttribute('data-rx-longq', '');
        return;
      }
    }

    function isFocal(art: HTMLElement, id: string) {
      if (app === 'classic') return !!art.querySelector(`a:is([href$="/status/${id}"], [href$="/status/${id}/history"]) time`);
      const row = art.closest('[data-navigation-stop]');
      return !!row && !row.matches('[role="link"]') && !!art.querySelector(`a[href$="/status/${id}"]`);
    }

    function fullDate(art: HTMLElement) {
      const time = art.querySelector<HTMLElement>('a[href*="/status/"] time[datetime]');
      let when: Date | null = time ? new Date(time.getAttribute('datetime')!) : null;
      let el: HTMLElement | null = time;
      if (!when) {
        el = [...art.querySelectorAll<HTMLElement>('a[href*="/status/"]')].find((a) => /\d{4}$/.test(words(a))) ?? null;
        const parsed = el ? new Date((el.textContent ?? '').replace('·', '')) : null;
        when = parsed && !isNaN(+parsed) ? parsed : null;
      }
      if (!el || !when || isNaN(+when)) return;
      const t = when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const d = when.toLocaleDateString([], { month: 'short', day: 'numeric', year: when.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
      el.setAttribute('data-rx-date', t + GAP + d);
    }

    function collapseCell(cell: HTMLElement, why: string) {
      const h = cell.getBoundingClientRect().height;
      cell.setAttribute('data-rx-hide', why);
      const next = cell.nextElementSibling as HTMLElement | null;
      if (!h || !next) return;
      const lifted: HTMLElement[] = [];
      for (let c: Element | null = next; c; c = c.nextElementSibling) {
        const el = c as HTMLElement;
        const cur = parseFloat(el.style.translate.split(' ')[1] ?? '0') || 0;
        el.style.translate = `0 ${cur - h}px`;
        lifted.push(el);
      }
      const was = next.style.transform;
      const drop = () => {
        mo.disconnect();
        clearTimeout(timer);
        for (const el of lifted) el.style.translate = '';
      };
      const mo = new MutationObserver(() => next.style.transform !== was && drop());
      mo.observe(next, { attributes: true, attributeFilter: ['style'] });
      const timer = window.setTimeout(drop, 900);
    }
    function hideTrendAds(roots: Iterable<ParentNode>) {
      for (const t of find(roots, '[data-testid="trend"]:not([data-rx-adseen])')) {
        t.setAttribute('data-rx-adseen', '');
        if (leaves(t, 'span').some((sp) => /^Promoted( by .+)?$/.test(words(sp)))) (t.closest('[data-testid="cellInnerDiv"]') ?? t).setAttribute('data-rx-hide', 'ad');
      }
      for (const g of find(roots, `main ${CELL} [role="group"]:not([data-rx-adseen]):not(article *)`)) {
        g.setAttribute('data-rx-adseen', '');
        if (/^Is this post relevant to your search\?/.test(words(g))) g.closest<HTMLElement>('[data-testid="cellInnerDiv"]')?.setAttribute('data-rx-hide', 'survey');
      }
      for (const hero of document.querySelectorAll<HTMLElement>('main [data-testid="eventHero"]:not([data-rx-adseen])')) {
        if (!words(hero)) continue;
        hero.setAttribute('data-rx-adseen', '');
        if (/Promoted by /.test(hero.textContent ?? '')) (hero.closest<HTMLElement>('[data-testid="cellInnerDiv"]') ?? hero).setAttribute('data-rx-hide', 'ad');
      }
      for (const cell of find(roots, `main ${CELL}`)) {
        const why = cell.getAttribute('data-rx-hide');
        if (why === 'promo?' && words(cell)) cell.removeAttribute('data-rx-hide');
        else if (why === null && !cell.querySelector('[data-testid]') && cell.querySelector(':scope > div > div > div > [role="button"][tabindex]') && !words(cell)) collapseCell(cell, 'promo?');
      }
      for (const cell of document.querySelectorAll<HTMLElement>('main [data-testid="cellInnerDiv"][data-rx-hide^="promo"]')) {
        const next = cell.nextElementSibling as HTMLElement | null;
        if (next?.matches('[data-testid="cellInnerDiv"]:not([data-rx-hide])') && !words(next) && !next.querySelector('img, svg, [role="button"]')) collapseCell(next, 'promo-rule');
      }
      for (const img of document.querySelectorAll<HTMLElement>('main [role="button"] img[src*="/topics/topic/"]:not([data-rx-adseen])')) {
        img.setAttribute('data-rx-adseen', '');
        const cell = img.closest<HTMLElement>('[data-testid="cellInnerDiv"]') ?? img.closest<HTMLElement>('[role="button"]');
        cell?.setAttribute('data-rx-hide', 'promo');
        const next = cell?.nextElementSibling as HTMLElement | null;
        if (next?.matches('[data-testid="cellInnerDiv"]') && !words(next) && !next.querySelector('img, svg')) next.setAttribute('data-rx-hide', 'promo');
      }
    }
    const BLANK = /^[\p{M}\p{Z}\p{C}\u115F\u1160\u3164\uFFA0\u2800]*$/u;
    function fillNames(names: Iterable<Element>) {
      for (const un of names) {
        const leaf = [...un.querySelectorAll('span')].find((sp) => !sp.childElementCount);
        if (!leaf) continue;
        const text = leaf.textContent ?? '';
        if (text.startsWith('@') || !BLANK.test(text)) {
          leaf.removeAttribute('data-rx-noname');
          continue;
        }
        const handle = /@([A-Za-z0-9_]{1,15})/.exec(un.textContent ?? '')?.[1];
        if (handle && leaf.getAttribute('data-rx-noname') !== handle) leaf.setAttribute('data-rx-noname', handle);
      }
    }
    function jfMarks() {
      const root = document.querySelector('[data-testid="primaryColumn"] .jetfuel-style-root');
      if (!root) return;
      const rgb = (v: string) => (v.match(/[\d.]+/g) ?? []).map(Number);
      const gray = (v: string) => {
        const [r = 0, g = 0, b = 0] = rgb(v);
        const mean = (r + g + b) / 3;
        return Math.max(r, g, b) - Math.min(r, g, b) < 45 && mean > 70 && mean < 170;
      };
      const blueish = (v: string) => {
        const [r, , b, a] = rgb(v);
        return r !== undefined && (a === undefined || a > 0.3) && b! > 180 && b! - r > 60;
      };
      const chip = (bg: string) => bg !== 'rgba(0, 0, 0, 0)' && (blueish(bg) || rgb(bg).slice(0, 3).every((n) => n > 235)) ? 'chip on' : 'chip';
      for (const p of root.querySelectorAll<HTMLElement>('p:not([data-rx-jf])')) {
        if (p.closest('article')) {
          p.setAttribute('data-rx-jf', '');
          continue;
        }
        const cs = getComputedStyle(p);
        const size = parseFloat(cs.fontSize);
        const weight = parseFloat(cs.fontWeight);
        let kind = 'text';
        if (size >= 20) kind = 'display';
        else if (weight >= 700 && size >= 16.5 && !p.closest('button, a')) kind = 'title';
        else if (weight >= 700 && size >= 14.5 && !p.closest('button, a')) kind = 'head';
        else if (blueish(cs.color)) kind = 'link';
        else if (gray(cs.color)) kind = 'sub';
        p.setAttribute('data-rx-jf', kind);
        for (let box = p.parentElement, i = 0; box && box !== root && i < 4; box = box.parentElement, i++) {
          if (box.hasAttribute('data-rx-jf')) break;
          const b = getComputedStyle(box);
          if (parseFloat(b.borderTopLeftRadius) < 20) continue;
          const h = box.getBoundingClientRect().height;
          if (h >= 44 && b.backgroundColor !== 'rgba(0, 0, 0, 0)') box.setAttribute('data-rx-jf', 'cta');
          else if (h <= 26 && !(parseFloat(b.borderTopWidth) > 0)) box.setAttribute('data-rx-jf', 'tag');
          else if (h <= 44) box.setAttribute('data-rx-jf', chip(b.backgroundColor));
          break;
        }
      }
      for (const box of root.querySelectorAll<HTMLElement>('[data-rx-jf^="chip"]')) {
        const want = chip(getComputedStyle(box).backgroundColor);
        if (box.getAttribute('data-rx-jf') !== want) box.setAttribute('data-rx-jf', want);
      }
      for (const bar of root.querySelectorAll<HTMLElement>('button > div:not([data-rx-jf]), button div:empty:not([data-rx-jf])')) {
        if (bar.childElementCount || bar.textContent) continue;
        const r = bar.getBoundingClientRect();
        if (r.height > 0 && r.height <= 5 && r.width > 20 && getComputedStyle(bar).backgroundColor !== 'rgba(0, 0, 0, 0)') {
          bar.setAttribute('data-rx-jf', 'bar');
          bar.closest('button')?.setAttribute('data-rx-jf', 'tab on');
        }
      }
      for (const on of root.querySelectorAll<HTMLElement>('button[data-rx-jf="tab on"]'))
        for (const sib of on.parentElement?.children ?? []) if (sib !== on && sib.tagName === 'BUTTON' && !sib.hasAttribute('data-rx-jf')) sib.setAttribute('data-rx-jf', 'tab');
      for (const on of root.querySelectorAll<HTMLElement>('button[data-rx-jf="tab on"]')) if (!on.querySelector('[data-rx-jf="bar"]')) on.setAttribute('data-rx-jf', 'tab');
      for (const box of root.querySelectorAll<HTMLElement>('div:not([data-rx-jf]):has(> p[data-rx-jf])')) {
        const b = getComputedStyle(box);
        if (parseFloat(b.borderTopWidth) > 0 && parseFloat(b.borderTopLeftRadius) >= 12 && box.getBoundingClientRect().height > 60) box.setAttribute('data-rx-jf', 'card');
      }
    }

    function markNotifications(roots: Iterable<ParentNode>) {
      if (route !== 'notifications') return;
      for (const cell of find(roots, `main ${CELL}:not([data-rx-tipseen])`)) {
        if (!words(cell)) continue;
        cell.setAttribute('data-rx-tipseen', '');
        if (cell.querySelector('article')) continue;
        if (cell.querySelector('[data-testid="inlinePrompt"]') || /^Control which conversations/i.test(words(cell.querySelector('h1, h2, [role="heading"]')))) cell.setAttribute('data-rx-hide', 'tip');
      }
      for (const n of find(roots, 'article[data-testid="notification"]:not([data-rx-kind])')) {
        const t = n.textContent ?? '';
        if (!t.trim()) continue;
        n.querySelector('ul[role="list"]')?.parentElement?.setAttribute('data-rx-faces', '');
        const nrow = n.firstElementChild;
        if (nrow && nrow.childElementCount === 3) nrow.lastElementChild!.setAttribute('data-rx-nthumb', '');
        n.dataset.rxKind = /\bliked\b/.test(t) ? 'like' : /\bfollowed you\b/.test(t) ? 'follow' : /\breposted\b/.test(t) ? 'repost' : 'other';
      }
    }
    function hideSuggested() {
      const col = document.querySelector('[data-testid="primaryColumn"]');
      const tabs = col?.querySelector('nav [role="tablist"]');
      if (!col || !tabs) return;
      for (const cell of col.querySelectorAll<HTMLElement>('[data-testid="UserCell"]')) {
        if (!(cell.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING) || cell.closest('[data-rx-hide]')) continue;
        climb(cell, (p) => p.querySelector('[data-testid="UserName"], [role="tablist"]')).setAttribute('data-rx-hide', 'suggested');
      }
    }
    function hideUpsell(top: Element) {
      const headWrap = top.parentElement?.parentElement;
      if (!headWrap || headWrap.querySelector('[data-rx-hide="upsell"]')) return;
      let box: HTMLElement | null = leaves(headWrap, 'span').find((sp) => /^You aren.t verified yet$/i.test(words(sp))) ?? null;
      while (box && box !== headWrap && getComputedStyle(box).backgroundColor === 'rgba(0, 0, 0, 0)') box = box.parentElement;
      if (box && box !== headWrap) box.setAttribute('data-rx-hide', 'upsell');
    }
    function isAd(art: HTMLElement) {
      if (art.querySelector('[data-ad-disclosure], [data-testid="placementTracking"] [data-testid="top-impression-pixel"]')) return true;
      if (!/Ad|Promoted|Boosted/.test(art.textContent ?? '')) return false;
      for (const el of leaves(art, 'span, a, div')) {
        const t = words(el);
        if ((t === 'Ad' || t === 'Promoted') && !el.closest(TEXT)) return true;
        if (t === 'Boosted' && !el.closest(TEXT)) {
          if (s.boosted === 'hide') return true;
          el.parentElement?.parentElement?.parentElement?.setAttribute('data-rx-boosted', '');
        }
      }
      return false;
    }

    function authorOf(art: HTMLElement) {
      const a = art.querySelector('[data-post-avatar] a[href^="/"], [data-testid="Tweet-User-Avatar"] a[href^="/"], [data-testid="User-Name"] a[href^="/"]');
      return a?.getAttribute('href')?.slice(1).split('/')[0]?.toLowerCase();
    }

    function hideViews(art: HTMLElement) {
      for (const a of art.querySelectorAll('a[href$="/analytics"]')) a.setAttribute('data-rx-hide', 'views');
      for (const el of leaves(art, 'div, span')) {
        const a = words(el) === 'Views' && el.closest('a');
        if (!a) continue;
        a.setAttribute('data-rx-hide', 'views');
        if (words(a.previousElementSibling) === '·') a.previousElementSibling!.setAttribute('data-rx-hide', 'views');
      }
    }

    const soon = new Set<() => void>();
    let soonQueued = false;
    function beforePaint(fn: () => void) {
      soon.add(fn);
      if (soonQueued) return;
      soonQueued = true;
      requestAnimationFrame(() => {
        soonQueued = false;
        const fns = [...soon];
        soon.clear();
        for (const f of fns) timed(`pre.${f.name}`, f);
      });
    }
    const strips = new Set<Element>();
    function clipStrips() {
      const jobs: { strip: HTMLElement; l: number; r: number }[] = [];
      for (const art of strips) {
        strips.delete(art);
        if (!art.isConnected) continue;
        for (const list of art.querySelectorAll('[data-testid="ScrollSnap-SwipeableList"]')) {
          const strip = list.closest<HTMLElement>('nav') ?? list.parentElement;
          const name = art.querySelector('[data-testid="User-Name"], [data-testid="tweetText"]');
          const bar = art.querySelector('[role="group"]:not([aria-roledescription])');
          if (!strip || !name) continue;
          const sr = strip.getBoundingClientRect();
          if (!sr.width) continue;
          const edge = (art.hasAttribute('data-rx-focal') && art.querySelector('[data-testid="tweetText"]')) || name;
          const l = Math.max(0, Math.round(edge.getBoundingClientRect().left - sr.left));
          const right = art.hasAttribute('data-rx-focal') || !bar ? art.getBoundingClientRect().right - 16 : bar.getBoundingClientRect().right;
          jobs.push({ strip, l, r: Math.max(0, Math.round(sr.right - right)) });
        }
      }
      for (const { strip, l, r } of jobs) {
        strip.style.setProperty('--rx-cl', `${l}px`);
        strip.style.setProperty('--rx-cr', `${r}px`);
        strip.toggleAttribute('data-rx-strip', true);
      }
    }
    const VIDEO = /^(youtube\.com|youtu\.be|m\.youtube\.com|vimeo\.com|twitch\.tv|loom\.com|tiktok\.com|instagram\.com|dribbble\.com|behance\.net|are\.na|open\.spotify\.com|soundcloud\.com)$/;
    const TEXTCARD = /^(github\.com|gist\.github\.com|gitlab\.com|npmjs\.com|pypi\.org|crates\.io)$/i;
    function cleanTitle(t: string, domain: string): string {
      const base = domain.split('.').slice(-2, -1)[0]?.toLowerCase() ?? '';
      if (!base) return t;
      const squash = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
      const lead = t.match(/^(.{1,24}?)\s+[|–—·-]\s+(.+)$/);
      if (lead?.[1] && lead[2] && squash(lead[1]).includes(base)) return lead[2];
      const end = t.match(/^(.+)\s+[|–—·-]\s+(.{1,24})$/);
      if (end?.[1] && end[2] && squash(end[2]).includes(base)) return end[1];
      return t;
    }

    const hideReplying = (el: Element) => climb(el, (p) => p.querySelector('.DraftEditor-root, [data-testid^="tweetTextarea_"]')).setAttribute('data-rx-hide', 'replying');
    function trLine(line: Element) {
      const WORDS = ':scope > [data-testid="tweetText"], :scope > div > [data-testid="tweetText"]';
      let row = line;
      for (let i = 0; i < 4 && row.parentElement && !row.parentElement.querySelector(WORDS); i++) row = row.parentElement;
      if (!row.parentElement?.querySelector(WORDS)) return;
      row.setAttribute('data-rx-trline', '');
      row.closest('article')?.querySelector('[role="group"] > [data-rx-tr]')?.remove();
    }
    function metaLines(all: boolean) {
      const todo = new Set<Element>(dirty);
      dirty.clear();
      if (all) {
        for (const el of over().querySelectorAll(':is([aria-modal="true"] [role="dialog"], [role="dialog"]:not([role="group"] *)):not([data-rx-meta-done])')) todo.add(el);
        for (const box of document.querySelectorAll('[data-testid^="tweetTextarea_"]:not([data-testid$="_label"]), .public-DraftEditor-content')) {
          let el: Element | null = box;
          while (el && !el.querySelector('[data-testid^="tweetButton"], [data-testid="toolBar"]')) el = el.parentElement;
          if (!el || el.contains(document.body)) continue;
          el.setAttribute('data-rx-composer', '');
          let area: Element = el;
          for (let i = 0; i < 3 && area.parentElement && !/replying to/i.test(area.textContent ?? ''); i++) area = area.parentElement;
          const now = outline(area);
          if (area.hasAttribute('data-rx-meta-done') && said.get(area) === now) continue;
          said.set(area, now);
          todo.add(area);
        }
      }
      for (const art of todo) {
        if (!art.isConnected) continue;
        art.setAttribute('data-rx-meta-done', '');
        for (const a of art.querySelectorAll<HTMLElement>('[data-testid="card.layoutLarge.media"] a[aria-label]:not([data-rx-domain])')) {
          const l = a.getAttribute('aria-label')!.trim();
          const sp = l.indexOf(' ');
          const first = sp > 0 ? l.slice(0, sp) : l;
          const isDomain = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(first);
          const domain = isDomain ? first.replace(/^www\./i, '') : '';
          a.dataset.rxDomain = domain;
          a.dataset.rxTitle = cleanTitle(isDomain ? l.slice(sp + 1) : l, domain);
          if (TEXTCARD.test(domain)) {
            a.setAttribute('data-rx-textcard', '');
            const m = a.dataset.rxTitle.match(/^(\S{1,80}):\s+(.+)$/);
            if (m) a.dataset.rxTitle = m[1]!;
            a.firstElementChild?.setAttribute('data-rx-carddesc', m ? m[2]!.replace(/^(:[a-z0-9_+-]+:\s*)+/i, '') : '');
          }
        }
        for (const a of art.querySelectorAll<HTMLElement>('a[href*="/article/"]:not([data-rx-xart])')) {
          const texts = leaves(a, 'span, div');
          if (!texts.length) continue;
          a.setAttribute('data-rx-xart', '');
          const badge = texts.find((e) => /^article$/i.test(words(e)));
          const b = badge && climb(badge, (p) => p === a || p.querySelector('svg ~ *, * ~ svg'));
          (b?.parentElement === a ? b : b?.parentElement)?.setAttribute('data-rx-xart-badge', '');
          const rest = texts.filter((e) => e !== badge);
          rest[0]?.setAttribute('data-rx-xart-title', '');
          rest[1]?.setAttribute('data-rx-xart-text', '');
        }
        for (const a of art.querySelectorAll<HTMLElement>('a[href^="/search"]:not([data-rx-stock])')) {
          if (!a.querySelector('.recharts-responsive-container') && !(/(%24|\$)[A-Za-z]/.test(a.getAttribute('href') ?? '') && a.closest('[data-testid="ScrollSnap-List"]'))) continue;
          a.setAttribute('data-rx-stock', '');
          const texts = leaves(a, 'span');
          texts[0]?.closest('[class*="css-146c3p1"]')?.setAttribute('data-rx-stock-name', '');
          const tick = texts[1]?.closest('[class*="css-146c3p1"]')?.parentElement;
          tick?.setAttribute('data-rx-stock-row', '');
          tick?.children[1]?.setAttribute('data-rx-stock-px', '');
          queueMicrotask(() => queueMicrotask(() => {
            const list = a.closest<HTMLElement>('[data-testid="ScrollSnap-List"]');
            const edge = art.querySelector('[data-testid="tweetText"], [data-testid="User-Name"]');
            if (!list || !edge || !a.isConnected) return;
            const dx = Math.round(a.getBoundingClientRect().left - edge.getBoundingClientRect().left);
            if (Math.abs(dx) > 1) {
              list.style.marginInlineStart = `${(parseFloat(list.style.marginInlineStart) || 0) - dx}px`;
              list.setAttribute('data-rx-stocklist', '');
            }
          }));
        }
        for (const d of art.querySelectorAll<HTMLElement>('[data-testid="card.layoutSmall.detail"]')) {
          const src = words(d.firstElementChild).toLowerCase().replace(/^www\./, '');
          d.firstElementChild?.setAttribute('data-rx-cardsrc', '');
          d.children[1]?.setAttribute('data-rx-cardtitle', '');
          d.children[2]?.setAttribute('data-rx-cardtext', '');
          const w = d.closest('[data-testid="card.wrapper"]');
          const media = w?.querySelector('[data-testid="card.layoutSmall.media"]');
          const video = VIDEO.test(src) && !!media?.querySelector('img');
          w?.toggleAttribute('data-rx-videocard', video);
          media?.parentElement?.toggleAttribute('data-rx-videorow', video);
        }
        if (art.querySelector('[data-testid="ScrollSnap-SwipeableList"]')) {
          strips.add(art);
          beforePaint(clipStrips);
        }
        for (const m of art.querySelectorAll('[data-rx-meta]')) if (!m.closest('[data-rx-trline]') && /^(translated from |show original)/i.test(words(m))) trLine(m);
        for (const el of art.querySelectorAll<HTMLElement>('span, a, button, div')) {
          if (el.childElementCount && el.firstChild?.nodeType === 3 && /^\s*replying to\s*$/i.test(el.firstChild.textContent ?? '') && !el.closest('[data-rx-meta]')) {
            el.setAttribute('data-rx-meta', '');
            el.setAttribute('data-rx-replying', '');
            if (el.closest('[data-testid="inline_reply_offscreen"]')) hideReplying(el);
            el.parentElement?.setAttribute('data-rx-meta-row', '');
            continue;
          }
          const t = el.childElementCount ? '' : words(el);
          if (t === '·') el.setAttribute('data-rx-dot', '');
          if (!t || t.length > 48 || el.closest('[data-rx-meta]')) continue;
          const press = () => el.closest('button, [role="button"], a');
          if (/^(relevant|recent|likes|most liked)$/i.test(t)) {
            const btn = el.closest('button[aria-haspopup="menu"], [role="button"][aria-haspopup="menu"]');
            if (btn) {
              btn.setAttribute('data-rx-sort', '');
              continue;
            }
          }
          if (/^rate this translation:?$/i.test(t)) {
            climb(el, (p) => p === art || p.querySelector('[data-testid="tweetText"]')).setAttribute('data-rx-hide', 'rate');
            continue;
          }
          if (/^(boost|promote)$/i.test(t) && press()) {
            press()!.setAttribute('data-rx-hide', 'boost');
            continue;
          }
          if (/^edit image$/i.test(t)) {
            (press() ?? el).setAttribute('data-rx-hide', 'edit-image');
            continue;
          }
          if (!META.test(t) || el.closest(TEXT)) continue;
          const line = /^show (more|this thread|replies|more replies|probable spam)$/i.test(t) ? (press() ?? el) : ((press() ?? el).parentElement ?? el);
          line.setAttribute('data-rx-meta', '');
          if (/^replying to$/i.test(t) && line.closest('[data-testid="inline_reply_offscreen"]')) hideReplying(line);
          if (/^show more$/i.test(t)) line.setAttribute('data-rx-more', '');
          line.parentElement?.setAttribute('data-rx-meta-row', '');
          line.previousElementSibling?.setAttribute('data-rx-meta-prev', '');
          if (/^(translated from .+|show original)$/i.test(t)) trLine(line);
          for (const svg of line.querySelectorAll('svg')) climb(svg, (p) => p === line || words(p)).setAttribute('data-rx-hide', 'icon');
        }
      }
    }

    function profileHead() {
      for (const b of document.querySelectorAll('[data-testid="primaryColumn"] :is(button, a)[aria-label]:not([data-testid]):not([data-rx-hide]):not([data-rx-lbl]):not(article *)')) {
        b.setAttribute('data-rx-lbl', '');
        if (/grok|money|tip|subscribe|profile summary/i.test(b.getAttribute('aria-label')!)) b.setAttribute('data-rx-hide', 'profile-extra');
      }
      hideSuggested();
      const name = document.querySelector('[data-testid="primaryColumn"] [data-testid="UserName"]');
      const top = name?.parentElement;
      if (!name || !top) return;
      const bannerBox = top.previousElementSibling;
      if (bannerBox && !bannerBox.querySelector('[data-testid="UserName"]')) bannerBox.toggleAttribute('data-rx-banner-box', true);
      if (!top.hasAttribute('data-rx-profile-head')) {
        top.setAttribute('data-rx-profile-head', '');
        top.firstElementChild?.setAttribute('data-rx-profile-top', '');
      }
      for (let c = name.nextElementSibling, i = 1; c; c = c.nextElementSibling, i++) {
        const v = i > 2 ? 'n' : `${i}`;
        if (c.getAttribute('data-rx-phrow') !== v) c.setAttribute('data-rx-phrow', v);
      }
      hideUpsell(top);
      for (const b of top.querySelectorAll('button[dir="ltr"]:not([data-rx-fcount]):not([data-testid])'))
        if (/^[\d.,]+[KMB]?\s+(Following|Followers?)$/i.test(words(b))) b.setAttribute('data-rx-fcount', '');
      const who = location.pathname.split('/')[1]?.toLowerCase() ?? '';
      if (top.dataset.rxNameFor === who) return;
      top.dataset.rxNameFor = who;
      top.removeAttribute('data-rx-namewrap');
      beforePaint(() => {
        const n = top.querySelector<HTMLElement>('[data-testid="UserName"] > div > div > div > div:first-child [dir]');
        if (n && n.getBoundingClientRect().height > (parseFloat(getComputedStyle(n).lineHeight) || 30) * 1.5) top.setAttribute('data-rx-namewrap', '');
      });
    }

    function frameMarks() {
      const pill = document.querySelector('[data-testid="pillLabel"]')?.closest('button');
      pill?.toggleAttribute('data-rx-pillbtn', true);
      pill?.parentElement?.toggleAttribute('data-rx-pillwrap', true);
      if (route === 'profile') document.querySelector('[data-testid="primaryColumn"] > div > div:first-child h2[role="heading"]')?.parentElement?.toggleAttribute('data-rx-ptitle', true);
    }

    function hideHomeComposer() {
      if (document.querySelector('[data-rx-hide="composer"]')) return;
      const bar = document.querySelector('[aria-label="Home timeline"] [data-testid="toolBar"]');
      const el = bar && climb(bar, (p) => p.getAttribute('aria-label') === 'Home timeline');
      if (el && !el.querySelector('[data-testid="cellInnerDiv"], [role="tablist"][data-testid="ScrollSnap-List"]:not([data-testid="toolBar"] *)')) el.setAttribute('data-rx-hide', 'composer');
    }

    function classicMarks(roots: Iterable<ParentNode>) {
      const peopleList = /\/(followers|following|verified_followers|followers_you_follow|members|subscribers)\b/.test(location.pathname);
      for (const cell of find(roots, `[data-testid="primaryColumn"] ${CELL}:not([data-rx-cell])`)) {
        const post = cell.querySelector('article');
        const suggestion = !post && cell.querySelector('[data-testid="UserCell"], a[href^="/i/connect_people"], [data-testid="trend"]');
        const empty = !post && !suggestion && !words(cell) && !cell.querySelector('img, video');
        cell.toggleAttribute('data-rx-emptycell', empty);
        if (empty) continue;
        cell.setAttribute('data-rx-cell', '');
        if (suggestion && (route === 'home' || route === 'status' || (route === 'profile' && !peopleList))) cell.setAttribute('data-rx-hide', 'module');
      }
    }

    function rowMarks(roots: Iterable<ParentNode>, arts: Iterable<HTMLElement>) {
      for (const b of find(roots, 'article [role="group"] > div:not([data-rx-hide]) [aria-label="Grok actions"]')) climb(b, (p) => p.getAttribute('role') === 'group').setAttribute('data-rx-hide', 'grok');
      for (const b of find(roots, '[role="group"] :is([data-testid="bookmark"], [data-testid="removeBookmark"])')) climb(b, (p) => p.getAttribute('role') === 'group').toggleAttribute('data-rx-right', true);
      for (const a of find(roots, '[role="group"] > * > a[href$="/analytics"]:not([data-rx-views])')) {
        a.setAttribute('data-rx-views', '');
        a.parentElement?.setAttribute('data-rx-hide', 'views');
      }
      for (const art of arts) {
        const pid = art.dataset.rxPid;
        if (pid && art.dataset.rxTrFor !== pid && art.closest('main') && offerTranslate(art)) art.dataset.rxTrFor = pid;
      }
    }

    function hoverCardParts() {
      for (const card of over().querySelectorAll<HTMLElement>('[data-testid="HoverCard"][data-rx-card]')) {
        const handle = card.querySelector('[data-rx-handle]');
        const av = card.querySelector('[data-testid^="UserAvatar-Container"]');
        const top = av?.parentElement;
        const inner = top?.parentElement;
        if (!handle || !av || !top || !inner) continue;
        inner.toggleAttribute('data-rx-hc-inner', true);
        top.toggleAttribute('data-rx-hc-top', true);
        av.toggleAttribute('data-rx-hc-av', true);
        for (const c of top.children) {
          if (c === av) continue;
          const btn = !!c.querySelector('button, [role="button"]');
          c.toggleAttribute('data-rx-hc-btn', btn);
          c.toggleAttribute('data-rx-hc-sr', !btn);
        }
        for (const c of inner.children) {
          if (c === top) continue;
          const want = c.contains(handle)
            ? 'data-rx-hc-name'
            : c.querySelector('a[href$="/following"], a[href$="/followers"], a[href$="/verified_followers"]')
              ? 'data-rx-hc-counts'
              : c.querySelector('a[href$="/followers_you_follow"]')
                ? 'data-rx-hc-known'
                : !c.querySelector('[data-rx-hide]') && c.textContent?.trim()
                  ? 'data-rx-hc-bio'
                  : '';
          for (const a of ['data-rx-hc-name', 'data-rx-hc-counts', 'data-rx-hc-known', 'data-rx-hc-bio']) c.toggleAttribute(a, a === want);
        }
      }
    }

    function hoverCards() {
      for (const card of over().querySelectorAll<HTMLElement>('[data-testid="HoverCard"]:not([data-rx-card])')) {
        const texts = leaves(card, 'span, div');
        const at = texts.findIndex((e) => /^@\w{1,15}$/.test(words(e)));
        if (at < 0) continue;
        card.setAttribute('data-rx-card', '');
        texts[at]!.setAttribute('data-rx-handle', '');
        texts[at - 1]?.setAttribute('data-rx-name', '');
        for (const b of card.querySelectorAll('button, [role="button"], a')) {
          const t = words(b);
          if (/^(profile summary|explain this profile)$/i.test(t)) b.setAttribute('data-rx-hide', 'grok');
          else if (!t && b.querySelector('svg') && !b.querySelector('img')) b.setAttribute('data-rx-hide', 'money');
        }
        for (const el of texts) {
          if (/^Not followed by anyone you/.test(words(el))) (el.closest('a') ?? el).setAttribute('data-rx-hide', 'not-followed');
          else if (/^Followed by /.test(words(el))) el.setAttribute('data-rx-meta', '');
        }
      }
    }

    function pills() {
      for (const b of document.querySelectorAll('main :is(button, [role="button"]):not([data-rx-pill])'))
        if (/^show [\d,.]+[km]? (new )?posts?$/i.test(words(b))) b.setAttribute('data-rx-pill', '');
      for (const row of document.querySelectorAll(`main :is(${ROW}):not([data-rx-showrow])`)) {
        if (row.querySelector('article') || !words(row)) continue;
        row.setAttribute('data-rx-showrow', '');
        const el = leaves(row, 'span, div').find((e) => SHOWROW.test(words(e)));
        (el?.closest('button, [role="button"], a') ?? el)?.setAttribute('data-rx-meta', '');
      }
    }

    function newPostsRow() {
      for (const b of document.querySelectorAll<HTMLElement>('main [data-testid="cellInnerDiv"] button[role="button"]:not([data-testid])')) {
        if (b.closest('article')) continue;
        const n = words(b).match(/^show ([\d,.]+[km]?) (?:new )?posts?$/i)?.[1];
        if (!n) b.removeAttribute('data-rx-newposts');
        else if (b.getAttribute('data-rx-newposts') !== n) b.setAttribute('data-rx-newposts', n);
      }
    }

    function highlightsTab() {
      const list = document.querySelector<HTMLElement>('[data-testid="primaryColumn"] nav [role="tablist"]');
      const mine = list?.querySelector<HTMLAnchorElement>('a[data-rx-hltab]');
      const who = location.pathname.split('/')[1] ?? '';
      if (!list || route !== 'profile' || !who || list.querySelector('a[href$="/followers"]')) {
        mine?.remove();
        return;
      }
      const path = `/${who}/highlights`;
      const on = location.pathname.toLowerCase() === path.toLowerCase();
      if (mine && mine.getAttribute('href') === path) {
        mine.toggleAttribute('data-rx-on', on);
        return;
      }
      mine?.remove();
      const a = document.createElement('a');
      a.href = path;
      a.textContent = 'highlights';
      a.setAttribute('data-rx-hltab', '');
      a.toggleAttribute('data-rx-on', on);
      a.addEventListener('click', (e) => {
        e.preventDefault();
        go(path);
      });
      list.append(a);
    }

    function profileMeta(records?: MutationRecord[]) {
      const head =
        app === 'classic'
          ? document.querySelector('[data-testid="UserProfileHeader_Items"]')?.parentElement?.parentElement
          : document.querySelector('main [class*="[--profile-avatar-size:"]');
      if (!head || (records && !records.some((r) => head.contains(r.target) || r.target.contains(head)))) return;
      for (const a of head.querySelectorAll('a[href*="/creator-subscriptions"]:not([data-rx-subs])')) {
        a.setAttribute('data-rx-subs', '');
        a.parentElement?.setAttribute('data-rx-hide', 'subscriptions');
      }
      head.querySelector('a[href$="/following"]')?.parentElement?.parentElement?.toggleAttribute('data-rx-countsrow', true);
      for (const el of leaves(head, 'span')) if (/^affiliates?$/i.test(words(el))) (el.closest('a, button, [role="button"], [role="link"]') ?? el.parentElement?.parentElement)?.setAttribute('data-rx-affil', '');
      for (const el of leaves(head, 'span, div')) if (/^follows you$/i.test(words(el))) (el.closest('[data-testid="userFollowIndicator"]') ?? el.parentElement ?? el).setAttribute('data-rx-follows', '');
      const re = /^(Not followed by anyone you|Followed by )/;
      for (const el of head.querySelectorAll<HTMLElement>('div, span, a')) {
        if (el.hasAttribute('data-rx-meta')) continue;
        const t = words(el);
        if (!re.test(t) || [...el.children].some((c) => re.test(words(c)))) continue;
        if (t.startsWith('Not')) {
          climb(el, (p) => p === head).setAttribute('data-rx-hide', 'not-followed');
          continue;
        }
        el.setAttribute('data-rx-meta', '');
        el.parentElement?.setAttribute('data-rx-meta-row', '');
        el.previousElementSibling?.setAttribute('data-rx-meta-prev', '');
      }
    }

    let markedId: string | null = null;
    const seenStart = readSeen();
    let seenMax = seenStart;
    let seenTimer = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (!followingActive()) return;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const id = postId(e.target as HTMLElement);
          if (id && !isRepost(e.target as HTMLElement) && (!seenMax || BigInt(id) > BigInt(seenMax.id))) {
            seenMax = { id, at: Date.now() };
            clearTimeout(seenTimer);
            seenTimer = window.setTimeout(() => GM_setValue('rx:seen', seenMax), 1500);
          }
        }
      },
      { threshold: 0.6 },
    );

    const homeTab = (which: 'for you' | 'following') =>
      document.querySelector<HTMLElement>(`[data-pinned-timeline="${which.replace(' ', '-')}"]`) ?? [...document.querySelectorAll<HTMLElement>('main [role="tab"]')].find((t) => words(t).toLowerCase() === which);
    const followingActive = () => homeTab('following')?.getAttribute('aria-selected') === 'true';

    function postId(el: HTMLElement) {
      const href =
        el.querySelector<HTMLElement>('[data-href*="/status/"]')?.dataset.href ??
        (el.matches('[data-href]') ? el.dataset.href : undefined) ??
        el.querySelector('a[href*="/status/"] time')?.closest('a')?.getAttribute('href') ??
        el.dataset.rxPid ??
        undefined;
      return href?.match(/\/status\/(\d+)/)?.[1];
    }
    function isRepost(el: HTMLElement) {
      const ctx = el.querySelector('[data-testid="socialContext"], article > .text-subtext2');
      return /repost/i.test(ctx?.textContent ?? '');
    }

    function home() {
      hideComposer();
      if (!followingActive()) return;

      const rows = [...document.querySelectorAll<HTMLElement>(`main :is(${ROW}):has(article)`)];
      rows.forEach((row, i) => {
        const id = postId(row);
        if (!id) return;
        if (row.dataset.rxObserved !== id) {
          row.dataset.rxObserved = id;
          io.observe(row);
        }
        if (!markedId && s.marker && seenStart && i > 0 && !isRepost(row) && BigInt(id) <= BigInt(seenStart.id)) markedId = id;
        if (markedId === id) row.setAttribute('data-rx-mark', `you were here${GAP}${clock(seenStart!.at)}`);
        else row.removeAttribute('data-rx-mark');
      });
    }

    function hideComposer() {
      const main = document.querySelector('main');
      if (!main || main.querySelector('[data-rx-hide="composer"]')) return;
      const box = main.querySelector('[contenteditable="true"], textarea');
      if (!box || box.closest('[role="dialog"]')) return;
      const el = climb(box, (p) => p === main || [...p.children].some((c) => !c.contains(box) && c.querySelector(`section, article, [role="tablist"], ${ROW}`)));
      if (!el.querySelector('article, [role="tablist"]')) el.setAttribute('data-rx-hide', 'composer');
    }

    function readSeen(): { id: string; at: number } | null {
      const v = GM_getValue<{ id: string; at: number }>('rx:seen');
      return v && /^\d+$/.test(v.id) ? v : null;
    }
    addEventListener('pagehide', () => {
      if (seenMax) GM_setValue('rx:seen', seenMax);
    });

    const trIo = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          trIo.unobserve(e.target);
          translatePost(e.target as HTMLElement);
        }
      },
      { rootMargin: '0px 0px 600px 0px' },
    );

    function watchTranslations(arts: Iterable<HTMLElement>) {
      for (const art of arts) {
        const id = postId(art) ?? '';
        if (art.dataset.rxTrId === id) continue;
        art.dataset.rxTrId = id;
        trIo.observe(art);
      }
    }

    const HEADING = ':is(h2, h3, [role="heading"])';
    let discover = false;
    function modules(roots: Iterable<ParentNode>) {
      for (const h of find(roots, `main :is(${ROW}) ${HEADING}:not([data-rx-seen])`)) {
        h.setAttribute('data-rx-seen', '');
        const row = h.closest(ROW);
        const t = words(h);
        if (!row || row.querySelector('article') || !NOISE.test(t)) continue;
        row.setAttribute('data-rx-hide', 'module');
        if (!/discover more|more posts|related posts/i.test(t)) continue;
        row.setAttribute('data-rx-discover', '');
        discover = true;
      }
      pastDiscover();
    }
    function pastDiscover() {
      if (!discover) return;
      for (const d of document.querySelectorAll('[data-rx-discover]'))
        for (let n = d.nextElementSibling; n; n = n.nextElementSibling) if (n.getAttribute('data-rx-hide') !== 'discover') n.setAttribute('data-rx-hide', 'discover');
    }

    function ledger(arts: Iterable<HTMLElement>) {
      for (const art of arts) {
        if (art.hasAttribute('data-rx-focal')) continue;
        for (const g of art.querySelectorAll('[role="group"]')) {
          g.setAttribute('data-rx-ledger', '');
          for (const b of g.querySelectorAll('button, a')) b.toggleAttribute('data-rx-n0', !words(b.querySelector('[data-testid="app-text-transition-container"]')));
        }
      }
    }

    // Clicks X's own control only: never a match inside text anyone can write.
    function translatePost(art: HTMLElement, tries = 4) {
      if (!art.isConnected) return;
      for (const el of leaves(art, 'span, button, [role="button"]')) {
        if (!/^(show translation|translate post)$/i.test(words(el)) || el.closest(`${TEXT}, [data-testid="User-Name"], a[href]`)) continue;
        (el.closest<HTMLElement>('button, [role="button"]') ?? el).click();
        return;
      }
      if (tries > 0 && art.querySelector('[data-testid="tweetText"][lang]:not([lang^="en"])')) window.setTimeout(() => translatePost(art, tries - 1), 500);
    }

    const myLang = (html.lang || navigator.language || 'en').slice(0, 2).toLowerCase();
    function offerTranslate(art: Element): boolean {
      if (art.parentElement?.closest('article')) return true;
      const lang = art.querySelector('[data-testid="tweetText"][lang]')?.getAttribute('lang')?.toLowerCase() ?? '';
      const mine = art.querySelector('[data-rx-tr]');
      const text = art.querySelector('[data-testid="tweetText"]')?.textContent ?? '';
      const letters = text.replace(/[\s\d\p{P}\p{S}]/gu, '');
      const nonLatin = letters.replace(/[\p{Script=Latin}]/gu, '').length;
      const sure = letters.length > 0 && (nonLatin / letters.length > 0.3 || (myLang !== 'en' ? letters.length > 20 : letters.length > 60 && /[^\x00-\x7f]/.test(letters)));
      const foreign = sure && !!lang && !/^(und|zxx|q)/.test(lang) && lang.slice(0, 2) !== myLang;
      const offered = [...art.querySelectorAll('[data-rx-meta]')].some((m) => /translat|show original/i.test(m.textContent ?? ''));
      if (!foreign || offered) {
        mine?.remove();
        return !!art.querySelector('[role="group"]');
      }
      if (mine) return true;
      const right = art.querySelector('[role="group"] > [data-rx-right]');
      if (!right) return false;
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-rx-tr', '');
      b.textContent = 'translate';
      right.before(b);
      return true;
    }

    const TAB = /^\/([^/]+)(?:\/(?:with_replies|reposts|media|highlights|articles|likes|superfollows))?\/?$/;
    const left = new Map<string, number>();
    let seenY = 0;
    let seenPath = location.pathname;
    let holdUntil = 0;
    function moved() {
      if (location.pathname === seenPath) return;
      left.set(seenPath, seenY);
      seenPath = location.pathname;
    }
    addEventListener(
      'scroll',
      () => {
        moved();
        if (performance.now() > holdUntil) holdUntil = 0;
        else if (scrollY > 40) window.scrollTo({ top: 0, behavior: 'instant' });
      },
      { passive: true, capture: true },
    );
    addEventListener('popstate', () => {
      const from = TAB.exec(seenPath);
      const to = TAB.exec(location.pathname);
      moved();
      if (s.enabled && from && to && from[1] === to[1] && (left.get(location.pathname) ?? 0) < 5) holdUntil = performance.now() + 450;
    });

    let lastY = 0;
    let idle = 0;
    addEventListener(
      'scroll',
      () => {
        const y = scrollY;
        if (location.pathname === seenPath && !holdUntil) seenY = y;
        const dir = y > lastY + 4 ? 'down' : y < lastY - 4 ? 'up' : null;
        const want = dir && (y < 140 ? 'up' : dir);
        if (want && html.dataset.rxScroll !== want) html.dataset.rxScroll = want;
        html.toggleAttribute('data-rx-scrolled', y > 8);
        html.toggleAttribute('data-rx-past', y > 300);
        lastY = y;
        ui?.scrolling(true);
        clearTimeout(idle);
        idle = window.setTimeout(() => ui?.scrolling(false), 700);
      },
      { passive: true },
    );

    function markHeader() {
      if (document.querySelector('[data-rx-header]')) return;
      const main = document.querySelector('[data-testid="primaryColumn"], main');
      if (!main) return;
      const walk = (el: Element, depth: number): Element | null => {
        if (depth > 5) return null;
        for (const c of el.children) {
          if (getComputedStyle(c).position === 'sticky') return c;
          const found = walk(c, depth + 1);
          if (found) return found;
        }
        return null;
      };
      walk(main, 0)?.setAttribute('data-rx-header', '');
    }

    {
      let guardHref = '';
      let guardUntil = 0;
      let inputAt = 0;
      const input = () => (inputAt = performance.now());
      for (const ev of ['wheel', 'touchstart', 'keydown'] as const) addEventListener(ev, input, { passive: true, capture: true });
      addEventListener(
        'scroll',
        () => {
          if (!s.enabled || route !== 'status') return;
          const now = performance.now();
          if (location.href !== guardHref) {
            guardHref = location.href;
            guardUntil = now + 1500;
          }
          if (now > guardUntil || inputAt > guardUntil - 1500 || scrollY <= 0 || scrollY > 40) return;
          const first = document.querySelector<HTMLElement>('main article');
          const id = location.pathname.match(/\/status\/(\d+)/)?.[1];
          if (first && id && (first.hasAttribute('data-rx-focal') || first.querySelector(`a[href*="/status/${id}"] time`) || !first.querySelector('a time'))) window.scrollTo({ top: 0, behavior: 'instant' });
        },
        { passive: true },
      );
    }

    addEventListener(
      'mouseover',
      (e) => {
        hoverEl = e.target as Element;
        html.toggleAttribute('data-rx-on-actions', !!hoverEl.closest?.('article [role="group"], [aria-modal="true"] [role="group"]'));
      },
      { passive: true },
    );

    let flying = false;
    let passing = false;
    let abortFly = false;
    const stopFly = () => flying && (abortFly = true);
    addEventListener('wheel', stopFly, { passive: true });
    addEventListener('touchstart', stopFly, { passive: true });
    addEventListener('keydown', stopFly);
    const ease = (t: number) => 1 - (1 - t) ** 4;
    const frame = () => new Promise<number>((r) => requestAnimationFrame(r));
    const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
    async function glideTop() {
      flying = true;
      abortFly = false;
      html.dataset.rxScroll = 'up';
      const far = innerHeight * 1.5;
      if (scrollY > far) {
        html.setAttribute('data-rx-dip', '');
        await wait(100);
        window.scrollTo({ top: far, behavior: 'instant' });
        await frame();
        html.removeAttribute('data-rx-dip');
      }
      const from = scrollY;
      const dur = Math.min(360, 200 + from * 0.12);
      const t0 = await frame();
      for (let now = t0; !abortFly; now = await frame()) {
        const t = Math.min(1, (now - t0) / dur);
        window.scrollTo({ top: Math.round(from * (1 - ease(t))), behavior: 'instant' });
        if (t === 1) break;
      }
      flying = false;
      return !abortFly;
    }
    document.addEventListener(
      'click',
      (e) => {
        if (!s.enabled || passing) return;
        const pill = (e.target as Element).closest?.<HTMLElement>('button:has([data-testid="pillLabel"])');
        if (!pill) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (flying) return;
        void glideTop().then((ok) => {
          if (!ok) return;
          for (const c of document.querySelectorAll('main [data-testid="cellInnerDiv"]')) c.setAttribute('data-rx-old', '');
          html.setAttribute('data-rx-fresh', '');
          const target =
            (pill.isConnected ? pill : null) ??
            document.querySelector<HTMLElement>('button:has([data-testid="pillLabel"])') ??
            [...document.querySelectorAll<HTMLElement>('main [data-testid="cellInnerDiv"] [role="button"], main [data-testid="cellInnerDiv"] button')].find((b) =>
              /^show [\d,.]+k? posts?$/i.test(words(b)),
            );
          passing = true;
          target?.click();
          passing = false;
          window.setTimeout(() => {
            html.removeAttribute('data-rx-fresh');
            unmark(document, 'data-rx-old');
          }, 400);
        });
      },
      true,
    );

    document.addEventListener(
      'click',
      (e) => {
        if (!s.enabled) return;
        const t = e.target as Element;
        const text = t.closest?.('[data-testid="tweetText"], [dir="auto"].whitespace-pre-wrap');
        if (!text || text.closest('[role="link"]') || t.closest('a')) return;
        const more = text.closest('article')?.querySelector<HTMLElement>('[data-testid="tweet-text-show-more-link"], [data-rx-more]');
        if (!more) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        (more.closest<HTMLElement>('button, [role="button"], a') ?? more).click();
      },
      true,
    );

    document.addEventListener(
      'click',
      (e) => {
        if (!s.enabled) return;
        const more = (e.target as Element).closest?.('[data-rx-more], [data-testid="tweet-text-show-more-link"]');
        const art = more?.closest('article');
        const text = art?.querySelector<HTMLElement>('[data-testid="tweetText"], [dir="auto"].whitespace-pre-wrap');
        if (!art || !text) return;
        art.style.setProperty('--rx-h0', `${Math.round(text.getBoundingClientRect().height)}px`);
        art.removeAttribute('data-rx-unveil');
        requestAnimationFrame(() => art.setAttribute('data-rx-unveil', ''));
        window.setTimeout(() => art.removeAttribute('data-rx-unveil'), 400);
      },
      true,
    );

    document.addEventListener(
      'click',
      (e) => {
        if (!s.enabled || route !== 'profile') return;
        const tab = (e.target as Element).closest?.('[data-testid="primaryColumn"] [role="tab"][aria-haspopup="menu"]');
        if (tab && tab.getAttribute('aria-selected') === 'true' && !/\/media\/?$/.test(tab.getAttribute('href') ?? '')) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );

    document.addEventListener(
      'mouseover',
      (e) => {
        if (!s.enabled) return;
        const a = (e.target as Element).closest?.('a[title]');
        if (a && a.closest('#react-root, #layers')) a.removeAttribute('title');
      },
      { capture: true, passive: true },
    );

    function moreMarks(arts: Iterable<HTMLElement>) {
      for (const art of arts)
        if (art.dataset.testid === 'notification') art.querySelector('ul[role="list"]')?.parentElement?.toggleAttribute('data-rx-faces', true);
        else art.toggleAttribute('data-rx-hasmore', !!art.querySelector('[data-testid="tweet-text-show-more-link"], [data-rx-more]'));
    }

    const focals = new Set<Element>();
    function focalLines() {
      const lines: Element[] = [];
      for (const art of focals) {
        if (!art.isConnected) continue;
        const cell = art.closest(CELL) ?? art;
        for (const el of cell.querySelectorAll('div:not([data-rx-noline]), nav:not([data-rx-noline]), section:not([data-rx-noline])')) {
          const cs = getComputedStyle(el);
          const line = ((parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') || (parseFloat(cs.borderBottomWidth) > 0 && cs.borderBottomStyle !== 'none')) && !parseFloat(cs.borderLeftWidth);
          if (line && el !== cell.firstElementChild && !el.closest('[data-rx-quote], [data-testid="card.wrapper"], [data-testid="tweetPhoto"]')) lines.push(el);
        }
      }
      focals.clear();
      for (const el of lines) el.setAttribute('data-rx-noline', '');
    }

    function replyingRows(roots: Iterable<ParentNode>) {
      for (const b of find(roots, '[data-testid="inline_reply_offscreen"] :is(button, [role="button"]):not([data-rx-rt])')) {
        b.setAttribute('data-rx-rt', '');
        if (/^replying to\b/i.test(words(b))) hideReplying(b);
      }
    }

    const CODE = /```|`[^`\n]+`/;
    const codeLinks = new WeakMap<Element, HTMLElement>();
    function codeText(arts: Iterable<HTMLElement>) {
      for (const art of arts) {
        if (!art.isConnected) continue;
        for (const t of art.querySelectorAll<HTMLElement>('[data-testid="tweetText"]:not([data-rx-codecopy])')) {
          const text = t.textContent ?? '';
          const sig = `${text.length}:${text.slice(0, 40)}`;
          if (t.dataset.rxCoded === sig) continue;
          const next = t.nextElementSibling;
          if (next?.hasAttribute('data-rx-codecopy')) next.remove();
          if (!CODE.test(text)) {
            t.removeAttribute('data-rx-coded');
            continue;
          }
          t.after(codeCopy(t));
          t.dataset.rxCoded = sig;
        }
      }
    }
    function codeCopy(t: HTMLElement): HTMLElement {
      type Tok = string | Element;
      const toks: Tok[] = [];
      const walk = (n: Node) => {
        for (const c of n.childNodes) {
          if (c.nodeType === 3) toks.push(c.textContent ?? '');
          else if (c.nodeType === 1) {
            const el = c as Element;
            if (el.tagName === 'A' || el.tagName === 'IMG') {
              const k = el.cloneNode(true) as Element;
              if (el.tagName === 'A') codeLinks.set(k, el as HTMLElement);
              toks.push(k);
            } else walk(el);
          }
        }
      };
      walk(t);
      const lines: Tok[][] = [[]];
      for (const tok of toks) {
        if (typeof tok !== 'string') {
          lines[lines.length - 1]!.push(tok);
          continue;
        }
        tok.split('\n').forEach((part, i) => {
          if (i > 0) lines.push([]);
          if (part) lines[lines.length - 1]!.push(part);
        });
      }
      const out = t.cloneNode(false) as HTMLElement;
      out.removeAttribute('id');
      out.removeAttribute('data-rx-coded');
      out.setAttribute('data-rx-codecopy', '');
      const inline = (str: string, into: Node) => {
        let last = 0;
        for (const m of str.matchAll(/`([^`\n]+)`/g)) {
          if (m.index! > last) into.appendChild(document.createTextNode(str.slice(last, m.index)));
          const c = document.createElement('code');
          c.textContent = m[1]!;
          into.appendChild(c);
          last = m.index! + m[0].length;
        }
        if (last < str.length) into.appendChild(document.createTextNode(str.slice(last)));
      };
      let pre: HTMLElement | null = null;
      let afterBlock = false;
      const trimTail = () => {
        let n = out.lastChild;
        while (n && n.nodeType === 3 && !n.textContent!.trim()) {
          out.removeChild(n);
          n = out.lastChild;
        }
        if (n?.nodeType === 3) n.textContent = n.textContent!.replace(/\s+$/, '');
      };
      lines.forEach((line) => {
        const plain = line.every((x) => typeof x === 'string');
        const lt = line.map((x) => (typeof x === 'string' ? x : x.textContent ?? '')).join('');
        if (plain && /^\s*```[\w+-]*\s*$/.test(lt)) {
          if (pre) {
            pre = null;
            afterBlock = true;
          } else {
            trimTail();
            pre = document.createElement('pre');
            pre.setAttribute('data-rx-pre', '');
            out.appendChild(pre);
          }
          return;
        }
        if (pre) {
          if (pre.childNodes.length) pre.appendChild(document.createTextNode('\n'));
          for (const x of line) pre.appendChild(typeof x === 'string' ? document.createTextNode(x) : x);
          return;
        }
        if (afterBlock && !lt.trim()) return;
        if (out.childNodes.length && !afterBlock) out.appendChild(document.createTextNode('\n'));
        afterBlock = false;
        for (const x of line) {
          if (typeof x === 'string') inline(x, out);
          else out.appendChild(x);
        }
      });
      return out;
    }
    document.addEventListener(
      'click',
      (e) => {
        const a = (e.target as Element).closest?.('[data-rx-codecopy] a');
        const orig = a && codeLinks.get(a);
        if (!orig?.isConnected) return;
        e.preventDefault();
        e.stopPropagation();
        orig.click();
      },
      true,
    );

    // X's own public web token, the same for every visitor.
    const BEARER = 'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
    async function api(path: string, headers: Record<string, string> = {}): Promise<Record<string, unknown> | null> {
      const ct0 = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/)?.[1];
      if (!ct0) return null;
      try {
        const r = await fetch(path, {
          credentials: 'include',
          headers: { authorization: `Bearer ${BEARER}`, 'x-csrf-token': ct0, 'x-twitter-active-user': 'yes', 'x-twitter-auth-type': 'OAuth2Session', ...headers },
        });
        return r.ok ? await r.json() : null;
      } catch {
        return null;
      }
    }
    const trCache = new Map<string, { text: string; from: string }>();
    async function fetchTranslation(id: string) {
      const hit = trCache.get(id);
      if (hit) return hit;
      const j = await api(
        `/i/api/1.1/strato/column/None/tweetId=${id},destinationLanguage=None,translationSource=Some(Google),feature=None,timeout=None,onlyCached=None/translation/service/translateTweet`,
        { 'x-twitter-client-language': myLang },
      );
      const str = (...from: unknown[]) => from.find((v) => typeof v === 'string') ?? '';
      const text = str(j?.translation, j?.translatedText);
      if (!text.trim()) return null;
      const out = { text, from: str(j?.localizedSourceLanguage, j?.sourceLanguage) };
      trCache.set(id, out);
      return out;
    }
    const peopleCache = new Map<string, Person[]>();
    async function findPeople(q: string): Promise<Person[]> {
      const hit = peopleCache.get(q);
      if (hit) return hit;
      const j = await api(`/i/api/1.1/search/typeahead.json?include_ext_is_blue_verified=1&include_ext_verified_type=1&q=${encodeURIComponent(q)}&src=search_box&result_type=users`);
      if (!j) return [];
      const users: Record<string, unknown>[] = Array.isArray(j.users) ? j.users : [];
      const out: Person[] = users.slice(0, 8).flatMap((u) => {
        const handle = typeof u?.screen_name === 'string' ? u.screen_name : '';
        if (!/^\w{1,20}$/.test(handle)) return [];
        const sc = (u.social_context ?? {}) as { following?: boolean; followed_by?: boolean };
        const rc = (u.result_context ?? {}) as { display_string?: unknown };
        const said = typeof rc.display_string === 'string' ? rc.display_string.toLowerCase().slice(0, 40) : '';
        const avatar = typeof u.profile_image_url_https === 'string' && u.profile_image_url_https.startsWith('https://pbs.twimg.com/') ? u.profile_image_url_https : '';
        return [{ handle, name: typeof u.name === 'string' ? u.name : handle, avatar, verified: !!(u.ext_is_blue_verified || u.verified), note: said || (sc.following && sc.followed_by ? 'you follow each other' : sc.following ? 'following' : sc.followed_by ? 'follows you' : '') }];
      });
      if (peopleCache.size > 60) peopleCache.clear();
      peopleCache.set(q, out);
      return out;
    }
    function showTranslation(art: HTMLElement, on: boolean) {
      art.toggleAttribute('data-rx-translated', on);
      const note = art.querySelector('[data-rx-trnote] button');
      if (note) note.textContent = on ? 'show original' : 'show translation';
    }

    document.addEventListener(
      'click',
      (e) => {
        const t = e.target as Element;
        const toggle = t.closest?.('[data-rx-trnote] button');
        if (toggle) {
          e.preventDefault();
          e.stopPropagation();
          const art = toggle.closest<HTMLElement>('article');
          if (art) showTranslation(art, !art.hasAttribute('data-rx-translated'));
          return;
        }
        const b = t.closest?.<HTMLElement>('[data-rx-tr]');
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        const art = b.closest<HTMLElement>('article');
        const id = art && postId(art);
        const textEl = art?.querySelector<HTMLElement>('[data-testid="tweetText"]');
        const open = () => art?.querySelector<HTMLElement>('a:has(> time)')?.click();
        if (!art || !id || !textEl) return open();
        if (b.hasAttribute('data-rx-busy')) return;
        b.setAttribute('data-rx-busy', '');
        b.textContent = 'translating…';
        void fetchTranslation(id).then((tr) => {
          b.removeAttribute('data-rx-busy');
          b.textContent = 'translate';
          if (!tr || !art.isConnected || postId(art) !== id) return tr ? undefined : open();
          art.querySelector('[data-rx-trbox]')?.remove();
          const box = document.createElement('div');
          box.setAttribute('data-rx-trbox', '');
          const body = document.createElement('div');
          body.setAttribute('data-rx-trbody', '');
          body.textContent = tr.text;
          const note = document.createElement('div');
          note.setAttribute('data-rx-trnote', '');
          note.textContent = tr.from ? `translated from ${tr.from.toLowerCase()}` : 'translated';
          const tog = document.createElement('button');
          tog.type = 'button';
          note.append(tog);
          box.append(body, note);
          textEl.after(box);
          art.setAttribute('data-rx-hastr', '');
          showTranslation(art, true);
        });
      },
      true,
    );

    let timer = 0;
    let last = 0;
    function run() {
      clearTimeout(timer);
      timer = 0;
      last = performance.now();
      if (!document.body) return;
      startUi();
      if (active()) {
        timed('scan (all)', scan);
      } else {
        detectApp();
        checkRoute();
      }
    }
    function undot(cell: HTMLElement) {
      const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
        if (n.data.trim() === '·') n.parentElement!.setAttribute('data-rx-dot', '');
        else if (n.data.includes(' · ') && n.parentElement!.closest('[data-testid="trend"], [data-testid^="news_"]')) n.data = n.data.replaceAll(' · ', GAP);
      }
    }
    const TOMB = /^(this post is (from a suspended account|unavailable|from an account that no longer exists)|this post was deleted|you're unable to view this post)/i;
    function tombstones() {
      for (const cell of find(fresh, `main ${CELL}:not([data-rx-tomb-seen])`)) {
        cell.setAttribute('data-rx-tomb-seen', '');
        if (cell.querySelector('article')) continue;
        undot(cell);
        const t = words(cell);
        if (t.length > 220 || !TOMB.test(t)) continue;
        let box: HTMLElement | null = [...cell.querySelectorAll('span')].find((sp) => TOMB.test(words(sp))) ?? null;
        while (box && box !== cell && parseFloat(getComputedStyle(box).borderTopLeftRadius) < 8) box = box.parentElement;
        if (!box || box === cell) continue;
        box.setAttribute('data-rx-tomb', '');
        const text = document.querySelector('main article:not([data-rx-focal]) [data-testid="tweetText"]');
        const inset = text ? Math.round(text.getBoundingClientRect().left - box.getBoundingClientRect().left) : 0;
        if (inset > 0 && inset < 120) box.style.setProperty('--rx-inset', `${inset}px`);
      }
    }
    const QUIET = '[data-testid="videoPlayer"], [data-testid="videoComponent"], [role="tooltip"], [role="progressbar"]';
    function schedule() {
      timer ||= window.setTimeout(() => requestAnimationFrame(run), Math.max(0, 120 - (performance.now() - last)));
    }
    function kick() {
      unmark(document, 'data-rx-meta-done');
      beforePaint(run);
    }
    new MutationObserver((records) => timed('observer', () => onMutations(records))).observe(html, { childList: true, subtree: true });

    const ACCENT = ['29, 155, 240', '255, 212, 0', '249, 24, 128', '120, 86, 255', '255, 122, 0', '0, 186, 124'].map((c) => `[style*="background-color: rgb(${c})"]`).join(',');
    const PILL = ':is(button, [role="button"]):is([style*="background-color: rgb(239, 243, 244)"], [style*="background-color: rgb(215, 219, 220)"], [style*="background-color: rgb(15, 20, 25)"], [style*="background-color: rgb(39, 44, 48)"])';
    function markAccent() {
      for (const root of [document.getElementById('layers'), route === 'settings' ? document.querySelector('main') : null]) {
        if (!root?.firstElementChild) continue;
        for (const el of root.querySelectorAll('[data-rx-accent]')) if (!el.matches(ACCENT)) el.removeAttribute('data-rx-accent');
        for (const el of root.querySelectorAll(ACCENT)) if (!el.closest('[aria-label="Color options"]')) el.toggleAttribute('data-rx-accent', true);
        if (root.id !== 'layers') continue;
        for (const el of root.querySelectorAll('[data-rx-okbtn]')) if (!el.matches(PILL)) el.removeAttribute('data-rx-okbtn');
        for (const el of root.querySelectorAll(`[aria-modal="true"] ${PILL}`)) el.toggleAttribute('data-rx-okbtn', true);
        for (const el of root.querySelectorAll('[aria-labelledby="modal-header"] > div')) {
          el.toggleAttribute('data-rx-dpanel', true);
          el.toggleAttribute('data-rx-viewer', !!el.querySelector('[data-testid="swipe-to-dismiss"]'));
        }
      }
    }
    function topViewer() {
      let touched = false;
      const stop = () => (touched = true);
      for (const ev of ['wheel', 'touchstart', 'keydown'] as const) window.addEventListener(ev, stop, { once: true, capture: true, passive: true });
      const t0 = performance.now();
      const tick = () => {
        if (touched || !html.hasAttribute('data-rx-layer') || performance.now() - t0 > 8000) return;
        const art = document.querySelector<HTMLElement>('#layers [aria-modal="true"] article');
        let sc: HTMLElement | null = art;
        while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
        if (sc && sc.scrollTop > 0 && sc.scrollTop < 400) sc.scrollTop = 0;
        window.setTimeout(tick, 150);
      };
      window.setTimeout(tick, 150);
    }
    function markViewer() {
      for (const un of document.querySelectorAll('#layers [aria-modal="true"] article [data-testid="User-Name"]')) un.children[1]?.toggleAttribute('data-rx-unh', true);
      const btn = [...document.querySelectorAll('#layers [aria-modal="true"] button[aria-haspopup="menu"]:not([data-rx-sort]):not([data-testid])')].find((b) => /^(relevant|recent|likes|most liked)$/i.test(words(b)));
      if (!btn?.parentElement) return;
      const row = climb(btn.parentElement, (p) => p.querySelector('[role="group"], article'));
      if (row.querySelector('[role="group"], article')) return;
      btn.setAttribute('data-rx-sort', '');
      row.querySelector('a[href$="/quotes"]')?.setAttribute('data-rx-meta', '');
      row.setAttribute('data-rx-sortrow', '');
    }
    const SHEET = '[aria-modal="true"][aria-labelledby="modal-header"], [data-testid="confirmationSheetDialog"]';
    const intros = new WeakMap<Element, Animation>();
    const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
    const away = (panel: Element, left: number) =>
      panel.querySelector('[data-testid="swipe-to-dismiss"]') || matchMedia('(prefers-reduced-motion: reduce)').matches ? { opacity: 1 - left } : { opacity: 1 - left, scale: 1 - 0.04 * left, translate: `0 ${12 * left}px` };
    const LEAVE: KeyframeAnimationOptions = { duration: 120, easing: EASE, fill: 'forwards' };
    const leaving = new WeakSet<Element>();
    function leave(e: Event) {
      const layers = document.getElementById('layers');
      const panel = layers?.querySelector<HTMLElement>(SHEET);
      if (!active() || !panel || leaving.has(panel) || !/^\/(compose|intent)\/post$/.test(location.pathname)) return;
      const t = e.target as Element;
      if (e instanceof KeyboardEvent ? e.key !== 'Escape' : !layers!.contains(t) || (panel.contains(t) && !t.closest('[data-testid="app-bar-close"]'))) return;
      if (layers!.querySelectorAll('[aria-modal="true"]').length > 1 || layers!.querySelector('[role="menu"], [role="option"]')) return;
      if ([...panel.querySelectorAll('[contenteditable="true"]')].some(words) || panel.querySelector('[data-testid="attachments"], input:not([type="file"])')) return;
      leaving.add(panel);
      const out = panel.animate([away(panel, 0), away(panel, 1)], LEAVE);
      window.setTimeout(() => {
        out.cancel();
        leaving.delete(panel);
      }, 800);
    }
    for (const ev of ['click', 'keydown']) document.addEventListener(ev, leave, true);
    function sheetMotion(records: MutationRecord[]) {
      const layers = document.getElementById('layers');
      const moved = (pick: 'addedNodes' | 'removedNodes') =>
        records.flatMap((r) => (layers?.contains(r.target) ? [...r[pick]] : []).flatMap((n) => {
          const node = n as HTMLElement;
          const panel = n.nodeType !== 1 ? null : node.matches(SHEET) ? node : node.querySelector<HTMLElement>(SHEET);
          return panel ? [{ node, panel, from: r.target }] : [];
        }));
      const opened = moved('addedNodes').filter(({ panel }) => panel.isConnected && !intros.has(panel));
      for (const { panel } of opened) intros.set(panel, panel.animate([away(panel, 1), away(panel, 0)], { duration: 240, easing: EASE }));
      if (opened.length) return;
      for (const { node, panel, from } of moved('removedNodes')) {
        const intro = intros.get(panel);
        if (!intro || node.isConnected || leaving.has(panel)) continue;
        const left = 1 - (intro.effect?.getComputedTiming().progress ?? 1);
        let ghost = node;
        for (let p: Node | null = from; p && p !== layers!.parentNode; p = p.parentNode) {
          const shell = p.cloneNode() as HTMLElement;
          shell.append(ghost);
          ghost = shell;
        }
        ghost.inert = true;
        layers!.after(ghost);
        const mask = node.querySelector<HTMLElement>('[data-testid="mask"]');
        mask?.style.setProperty('animation', 'none');
        mask?.animate({ opacity: [1 - left, 0] }, LEAVE);
        panel.animate([away(panel, left), away(panel, 1)], LEAVE).onfinish = () => ghost.remove();
      }
    }
    function holdScrubber(gone: Element, bar: Element) {
      const video = bar.closest('[data-testid="videoPlayer"]')?.querySelector('video');
      if (!video || (gone as HTMLElement).inert || !bar.firstElementChild || bar.firstElementChild.matches('[data-testid="scrubber"]')) return;
      const still = gone.cloneNode(true) as HTMLElement;
      const fill = still.querySelector<HTMLElement>('.r-1pz39u2');
      still.inert = true;
      bar.prepend(still);
      const move = () => {
        if (still.nextElementSibling?.matches('[data-testid="scrubber"]')) still.remove();
        if (!still.isConnected) return;
        if (fill) fill.style.flexGrow = `${video.currentTime / video.duration || 0}`;
        requestAnimationFrame(move);
      };
      move();
    }
    function onMutations(records: MutationRecord[]) {
      if (location.href !== href && document.body) {
        detectApp();
        checkRoute();
      }
      if (!active()) {
        if (!ui || !app) schedule();
        return;
      }
      sheetMotion(records);
      const layersEl = document.getElementById('layers');
      const added = new Set<Node>();
      const touched = new Set<Element>();
      const posts = new Set<HTMLElement>();
      const rows = new Set<HTMLElement>();
      let relevant = false;
      let wide = false;
      let frame = false;
      let inLayers = false;
      let newLayer = false;
      let newComposer = false;
      let newRow = false;
      let rowCell: HTMLElement | null = null;
      for (const r of records) {
        const t = r.target as Element;
        if (added.has(t)) {
          for (const n of r.addedNodes) added.add(n);
          continue;
        }
        for (const n of r.removedNodes) if (n instanceof Element && n.matches('[data-testid="scrubber"]')) holdScrubber(n, t);
        const cell = t.closest(CELL);
        const quiet = t.nodeName === 'X-MINIMAL-UI' || t.closest(QUIET);
        for (const n of r.addedNodes) {
          added.add(n);
          if (n.nodeType === 3 && route === 'home' && /^show /i.test(n.textContent ?? '') && !n.parentElement?.closest('article')) newRow = true;
          if (n.nodeType !== 1) continue;
          const el = n as HTMLElement;
          stampTree(el);
          if (!quiet) touched.add(cell ?? el);
          if (route === 'notifications' && !cell) {
            const pb = el.getAttribute('role') === 'progressbar' ? el : el.querySelector('[role="progressbar"]');
            if (pb && !pb.hasAttribute('aria-valuenow') && !pb.closest(CELL)) pb.parentElement?.setAttribute('data-rx-loadbox', '');
          } else if (route === 'home' && el.matches(CELL) && !el.querySelector('article') && el.querySelector('button[role="button"]')) {
            newRow = true;
            rowCell = el;
          }
          newComposer ||= has(el, '[data-testid="toolBar"], [data-testid^="tweetTextarea_"], .public-DraftEditor-content');
        }
        if (quiet) continue;
        relevant = true;
        if (cell) touched.add(cell);
        if (layersEl?.contains(t)) {
          inLayers = true;
          newLayer ||= r.addedNodes.length > 0 && !t.closest('[aria-modal="true"]');
        }
        const group = t.closest('[role="group"]');
        const post = t.closest<HTMLElement>('article');
        if (post?.contains(group)) {
          rows.add(post);
          continue;
        }
        wide = true;
        frame ||= !cell && [...r.addedNodes, ...r.removedNodes].some((n) => n.nodeType === 1 && !(n as Element).matches(CELL));
        const box = post ?? (group ? null : t.closest('[role="dialog"]'));
        if (box) dirty.add(box);
        if (post) {
          posts.add(post);
          continue;
        }
        for (const n of r.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.nodeName === 'ARTICLE') posts.add(n as HTMLElement);
          else for (const a of (n as Element).getElementsByTagName('article')) posts.add(a);
        }
      }
      const both = new Set([...posts, ...rows]);
      for (const a of both) said.delete(a);
      for (const el of touched) fresh.add(el);
      if (!relevant) return;
      if (!app) return schedule();
      const classic = app === 'classic';
      if (classic) {
        if (inLayers || route === 'settings') markAccent();
        if (wide) {
          beforePaint(tombstones);
          markNotifications(touched);
          if (location.pathname.startsWith('/i/jf/')) jfMarks();
          if (route === 'explore') hideTrendAds(touched);
          markHeader();
        }
        if (frame) {
          frameMarks();
          const name = route === 'profile' && document.querySelector('[data-testid="primaryColumn"] [data-testid="UserName"]');
          if (name && !name.parentElement?.hasAttribute('data-rx-profile-head')) timed('obs.profile', scan);
        }
        if (newRow) newPostsRow();
        if (rowCell?.querySelector('[data-rx-newposts]') && !rowCell.previousElementSibling && rowCell.nextElementSibling && !added.has(rowCell.nextElementSibling) && window.scrollY < 600 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const h = rowCell.getBoundingClientRect().height;
          if (h > 0 && h < 120) {
            const timing = { duration: 220, easing: EASE };
            for (let c: Element | null = rowCell.nextElementSibling; c; c = c.nextElementSibling) c.animate({ translate: [`0 ${-h}px`, '0 0'] }, timing);
            rowCell.animate({ opacity: [0, 0, 1], offset: [0, 0.5, 1] }, timing);
          }
        }
      }
      const composer = newComposer && (reading() || !!document.querySelector('[data-testid="toolBar"]'));
      if (composer && !composerOn) {
        composerOn = true;
        syncSheets();
      }
      const news = timed('obs.markPosts', () => markPosts(posts));
      for (const f of news) dirty.add(f);
      if (news.length || composer) timed('obs.metaLines', () => metaLines(composer || inLayers));
      if (posts.size) {
        for (const a of posts) fillNames(a.querySelectorAll('[data-testid="User-Name"]'));
        if (classic) timed('obs.ledger', () => ledger(posts));
        timed('obs.code', () => codeText(posts));
        moreMarks(posts);
      }
      if (wide) {
        timed('obs.modules', () => modules(touched));
        if (classic)
          timed('obs.classicMarks', () => {
            if (frame && route === 'profile') profileHead();
            if (newComposer && route === 'home') hideHomeComposer();
            classicMarks(touched);
          });
      }
      if (classic) rowMarks(both, both);
      if (wide && route === 'profile') profileMeta(records);
      if (reading()) replyingRows(touched);
      if (route === 'status') {
        const art = document.querySelector('main article[data-rx-focal]');
        const cell = art?.closest(CELL);
        if (art && cell && records.some((r) => cell.contains(r.target))) {
          focals.add(art);
          beforePaint(focalLines);
        }
      }
      if (inLayers) {
        hoverCards();
        hoverCardParts();
      }
      if (newLayer || ((posts.size || frame) && performance.now() - landed < 5000)) beforePaint(run);
      else schedule();
    }
    setInterval(() => {
      if (location.href !== href) schedule();
    }, 400);
    schedule();
  },
};

const ALIASED = '[data-testid], [role], [aria-modal], [aria-label]';
function stamp(el: Element, name?: string | null, old?: string | null) {
  if (name && old) {
    const now = aliasesOf(name, el.getAttribute(name) ?? '');
    for (const a of aliasesOf(name, old)) if (!now.includes(a)) el.removeAttribute(a);
  }
  for (const n of name ? [name] : ALIAS_NAMES) {
    const v = el.getAttribute(n);
    if (v) for (const a of aliasesOf(n, v)) el.toggleAttribute(a, true);
  }
}
function stampTree(root: Element) {
  if (root.matches(ALIASED)) stamp(root);
  if (root.firstElementChild) for (const el of root.querySelectorAll(ALIASED)) stamp(el);
}

const words = (el?: Element | null) => el?.textContent?.trim() ?? '';
const leaves = (root: ParentNode, sel: string) => [...root.querySelectorAll<HTMLElement>(sel)].filter((e) => !e.childElementCount && words(e));
const has = (el: Element, sel: string) => el.matches(sel) || !!el.querySelector(sel);
function climb(el: Element, stop: (parent: Element) => unknown): Element {
  while (el.parentElement && !stop(el.parentElement)) el = el.parentElement;
  return el;
}
function unmark(root: ParentNode, ...names: string[]) {
  for (const n of names) for (const el of root.querySelectorAll(`[${n}]`)) el.removeAttribute(n);
}

function readSettings(): Settings {
  const stored = GM_getValue(KEY);
  if (stored !== undefined) return sanitize(stored);
  let copy: unknown = null;
  try {
    copy = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {}
  const s = { ...sanitize(copy ?? DEFAULTS), enabled: true };
  GM_setValue(KEY, s);
  return s;
}

function clock(at: number) {
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  return today ? hm : `${d.toLocaleDateString([], { weekday: 'short' }).toLowerCase()} ${hm}`;
}
