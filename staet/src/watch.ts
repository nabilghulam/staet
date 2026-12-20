import { createProxy, isChanged, type AffectedMap, type ProxyCache } from "@staet/proxy";

export interface ReadableStore<T> {
  get: () => T;
  subscribe: (listener: () => void) => () => void;
}

export type WatchGetter = <T>(store: ReadableStore<T>) => T;
export type WatchCleanup = () => void;
export type WatchCallback = (get: WatchGetter) => void | WatchCleanup;

interface TrackedEntry {
  snapshot: unknown;
  affected: AffectedMap;
}

export function watch(callback: WatchCallback): () => void {
  let tracked = new Map<ReadableStore<unknown>, TrackedEntry>();
  const unsubs = new Map<ReadableStore<unknown>, () => void>();
  let cleanup: WatchCleanup | undefined;
  let stopped = false;
  let running = false;

  const hasChanged = (): boolean => {
    for (const [store, entry] of tracked) {
      if (isChanged(entry.snapshot, store.get(), entry.affected, new WeakMap())) {
        return true;
      }
    }
    return false;
  };

  const onStoreChange = () => {
    if (stopped || running || !hasChanged()) {
      return;
    }
    run();
  };

  const syncSubscriptions = (nextTracked: Map<ReadableStore<unknown>, TrackedEntry>) => {
    for (const [store, unsub] of unsubs) {
      if (!nextTracked.has(store)) {
        unsub();
        unsubs.delete(store);
      }
    }
    for (const store of nextTracked.keys()) {
      if (!unsubs.has(store)) {
        unsubs.set(store, store.subscribe(onStoreChange));
      }
    }
  };

  const run = () => {
    if (stopped) {
      return;
    }
    cleanup?.();
    cleanup = undefined;

    const nextTracked = new Map<ReadableStore<unknown>, TrackedEntry>();
    const proxyCache: ProxyCache = new WeakMap();
    const get: WatchGetter = <T>(store: ReadableStore<T>): T => {
      const key = store as ReadableStore<unknown>;
      let entry = nextTracked.get(key);
      if (!entry) {
        entry = { snapshot: store.get(), affected: new WeakMap() };
        nextTracked.set(key, entry);
      }
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- entry.snapshot is the tracked value of store: ReadableStore<T>
      return createProxy(entry.snapshot, entry.affected, proxyCache) as T;
    };

    running = true;
    try {
      const result = callback(get);
      if (typeof result === "function") {
        cleanup = result;
      }
    } finally {
      running = false;
    }

    if (stopped) {
      cleanup?.();
      cleanup = undefined;
      return;
    }
    tracked = nextTracked;
    syncSubscriptions(nextTracked);
  };

  run();

  return () => {
    if (stopped) {
      return;
    }
    stopped = true;
    cleanup?.();
    cleanup = undefined;
    for (const unsub of unsubs.values()) {
      unsub();
    }
    unsubs.clear();
    tracked.clear();
  };
}
