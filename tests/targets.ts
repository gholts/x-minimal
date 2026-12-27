// The pages the tests open: from the environment, or .auth/targets.json {"profile":"handle","status":"handle/status/123…", …}.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const file = resolve(import.meta.dir, '../.auth/targets.json');
const saved: Record<string, string> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
const target = (name: string) => process.env[name.toUpperCase()] ?? saved[name] ?? '';
export const PROFILE = target('profile') || 'NASA';
export const FOLLOWER = target('follower');
export const QUIET = target('quiet');
export const PHOTOS = target('photos');
export const COMMUNITY = target('community');
export const STATUS = target('status');
if (!STATUS) throw new Error('Set STATUS (or "status" in .auth/targets.json) to one post to open, e.g. STATUS=NASA/status/123');
