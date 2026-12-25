import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ageEntries,
  clearApiCache,
  invalidateForWrite,
  markStale,
  peek,
  readRule,
  readThrough,
  subscribe,
  type CacheEvent,
} from './apiCache';

const PATH = '/teacher/papers'; // fresh 1 min, stale up to 10 min, group "papers"
const MINUTE = 60_000;
const rule = () => readRule(PATH)!;

const loader = (value: unknown) => vi.fn(async () => value);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  clearApiCache();
  sessionStorage.clear();
});

describe('apiCache stale-while-revalidate', () => {
  it('fresh: answers from the cache without a request', async () => {
    const load = loader(['a']);
    await readThrough(PATH, rule(), load);
    expect(await readThrough(PATH, rule(), load)).toEqual(['a']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('stale: answers at once, revalidates once even with concurrent readers, then announces it', async () => {
    await readThrough(PATH, rule(), loader(['old']));
    ageEntries(2 * MINUTE);

    let release!: (value: string[]) => void;
    const load = vi.fn(() => new Promise<string[]>((resolve) => (release = resolve)));
    const events: CacheEvent[] = [];
    const unsubscribe = subscribe((e) => events.push(e));

    const reads = await Promise.all([readThrough(PATH, rule(), load), readThrough(PATH, rule(), load)]);
    expect(reads).toEqual([['old'], ['old']]);
    expect(load).toHaveBeenCalledTimes(1);

    release(['new']);
    await flush();
    unsubscribe();
    expect(events).toContainEqual({ type: 'updated', path: PATH, body: JSON.stringify(['new']) });
    expect(await readThrough(PATH, rule(), loader(['unused']))).toEqual(['new']);
  });

  it('stale: a failed revalidation keeps serving the old copy', async () => {
    await readThrough(PATH, rule(), loader(['old']));
    ageEntries(2 * MINUTE);
    const failing = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await readThrough(PATH, rule(), failing)).toEqual(['old']);
    await flush();
    expect(peek(PATH)?.value).toEqual(['old']);
  });

  it('expired: waits for the network', async () => {
    await readThrough(PATH, rule(), loader(['old']));
    ageEntries(11 * MINUTE);
    expect(peek(PATH)).toBeUndefined();
    expect(await readThrough(PATH, rule(), loader(['new']))).toEqual(['new']);
  });

  it('survives a reload through sessionStorage', async () => {
    await readThrough(PATH, rule(), loader(['kept']));
    expect(sessionStorage.length).toBe(1);
    expect(peek(PATH)?.value).toEqual(['kept']);
  });
});

describe('apiCache invalidation', () => {
  it('a write drops only the groups its rule names', async () => {
    await readThrough(PATH, rule(), loader(['papers']));
    const adminRule = readRule('/admin/schools')!;
    await readThrough('/admin/schools', adminRule, loader(['schools']));

    invalidateForWrite('/admin/schools/1'); // clears admin, public, bank, student
    expect(peek('/admin/schools')).toBeUndefined();
    expect(peek(PATH)?.value).toEqual(['papers']);
  });

  it('a write with no rule drops everything', async () => {
    await readThrough(PATH, rule(), loader(['papers']));
    invalidateForWrite('/unknown/thing');
    expect(peek(PATH)).toBeUndefined();
  });

  it('notification receipts drop nothing', async () => {
    await readThrough(PATH, rule(), loader(['papers']));
    invalidateForWrite('/notifications/read-all');
    expect(peek(PATH)?.value).toEqual(['papers']);
  });

  it('a read that was in flight during a write does not store its data', async () => {
    let release!: (value: string[]) => void;
    const slow = vi.fn(() => new Promise<string[]>((resolve) => (release = resolve)));
    const pending = readThrough(PATH, rule(), slow);
    invalidateForWrite('/teacher/papers/1/submit');
    release(['before-the-write']);
    expect(await pending).toEqual(['before-the-write']); // the caller still gets its answer
    expect(peek(PATH)).toBeUndefined(); // but it is not kept
  });

  it('markStale keeps the data but revalidates it on the next read', async () => {
    await readThrough(PATH, rule(), loader(['old']));
    markStale(['papers']);
    expect(peek(PATH)?.value).toEqual(['old']);
    const load = loader(['new']);
    expect(await readThrough(PATH, rule(), load)).toEqual(['old']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('markStale leaves other groups fresh', async () => {
    await readThrough(PATH, rule(), loader(['old']));
    markStale(['admin']);
    const load = loader(['new']);
    await readThrough(PATH, rule(), load);
    expect(load).not.toHaveBeenCalled();
  });

  it('clearApiCache (sign-out) empties memory and storage', async () => {
    await readThrough(PATH, rule(), loader(['mine']));
    clearApiCache();
    expect(peek(PATH)).toBeUndefined();
    expect(sessionStorage.length).toBe(0);
  });
});
