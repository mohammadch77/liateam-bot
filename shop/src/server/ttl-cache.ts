import 'server-only';
import { onDataChange } from './cache-events';

/**
 * In-memory TTL cache with in-flight promise coalescing (prevents thundering herds when many concurrent
 * requests arrive on a cold/expired entry) and automatic invalidation on `dataChanged()`.
 */
export function createTtlCache<T>(
  ttlMs: number,
  loader: () => Promise<T>,
  opts: { invalidateOnDataChange?: boolean } = {},
) {
  let entry: { value: T; until: number } | null = null;
  let pending: Promise<T> | null = null;

  const clear = () => {
    entry = null;
  };

  if (opts.invalidateOnDataChange !== false) {
    onDataChange(clear);
  }

  return {
    get(): Promise<T> {
      const now = Date.now();
      if (entry && entry.until > now) return Promise.resolve(entry.value);
      if (pending) return pending;
      pending = loader()
        .then((value) => {
          entry = { value, until: Date.now() + ttlMs };
          return value;
        })
        .finally(() => {
          pending = null;
        });
      return pending;
    },
    clear,
  };
}

/**
 * Bounded keyed TTL cache with in-flight promise coalescing per key.
 */
export function createKeyedTtlCache<V>(
  ttlMs: number,
  maxEntries: number,
  loader: (key: string) => Promise<V>,
  opts: { invalidateOnDataChange?: boolean } = {},
) {
  const entries = new Map<string, { value: V; until: number }>();
  const pending = new Map<string, Promise<V>>();

  const clear = () => {
    entries.clear();
  };

  if (opts.invalidateOnDataChange !== false) {
    onDataChange(clear);
  }

  return {
    get(key: string): Promise<V> {
      const now = Date.now();
      const hit = entries.get(key);
      if (hit && hit.until > now) return Promise.resolve(hit.value);
      const inflight = pending.get(key);
      if (inflight) return inflight;
      const p = loader(key)
        .then((value) => {
          if (entries.size >= maxEntries) {
            const firstKey = entries.keys().next().value;
            if (firstKey !== undefined) entries.delete(firstKey);
          }
          entries.set(key, { value, until: Date.now() + ttlMs });
          return value;
        })
        .finally(() => {
          pending.delete(key);
        });
      pending.set(key, p);
      return p;
    },
    clear,
  };
}
