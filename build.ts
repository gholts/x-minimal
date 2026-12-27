import type { BunPlugin } from 'bun';
import { basename } from 'node:path';
import { aliases, compile } from './scripts/css';
import { devToken } from './scripts/dev-token';
import { header } from './src/meta';

const e2e = !!process.env.X_MINIMAL_E2E;
const dev = !!process.env.X_MINIMAL_DEV;
const receiver = process.env.X_MINIMAL_RECEIVER ?? 'http://localhost:3471';

// Violentmonkey runs this inside `with (proxy)`, where every free global costs a proxy lookup.
const GLOBALS = [
  'window',
  'document',
  'location',
  'history',
  'navigator',
  'performance',
  'Element',
  'Node',
  'Object',
  'Array',
  'String',
  'Number',
  'Math',
  'JSON',
  'Date',
  'Map',
  'Set',
  'WeakMap',
  'RegExp',
  'Promise',
  'Boolean',
  'BigInt',
  'URL',
  'URLSearchParams',
  'Blob',
  'MutationObserver',
  'IntersectionObserver',
  'PerformanceObserver',
  'MouseEvent',
  'PointerEvent',
  'PopStateEvent',
  'CSSStyleSheet',
  'getComputedStyle',
  'requestAnimationFrame',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'queueMicrotask',
  'addEventListener',
  'dispatchEvent',
  'fetch',
  'parseFloat',
  'isNaN',
  'encodeURIComponent',
];

async function read(name: string) {
  const out = await Bun.build({ entrypoints: [`${import.meta.dir}/src/x/${name}.css`], minify: true });
  return (await out.outputs[0]!.text()).replace(
    /border-radius:(var\(--rx-r-\w+\)|50%)(!important)?/g,
    (rule, radius, important = '') =>
      `${rule};corner-shape:${/pill|%/.test(radius) ? 'round' : 'var(--rx-corner)'}${important}`,
  );
}
const base = await read('base');
const gated = base.split(/rx-gate\s*\{[^}]*\}/)[1]!;
const sheets: Record<string, string> = {
  base: compile(base, null),
  classic: compile(gated + (await read('classic')), 'classic'),
  next: compile(gated + (await read('next')), 'next'),
};
const css: BunPlugin = {
  name: 'css-text',
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, async ({ path }) => {
      const name = basename(path, '.css');
      return { contents: sheets[name] ?? (await read(name)), loader: 'text' };
    });
  },
};

const result = await Bun.build({
  entrypoints: [`${import.meta.dir}/src/main.ts`],
  format: 'iife',
  target: 'browser',
  plugins: [css],
  define: {
    __ALIASES__: JSON.stringify(aliases),
    __E2E__: JSON.stringify(e2e),
    __DEV__: JSON.stringify(dev),
    __RECEIVER__: JSON.stringify(receiver),
    __RECEIVER_TOKEN__: JSON.stringify(dev ? devToken() : ''),
  },
});
const code = await result.outputs[0]!.text();
const file = `dist/x-minimal${e2e ? '.e2e' : dev ? '.dev' : ''}.user.js`;
await Bun.write(
  `${import.meta.dir}/${file}`,
  `${header(dev ? receiver : undefined)}\n(({ ${GLOBALS.join(', ')} }) => {\n${code.replace('{\n', "{\n  'use strict';\n")}})(unsafeWindow);\n`,
);
console.log(`${file}  ${(Bun.file(`${import.meta.dir}/${file}`).size / 1024).toFixed(0)} KB`);
