// Injectable storage adapter so Persistence can be driven by an in-memory map
// in tests (node env, no window) while defaulting to window.localStorage in the
// browser. Keep this dependency-free and React-free — it lives under src/engine/.

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  /** All keys currently present in the store. */
  keys(): string[];
}

/**
 * In-memory StorageLike backed by a Map. Handy for tests and non-browser envs.
 */
export class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  keys(): string[] {
    return Array.from(this.map.keys());
  }
}

/**
 * Wraps window.localStorage in the StorageLike shape. Returns null when no
 * localStorage is available (SSR / node test env without jsdom).
 */
export function browserStorage(): StorageLike | null {
  try {
    const ls =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : typeof localStorage !== 'undefined'
          ? localStorage
          : null;
    if (!ls) return null;
    return {
      getItem: (k) => ls.getItem(k),
      setItem: (k, v) => ls.setItem(k, v),
      removeItem: (k) => ls.removeItem(k),
      keys: () => {
        const out: string[] = [];
        for (let i = 0; i < ls.length; i++) {
          const k = ls.key(i);
          if (k !== null) out.push(k);
        }
        return out;
      },
    };
  } catch {
    return null;
  }
}

/**
 * Resolve the default adapter: real localStorage in a browser, otherwise a
 * throwaway in-memory store so calls degrade gracefully instead of throwing.
 */
export function defaultStorage(): StorageLike {
  return browserStorage() ?? new MemoryStorage();
}
