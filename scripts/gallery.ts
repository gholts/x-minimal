import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';

const root = resolve(import.meta.dir, '../tests/audit');
const auth = resolve(import.meta.dir, '../.auth');
const keyFile = resolve(auth, 'gallery-token');
if (!existsSync(keyFile)) {
  mkdirSync(auth, { recursive: true, mode: 0o700 });
  writeFileSync(keyFile, randomBytes(24).toString('hex') + '\n', { mode: 0o600 });
}
const key = readFileSync(keyFile, 'utf8').trim();
const isKey = (given?: string | null) => {
  const a = Buffer.from(given ?? ''), b = Buffer.from(key);
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
};

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3470);
const network = !['127.0.0.1', 'localhost', '::1'].includes(host);
const LOCAL = new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]);
const cookie = (req: Request) => /(?:^|;\s*)gk=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1];

Bun.serve({
  hostname: host,
  port,
  async fetch(req) {
    // A web page can point its own name at 127.0.0.1.
    if (!network && !LOCAL.has(req.headers.get('host') ?? '')) return new Response('wrong host', { status: 421 });
    const url = new URL(req.url);
    if (isKey(url.searchParams.get('key'))) {
      url.searchParams.delete('key');
      return new Response(null, { status: 302, headers: { location: url.pathname + url.search, 'set-cookie': `gk=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000` } });
    }
    if (!isKey(cookie(req))) return new Response('this gallery needs its key: open the link the gallery printed when it started', { status: 401 });
    if (url.pathname === '/') return Response.redirect('/dark/index.html');
    const file = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(root + sep)) return new Response('no', { status: 403 });
    const f = Bun.file(file);
    return (await f.exists()) ? new Response(f, { headers: { 'cache-control': 'no-store' } }) : new Response('not found', { status: 404 });
  },
});
console.log(`gallery: http://${network ? '<this machine>' : 'localhost'}:${port}/?key=${key}`);
