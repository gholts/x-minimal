export const ALIAS_NAMES = ['data-testid', 'role', 'aria-modal', 'aria-label'];
const EXACT = new Map(__ALIASES__.filter((a) => !a.op).map((a) => [`${a.name}=${a.v}`, a.attr]));
const PATTERNS = new Map(ALIAS_NAMES.map((name) => [name, __ALIASES__.filter((a) => a.op && a.name === name)]));

export function aliasesOf(name: string, val: string): string[] {
  const exact = EXACT.get(`${name}=${val}`);
  const out = exact ? [exact] : [];
  for (const p of PATTERNS.get(name)!) if (p.op === '^' ? val.startsWith(p.v) : p.op === '$' ? val.endsWith(p.v) : val.includes(p.v)) out.push(p.attr);
  return out;
}

export default {
  main() {
    const { setAttribute: set, getAttribute: get, removeAttribute: remove } = Element.prototype;
    Element.prototype.setAttribute = function (this: Element, name: string, value: string) {
      // X tests inline handlers on a spare element; its CSP refuses them and Chrome blames whichever script is on the stack, so ours is not.
      if (typeof name === 'string' && /^on./i.test(name)) return queueMicrotask(set.bind(this, name, value));
      if (ALIAS_NAMES.includes(name)) {
        const old = get.call(this, name);
        const next = String(value);
        if (old !== next) {
          const now = aliasesOf(name, next);
          if (old) for (const a of aliasesOf(name, old)) if (!now.includes(a)) remove.call(this, a);
          for (const a of now) set.call(this, a, '');
        }
      }
      return set.call(this, name, value);
    };
  },
};
