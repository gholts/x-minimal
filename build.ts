import type { BunPlugin } from 'bun';
import { relative } from 'node:path';
import { aliases, compile } from './scripts/css';
import { header } from './src/meta';

const e2e = !!process.env.X_MINIMAL_E2E;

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
const classic = compile(await read('classic/index'));
const css: BunPlugin = {
  name: 'css-text',
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, async ({ path }) => {
      const name = relative(`${import.meta.dir}/src/x`, path).replace(/\.css$/, '');
      return { contents: name === 'classic/index' ? classic : await read(name), loader: 'text' };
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
  },
});
const code = await result.outputs[0]!.text();
const file = `dist/x-minimal${e2e ? '.e2e' : ''}.user.js`;
await Bun.write(
  `${import.meta.dir}/${file}`,
  `${header}\n(({ ${GLOBALS.join(', ')} }) => {\n${code.replace('{\n', "{\n  'use strict';\n")}})(unsafeWindow);\n`,
);
console.log(`${file}  ${(Bun.file(`${import.meta.dir}/${file}`).size / 1024).toFixed(0)} KB`);
