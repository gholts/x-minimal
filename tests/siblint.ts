// `div + *`, with no class, id or attribute on the left side, makes Chrome re-check a whole timeline for every post X adds or removes.
// Name the left side (`h2[role='heading'] + div`), write `:not(:first-child)`, or stamp a mark instead.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// The Analytics sheet is on only on /i/account_analytics.
const ALLOW = /\[data-rx-an\]/;

/** Splits at the top level (outside brackets) and keeps the separators, except spaces. */
function split(text: string, separators: string) {
  const out = [''];
  let depth = 0;
  for (const c of text) {
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    if (depth === 0 && separators.includes(c)) out.push(c, '');
    else out[out.length - 1] += c;
  }
  return out.map((part) => part.trim()).filter(Boolean);
}

let bad = 0;
const dir = resolve(import.meta.dir, '../src/x');
for (const file of ['base.css', ...readdirSync(`${dir}/classic`).map((name) => `classic/${name}`)]) {
  const text = readFileSync(resolve(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  for (const m of text.matchAll(/([^{}]+)\{/g)) {
    const prelude = m[1]!.trimStart();
    if (prelude.startsWith('@')) continue;
    const line = text.slice(0, m.index + m[1]!.length - prelude.length).split('\n').length;
    for (const raw of split(prelude, ',')) {
      const sel = raw.replace(/\s+/g, ' ');
      if (ALLOW.test(sel)) continue;
      const parts = split(sel, ' >+~');
      const at = parts.findIndex((part, i) => i > 0 && (part === '+' || part === '~') && !/[.#[]/.test(parts[i - 1]!));
      let why = '';
      if (at > 0) why = `"${parts[at - 1]} ${parts[at]}": the left side names no class or attribute`;
      else if (parts.some((part) => /^(div|span|\*)?:nth-child\(2\)/.test(part))) why = '":nth-child(2)" is rewritten to ":first-child + …"';
      if (!why) continue;
      bad++;
      console.log(`${file}:${line}  ${why}\n    ${sel.slice(0, 200)}`);
    }
  }
}
console.log(bad ? `${bad} sibling rule(s) that restyle whole timelines` : 'siblint: clean');
process.exit(bad ? 1 : 0);
