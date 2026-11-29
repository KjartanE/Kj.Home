export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SavedStateStore {
  /** Changes whenever the sketch is reset; pass the value seen at mount to `write`. */
  epoch(key: string): number;
  /** The saved state fitted to `defaults`, or `defaults` when nothing usable is saved. */
  read<T>(key: string, version: number, defaults: T): T;
  /** Ignored when `epoch` is from before the sketch's last reset. */
  write<T>(key: string, version: number, value: T, epoch: number): void;
  /** Forgets the sketch's saved state, and drops writes from anything opened before now. */
  clear(key: string): void;
}

const KEY_PREFIX = "kj.home:sketch:";

function keyFor(key: string): string {
  return `${KEY_PREFIX}${key}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPrimitive(value: unknown): value is string | number | boolean | null {
  return value === null || ["string", "number", "boolean"].includes(typeof value);
}

/**
 * Keeps each saved value whose type matches its default; everything else falls back to the default.
 * List items are checked against the default list's first item, so an empty default list never takes saved items.
 */
function fit<T>(defaults: T, saved: unknown): T {
  if (Array.isArray(defaults)) {
    if (!Array.isArray(saved) || defaults.length === 0) return defaults;
    const template: unknown = defaults[0];
    if (isPlainObject(template)) return saved.map((item) => fit(template, item)) as T;
    return saved.every((item) => typeof item === typeof template) ? (saved as T) : defaults;
  }
  if (isPlainObject(defaults)) {
    if (!isPlainObject(saved)) return defaults;
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(defaults)) {
      result[key] = fit(defaults[key], saved[key]);
    }
    return result as T;
  }
  if (defaults === null) return isPrimitive(saved) ? (saved as T) : defaults;
  return typeof saved === typeof defaults ? (saved as T) : defaults;
}

/**
 * Per-sketch saved state in browser storage, as `{ v, data }` JSON under `kj.home:sketch:<key>`: a Sketch's slug, or a
 * live Day's address (`kj.home:sketch:genuary/2026/01`). Storage that is missing, blocked or full behaves like empty
 * storage.
 */
export function createSavedStateStore(getStorage: () => StorageLike | null): SavedStateStore {
  const epochs = new Map<string, number>();

  function attempt<R>(withStorage: (storage: StorageLike) => R): R | undefined {
    try {
      const storage = getStorage();
      return storage ? withStorage(storage) : undefined;
    } catch {
      return undefined;
    }
  }

  function epoch(key: string): number {
    return epochs.get(key) ?? 0;
  }

  function read<T>(key: string, version: number, defaults: T): T {
    const raw = attempt((storage) => storage.getItem(keyFor(key)));
    if (!raw) return defaults;
    let saved: unknown;
    try {
      saved = JSON.parse(raw);
    } catch {
      return defaults;
    }
    if (!isPlainObject(saved) || saved.v !== version) return defaults;
    return fit(defaults, saved.data);
  }

  function write<T>(key: string, version: number, value: T, at: number): void {
    if (at !== epoch(key)) return;
    attempt((storage) => storage.setItem(keyFor(key), JSON.stringify({ v: version, data: value })));
  }

  function clear(key: string): void {
    epochs.set(key, epoch(key) + 1);
    attempt((storage) => storage.removeItem(keyFor(key)));
  }

  return { epoch, read, write, clear };
}

/** The visitor's `localStorage`, or null on the server. Reading it can throw where storage is blocked. */
export function browserStorage(): StorageLike | null {
  return typeof window === "undefined" ? null : window.localStorage;
}

/** The site-wide store, backed by `localStorage`. */
export const savedState: SavedStateStore = createSavedStateStore(browserStorage);
