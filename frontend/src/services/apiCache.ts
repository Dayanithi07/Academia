// Browser-side response cache for the GET endpoints listed in lib/cachePolicy.ts.
// Stale-while-revalidate: a fresh entry is returned without a request, a stale one is returned at
// once and refreshed in the background, an expired one makes the caller wait for the network.
// In memory, mirrored to sessionStorage so a reload paints from it; emptied on sign-in/out.
import { WRITE_RULES, readRule, type CacheGroup, type ReadRule } from '../lib/cachePolicy';

export { readRule };

interface Entry {
  body: string;
  at: number; // when the response was stored; its age decides fresh / stale / expired
  group: CacheGroup;
}

export type CacheEvent =
  | { type: 'updated'; path: string; body: string } // a background revalidation stored new data
  | { type: 'invalidated' }; // entries were dropped or marked stale: mounted screens should re-read

export type CacheState = 'fresh' | 'stale';

const STORAGE_PREFIX = 'academia_api_cache_v2:';
const MAX_ENTRY_CHARS = 300_000;
const memory = new Map<string, Entry>();
const inflight = new Map<string, Promise<string>>();
const listeners = new Set<(event: CacheEvent) => void>();
let epoch = 0; // bumped by every invalidation, so a slow read cannot store data that is already stale

/** Tells `listener` when a background revalidation finishes or entries are invalidated. */
export function subscribe(listener: (event: CacheEvent) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(event: CacheEvent): void {
  listeners.forEach((listener) => listener(event));
}

function fromStorage(path: string): Entry | undefined {
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + path);
    return raw ? (JSON.parse(raw) as Entry) : undefined;
  } catch {
    return undefined;
  }
}

function persist(path: string, entry: Entry): void {
  if (entry.body.length > MAX_ENTRY_CHARS) return;
  try {
    sessionStorage.setItem(STORAGE_PREFIX + path, JSON.stringify(entry));
  } catch {
    // Storage full or blocked: the in-memory copy is enough.
  }
}

function lookup(path: string): { entry: Entry; state: CacheState } | undefined {
  const entry = memory.get(path) ?? fromStorage(path);
  const rule = readRule(path);
  const age = entry ? Date.now() - entry.at : 0;
  if (!entry || !rule || age >= rule.staleMs) {
    memory.delete(path);
    return undefined;
  }
  memory.set(path, entry);
  return { entry, state: age < rule.ttlMs ? 'fresh' : 'stale' };
}

/** What a screen may paint right now (fresh or stale), without any request. */
export function peek<T>(path: string): { value: T; at: number } | undefined {
  const hit = lookup(path);
  return hit ? { value: JSON.parse(hit.entry.body) as T, at: hit.entry.at } : undefined;
}

function store(path: string, rule: ReadRule, body: string): void {
  const entry: Entry = { body, at: Date.now(), group: rule.group };
  memory.set(path, entry);
  persist(path, entry);
}

/** One network read per path, however many callers ask at the same time. */
function load(path: string, rule: ReadRule, fetcher: () => Promise<unknown>): Promise<string> {
  let pending = inflight.get(path);
  if (!pending) {
    const startedAt = epoch;
    pending = fetcher()
      .then((value) => {
        const body = JSON.stringify(value ?? null);
        if (startedAt === epoch) store(path, rule, body);
        return body;
      })
      .finally(() => inflight.delete(path));
    inflight.set(path, pending);
  }
  return pending;
}

/** Returns a copy of the cached value (revalidating it behind the scenes when stale), or loads it. */
export async function readThrough<T>(path: string, rule: ReadRule, fetcher: () => Promise<T>): Promise<T> {
  const hit = lookup(path);
  if (hit?.state === 'fresh') return JSON.parse(hit.entry.body) as T;

  if (hit) {
    if (!inflight.has(path)) {
      const startedAt = epoch;
      load(path, rule, fetcher)
        .then((body) => {
          if (startedAt === epoch) emit({ type: 'updated', path, body });
        })
        .catch(() => undefined); // keep serving the stale copy; the next read tries again
    }
    return JSON.parse(hit.entry.body) as T;
  }
  return JSON.parse(await load(path, rule, fetcher)) as T;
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
  } else {
    rule.clears.forEach(drop);
  }
  emit({ type: 'invalidated' });
}

/** Drops one entry (for example notifications after "mark as read") so the next read is fresh. */
export function invalidatePath(path: string): void {
  epoch += 1;
  memory.delete(path);
  try {
    sessionStorage.removeItem(STORAGE_PREFIX + path);
  } catch {
    // Storage blocked: nothing persisted to clear.
  }
  emit({ type: 'invalidated' });
}

/**
 * The server says these groups changed: keep their entries but age them to stale, so the screen
 * keeps painting while the next read refreshes them in the background.
 */
export function markStale(groups: CacheGroup[]): void {
  epoch += 1;
  const age = (path: string, entry: Entry): Entry => {
    const rule = readRule(path);
    return !rule || !groups.includes(entry.group) ? entry : { ...entry, at: Math.min(entry.at, Date.now() - rule.ttlMs) };
  };
  for (const [path, entry] of memory) memory.set(path, age(path, entry));
  try {
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (!key?.startsWith(STORAGE_PREFIX)) continue;
      const path = key.slice(STORAGE_PREFIX.length);
      const entry = fromStorage(path);
      if (entry) persist(path, age(path, entry));
    }
  } catch {
    // Storage blocked: the in-memory entries were aged already.
  }
  emit({ type: 'invalidated' });
}

/** Drops everything: sign-in, sign-out and session end, so one user never sees another's data. */
export function clearApiCache(): void {
  drop('all');
  emit({ type: 'invalidated' });
}

/** Test hook: pretends every entry is `ms` older (used by the browser spec and unit tests). */
export function ageEntries(ms: number): void {
  for (const [path, entry] of memory) {
    const aged = { ...entry, at: entry.at - ms };
    memory.set(path, aged);
    persist(path, aged);
  }
}

if (import.meta.env?.DEV && typeof window !== 'undefined') {
  (window as unknown as { __academiaCache?: { ageEntries: typeof ageEntries } }).__academiaCache = { ageEntries };
}
