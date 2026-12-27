// `div + *`, with no class, id or attribute on the left side, makes Chrome re-check a whole timeline for every post X adds or removes.
// Name the left side (`h2[role='heading'] + div`), write `:not(:first-child)`, or stamp a mark instead.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const dir = resolve(import.meta.dir, '../src/x');
const ALLOW: [RegExp, string][] = [
  [/\[data-rx-an\]/, 'Analytics sheet: on only on /i/account_analytics'],
  [/^html\[data-rx-app='next'\]/, 'the newer app: its own sheet'],
];
const splitTop = (s: string, sep: string) => { const out: string[] = []; let d = 0, cur = ''; for (const c of s) { if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--; if (d === 0 && c === sep) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
const tokens = (sel: string) => { const out: string[] = []; let d = 0, cur = ''; for (const c of sel) { if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--; if (d === 0 && ' >+~'.includes(c)) { if (cur) { out.push(cur); cur = ''; } if (c !== ' ') out.push(c); } else cur += c; } if (cur) out.push(cur); return out; };
let bad = 0;
for (const file of ['base.css', 'classic.css', 'next.css']) {
  const text = readFileSync(resolve(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  for (const m of text.matchAll(/([^{}]+)\{/g)) {
    const prelude = m[1]!.trim();
    if (prelude.startsWith('@')) continue;
    const line = text.slice(0, m.index! + m[1]!.length - m[1]!.trimStart().length).split('\n').length;
    for (const raw of splitTop(prelude, ',')) {
      const sel = raw.replace(/\s+/g, ' ').trim();
      if (ALLOW.some(([re]) => re.test(sel))) continue;
      const t = tokens(sel);
      let why = '';
      for (let i = 1; i < t.length; i++) if ((t[i] === '+' || t[i] === '~') && !/[.#[]/.test(t[i - 1]!)) why = `"${t[i - 1]} ${t[i]}": the left side names no class or attribute`;
      if (!why && t.some((x) => /^(div|span|\*)?:nth-child\(2\)/.test(x))) why = '":nth-child(2)" is rewritten to ":first-child + …"';
      if (why) { bad++; console.log(`${file}:${line}  ${why}\n    ${sel.slice(0, 200)}`); }
    }
  }
}
console.log(bad ? `${bad} sibling rule(s) that restyle whole timelines` : 'siblint: clean');
process.exit(bad ? 1 : 0);
