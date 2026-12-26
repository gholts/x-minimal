import type { BunPlugin } from 'bun';
import { devToken } from './scripts/dev-token';
import { header } from './src/meta';

// X_MINIMAL_E2E: the copy the tests drive (the rail's shadow root is open to them).
// X_MINIMAL_DEV: adds the ⌘K entries that post to a receiver on your own machine (scripts/receiver.ts).
const e2e = !!process.env.X_MINIMAL_E2E;
const dev = !!process.env.X_MINIMAL_DEV;
const receiver = process.env.X_MINIMAL_RECEIVER ?? 'http://localhost:3471';

// Violentmonkey runs a script with grants inside `with (proxy)`, where every free global costs a proxy lookup.
// The page's own globals are bound once here, so the code that runs on each of X's DOM writes reads plain locals.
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
  'CustomEvent',
  'MouseEvent',
  'PointerEvent',
  'PopStateEvent',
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

const css: BunPlugin = {
  name: 'css-text',
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, async ({ path }) => {
      const out = await Bun.build({ entrypoints: [path], minify: true });
      return { contents: await out.outputs[0]!.text(), loader: 'text' };
    });
  },
};

const result = await Bun.build({
  entrypoints: [`${import.meta.dir}/src/main.ts`],
  format: 'iife',
  target: 'browser',
  plugins: [css],
  define: {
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
