import {
  SUBSTORE_SYMBOL,
  type EqualityFn,
  type SubstoreDescriptor,
  type Unsubscribe,
} from "@staet/core";
import { createProxy, isChanged, type AffectedMap, type ProxyCache } from "@staet/proxy";
import { useCallback, useRef, useSyncExternalStore } from "react";
import type { ReadableStore, WatchGetter } from "./watch";

export interface DeriveOptions<R> {
  equalityFn?: EqualityFn<R>;
}

export interface DerivedStore<R> {
  get: () => R;
  subscribe: (listener: (value: R, prev: R) => void) => Unsubscribe;
  use: () => R;
  destroy: () => void;
}

interface TrackedEntry {
  snapshot: unknown;
  affected: AffectedMap;
}

function readInitial<T>(store: ReadableStore<T>): T {
  const withSymbol = store as ReadableStore<T> & {
    readonly [SUBSTORE_SYMBOL]?: SubstoreDescriptor;
  };
  const desc = withSymbol[SUBSTORE_SYMBOL];
  if (desc) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SUBSTORE_SYMBOL core holds initial state of type T
    return desc.core.getInitialState() as T;
  }
  return store.get();
}

function evaluateDerive<R>(compute: (get: WatchGetter) => R): {
  value: R;
  nextTracked: Map<ReadableStore<unknown>, TrackedEntry>;
} {
  const nextTracked = new Map<ReadableStore<unknown>, TrackedEntry>();
  const proxyCache: ProxyCache = new WeakMap();
  const getter: WatchGetter = <T>(store: ReadableStore<T>): T => {
    const key = store as ReadableStore<unknown>;
    let entry = nextTracked.get(key);
    if (!entry) {
      entry = { snapshot: store.get(), affected: new WeakMap() };
      nextTracked.set(key, entry);
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- entry.snapshot is the tracked value of store: ReadableStore<T>
    return createProxy(entry.snapshot, entry.affected, proxyCache) as T;
  };
  return { value: compute(getter), nextTracked };
}

function hasTrackedChanged(
  hasValue: boolean,
  tracked: Map<ReadableStore<unknown>, TrackedEntry>,
): boolean {
  if (!hasValue) {
    return true;
  }
  for (const [store, entry] of tracked) {
    if (isChanged(entry.snapshot, store.get(), entry.affected, new WeakMap())) {
      return true;
    }
  }
  return false;
}

function createDeriveHook<R>(
  subscribe: (listener: (value: R, prev: R) => void) => Unsubscribe,
  get: () => R,
  compute: (get: WatchGetter) => R,
): () => R {
  return () => {
    const serverRef = useRef<{ hasValue: boolean; value: R | undefined }>({
      hasValue: false,
      value: undefined,
    });
    const sub = useCallback((onChange: () => void) => subscribe(onChange), []);
    const getServerSnapshot = useCallback((): R => {
      if (serverRef.current.hasValue) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- hasValue guarantees serverRef.current.value is R
        return serverRef.current.value as R;
      }
      const next = compute(readInitial);
      serverRef.current = { hasValue: true, value: next };
      return next;
    }, []);
    return useSyncExternalStore(sub, get, getServerSnapshot);
  };
}

export function derive<R>(
  compute: (get: WatchGetter) => R,
  options?: DeriveOptions<R>,
): DerivedStore<R> {
  const equalityFn: EqualityFn<R> = options?.equalityFn ?? Object.is;
  const listeners = new Set<(value: R, prev: R) => void>();
  const unsubs = new Map<ReadableStore<unknown>, () => void>();
  let tracked = new Map<ReadableStore<unknown>, TrackedEntry>();
  let hasValue = false;
  let cachedValue: R | undefined;
  let destroyed = false;

  const detach = () => {
    for (const unsub of unsubs.values()) {
      unsub();
    }
    unsubs.clear();
  };

  const syncSubscriptions = () => {
    for (const [store, unsub] of unsubs) {
      if (!tracked.has(store)) {
        unsub();
        unsubs.delete(store);
      }
    }
    for (const store of tracked.keys()) {
      if (!unsubs.has(store)) {
        unsubs.set(store, store.subscribe(onUpstreamChange));
      }
    }
  };

  const onUpstreamChange = () => {
    if (destroyed || listeners.size === 0 || !hasTrackedChanged(hasValue, tracked)) {
      return;
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- hasValue guarantees cachedValue is R
    const prev = cachedValue as R;
    const { value, nextTracked } = evaluateDerive(compute);
    tracked = nextTracked;
    syncSubscriptions();
    if (!equalityFn(prev, value)) {
      cachedValue = value;
      for (const listener of listeners) {
        listener(value, prev);
      }
    }
  };

  const get = (): R => {
    if (!hasValue || (unsubs.size === 0 && hasTrackedChanged(hasValue, tracked))) {
      const { value, nextTracked } = evaluateDerive(compute);
      tracked = nextTracked;
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- hasValue guarantees cachedValue is R
      if (!hasValue || !equalityFn(cachedValue as R, value)) {
        cachedValue = value;
      }
      hasValue = true;
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- hasValue guarantees cachedValue is R
    return cachedValue as R;
  };

  const subscribe = (listener: (value: R, prev: R) => void): Unsubscribe => {
    if (destroyed) {
      return () => {
        /* destroyed */
      };
    }
    if (listeners.size === 0) {
      get();
      syncSubscriptions();
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        detach();
      }
    };
  };

  const destroy = () => {
    destroyed = true;
    detach();
    listeners.clear();
    tracked.clear();
  };

  return { get, subscribe, use: createDeriveHook(subscribe, get, compute), destroy };
}
