// The renderer's cost of the same scripted scroll with x–minimal off and on; the last column is on ÷ off.
//   X_MINIMAL_E2E=1 bun run build && bun --install=fallback tests/perf.ts [home status …]
//   ROUNDS=3, STEPS=80
import { writeFileSync } from 'node:fs';
import { open, privateDir, setSettings } from './browser';
import { PROFILE, STATUS } from './targets';

const ROUNDS = Number(process.env.ROUNDS ?? 2);
const STEPS = Number(process.env.STEPS ?? 40);

const PAGES: Record<string, string> = {
  home: 'home',
  status: STATUS,
  profile: PROFILE,
  search: 'search?q=typography&src=typed_query',
  notifications: 'notifications',
};
const only = process.argv.slice(2);
const names = only.length ? only : ['home', 'status', 'profile', 'search'];

const { ctx, p } = await open({ colorScheme: 'dark' });
const cdp = await ctx.newCDPSession(p);
await cdp.send('Performance.enable');

async function metrics(): Promise<Record<string, number>> {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
}

type Watch = { __frames: number[]; __long: number; __posts: Set<string>; __stop: boolean };
type Run = { posts: number; style: number; layout: number; script: number; task: number; styles: number; layouts: number; slow: number; worst: number; long: number; nodes: number };

async function run(path: string, on: boolean): Promise<Run> {
  await p.goto(`https://x.com/${path}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await setSettings(p, { enabled: on });
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForSelector('main article, main [data-testid="cellInnerDiv"]', { timeout: 25000 }).catch(() => {});
  await p.waitForTimeout(3500);
  const isOn = await p.evaluate(() => document.documentElement.hasAttribute('data-rx'));
  if (isOn !== on) console.log(`  (warning: wanted x–minimal ${on ? 'on' : 'off'}, page says ${isOn ? 'on' : 'off'})`);
  await p.evaluate(() => {
    const w = window as unknown as Watch;
    Object.assign(w, { __frames: [], __long: 0, __posts: new Set(), __stop: false });
    let last = performance.now();
    const tick = (t: number) => {
      w.__frames.push(t - last);
      last = t;
      if (!w.__stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const grab = () => {
      for (const t of document.querySelectorAll('main article a[href*="/status/"] time')) w.__posts.add(t.closest('a')!.getAttribute('href')!);
      if (!w.__stop) setTimeout(grab, 150);
    };
    grab();
    new PerformanceObserver((list) => (w.__long += list.getEntries().reduce((a, e) => a + e.duration, 0))).observe({ entryTypes: ['longtask'] });
  });
  const a = await metrics();
  await p.mouse.move(720, 500);
  for (let i = 0; i < STEPS; i++) {
    await p.mouse.wheel(0, 700);
    await p.waitForTimeout(110);
  }
  await p.waitForTimeout(600);
  const b = await metrics();
  const f = await p.evaluate(() => {
    const w = window as unknown as Watch;
    w.__stop = true;
    return { frames: w.__frames, long: w.__long, nodes: document.querySelectorAll('*').length, posts: w.__posts.size };
  });
  const count = (k: string) => (b[k] ?? 0) - (a[k] ?? 0);
  const ms = (k: string) => count(k) * 1000;
  return {
    posts: f.posts,
    style: ms('RecalcStyleDuration'),
    layout: ms('LayoutDuration'),
    script: ms('ScriptDuration'),
    task: ms('TaskDuration'),
    styles: count('RecalcStyleCount'),
    layouts: count('LayoutCount'),
    slow: f.frames.filter((x) => x > 34).length,
    worst: Math.max(0, ...f.frames),
    long: f.long,
    nodes: f.nodes,
  };
}

const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)]!;
const out: Record<string, { off: Run; on: Run }> = {};
console.log(`scroll of ${STEPS} steps, median of ${ROUNDS} rounds; times in ms of main thread\n`);
console.log('page          mode  style  layout  script   task  recalcs  slow-frames  worst  longtask  posts');
for (const name of names) {
  const path = PAGES[name];
  if (!path) continue;
  const runs: { off: Run[]; on: Run[] } = { off: [], on: [] };
  for (let r = 0; r < ROUNDS; r++) {
    runs.off.push(await run(path, false));
    runs.on.push(await run(path, true));
  }
  const pick = (rs: Run[]): Run => Object.fromEntries((Object.keys(rs[0]!) as (keyof Run)[]).map((k) => [k, med(rs.map((x) => x[k]))])) as Run;
  const off = pick(runs.off);
  const on = pick(runs.on);
  out[name] = { off, on };
  for (const [mode, r] of [['off', off], ['on', on]] as const)
    console.log(`${name.padEnd(13)} ${mode.padEnd(4)} ${r.style.toFixed(0).padStart(6)} ${r.layout.toFixed(0).padStart(7)} ${r.script.toFixed(0).padStart(7)} ${r.task.toFixed(0).padStart(6)} ${String(r.styles).padStart(8)} ${String(r.slow).padStart(12)} ${r.worst.toFixed(0).padStart(6)} ${r.long.toFixed(0).padStart(9)} ${String(r.posts).padStart(6)}`);
  console.log(`${''.padEnd(13)} on÷off  style ×${(on.style / off.style).toFixed(2)}  layout ×${(on.layout / off.layout).toFixed(2)}  script ×${(on.script / off.script).toFixed(2)}  task ×${(on.task / off.task).toFixed(2)}   per post: task ×${(on.task / on.posts / (off.task / off.posts)).toFixed(2)}  style ×${(on.style / on.posts / (off.style / off.posts)).toFixed(2)}\n`);
}
await setSettings(p);
await ctx.close();
writeFileSync(`${privateDir('tests/audit')}/perf.json`, JSON.stringify(out, null, 2));
