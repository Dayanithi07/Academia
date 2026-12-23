// Browser-side response cache for the GET endpoints listed in lib/cachePolicy.ts.
// In memory, mirrored to sessionStorage so a reload paints from it; emptied on sign-in/out.
import { READ_RULES, WRITE_RULES, type CacheGroup, type ReadRule } from '../lib/cachePolicy';

interface Entry {
  body: string;
  expires: number;
  group: CacheGroup;
}

const STORAGE_PREFIX = 'academia_api_cache_v1:';
const MAX_ENTRY_CHARS = 300_000;
const memory = new Map<string, Entry>();
const inflight = new Map<string, Promise<string>>();
let epoch = 0; // bumped by every invalidation, so a slow read cannot store data that is already stale

export function readRule(path: string): ReadRule | undefined {
  return READ_RULES.find((rule) => rule.match.test(path));
}

function fromStorage(path: string): Entry | undefined {
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + path);
    return raw ? (JSON.parse(raw) as Entry) : undefined;
  } catch {
    return undefined;
  }
}

function lookup(path: string): Entry | undefined {
  const entry = memory.get(path) ?? fromStorage(path);
  if (!entry || entry.expires <= Date.now()) {
    memory.delete(path);
    return undefined;
  }
  memory.set(path, entry);
  return entry;
}

function store(path: string, rule: ReadRule, body: string): void {
  const entry: Entry = { body, expires: Date.now() + rule.ttlMs, group: rule.group };
  memory.set(path, entry);
  if (body.length > MAX_ENTRY_CHARS) return;
  try {
    sessionStorage.setItem(STORAGE_PREFIX + path, JSON.stringify(entry));
  } catch {
    // Storage full or blocked: the in-memory copy is enough.
  }
}

/** Returns a fresh copy of the cached value, or loads it once for all concurrent callers. */
export async function readThrough<T>(path: string, rule: ReadRule, load: () => Promise<T>): Promise<T> {
  const hit = lookup(path);
  if (hit) return JSON.parse(hit.body) as T;

  let pending = inflight.get(path);
  if (!pending) {
    const startedAt = epoch;
    pending = load()
      .then((value) => {
        const body = JSON.stringify(value ?? null);
        if (startedAt === epoch) store(path, rule, body);
        return body;
      })
      .finally(() => inflight.delete(path));
    inflight.set(path, pending);
  }
  return JSON.parse(await pending) as T;
}

function drop(group: CacheGroup | 'all'): void {
  epoch += 1;
  for (const [path, entry] of memory) {
    if (group === 'all' || entry.group === group) memory.delete(path);
  }
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = sessionStorage.key(i);
      if (!key?.startsWith(STORAGE_PREFIX)) continue;
      const entry = fromStorage(key.slice(STORAGE_PREFIX.length));
      if (group === 'all' || !entry || entry.group === group) sessionStorage.removeItem(key);
    }
  } catch {
    // Storage blocked: nothing persisted to clear.
  }
}

/** Call after a successful write: drops what that write may have changed. */
export function invalidateForWrite(path: string): void {
  const rule = WRITE_RULES.find((r) => r.match.test(path));
  if (!rule || rule.clears === 'all') {
    drop('all');
    return;
  }
  rule.clears.forEach(drop);
}

/** Drops everything: sign-in, sign-out and session end, so one user never sees another's data. */
export function clearApiCache(): void {
  drop('all');
}
