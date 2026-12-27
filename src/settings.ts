export type Settings = { -readonly [K in keyof typeof CHOICES]: (typeof CHOICES)[K][number] } & {
  v: number;
  enabled: boolean;
  railLists: boolean;
  marker: boolean;
};

export const DEFAULTS: Settings = {
  v: 11,
  enabled: true,
  font: 'sans',
  readSize: '14',
  counts: 'on',
  avatars: 'color',
  banner: 'off',
  density: 'airy',
  badges: 'ink',
  case: 'lower',
  links: 'card',
  boosted: 'hide',
  railLists: false,
  homeTabs: 'show',
  views: 'post',
  marker: true,
};

export const KEY = 'rx:settings';

export function sanitize(raw: unknown): Settings {
  const s = { ...DEFAULTS, v: 0 };
  const from = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) if (typeof from[k] === typeof DEFAULTS[k]) (s as Record<string, unknown>)[k] = from[k];
  if (typeof from.v === 'number') {
    if (s.v < 2) s.counts = 'on';
    if (s.v < 6) s.banner = 'off';
    if (s.v < 9) s.badges = s.badges === 'hide' ? 'hide' : 'ink';
    if (s.v < 10 && s.readSize === '15') s.readSize = '14';
    if (s.v < 11) {
      s.homeTabs = 'show';
      s.font = (from.face as Settings['font']) ?? s.font;
    }
  }
  for (const [k, list] of Object.entries(CHOICES) as [keyof typeof CHOICES, readonly string[]][]) {
    if (!list.includes(s[k] as string)) (s as Record<string, unknown>)[k] = DEFAULTS[k];
  }
  s.v = DEFAULTS.v;
  return s;
}

export const CHOICES = {
  font: ['sans', 'mono', 'x'],
  readSize: ['12', '13', '14', '15', '16', '17'],
  counts: ['off', 'hover', 'on'],
  avatars: ['color', 'mono', 'off'],
  banner: ['full', 'slim', 'off'],
  views: ['post', 'off'],
  homeTabs: ['show', 'hide'],
  density: ['airy', 'compact'],
  badges: ['ink', 'blue', 'hide'],
  case: ['lower', 'x'],
  links: ['card', 'line'],
  boosted: ['hide', 'show'],
} as const;
