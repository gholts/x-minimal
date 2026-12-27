// The pages the tests open: from the environment, or .auth/targets.json {"profile":"handle","status":"handle/status/123…", …}.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const file = resolve(import.meta.dir, '../.auth/targets.json');
const saved = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { profile?: string; status?: string; follower?: string; quiet?: string; photos?: string; community?: string }) : {};
export const PROFILE = process.env.PROFILE ?? saved.profile ?? 'NASA';
export const FOLLOWER = process.env.FOLLOWER ?? saved.follower ?? '';
export const QUIET = process.env.QUIET ?? saved.quiet ?? '';
export const PHOTOS = process.env.PHOTOS ?? saved.photos ?? '';
export const COMMUNITY = process.env.COMMUNITY ?? saved.community ?? '';
export const STATUS = process.env.STATUS ?? saved.status ?? '';
if (!STATUS) throw new Error('Set STATUS (or "status" in .auth/targets.json) to one post to open, e.g. STATUS=NASA/status/123');
