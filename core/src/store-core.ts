import { create as mutativeCreate, isRawReturn, type RawReturnBox } from "@staet/mutative";
import { unwrap } from "./accessors";
import { batch, isBatching, scheduleFlush } from "./batch";
import type {
  AfterSetHook,
  BeforeSetHook,
  SidecarRef,
  StateListener,
  StateUpdater,
  StoreCore,
  StoreSubscribe,
  SubscribeOptions,
  Unsubscribe,
} from "./types";

let nextStoreId = 0;

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  if (typeof v !== "object" || !v || Array.isArray(v)) {
    return false;
  }
  const p = Object.getPrototypeOf(v) as unknown;
  return p === Object.prototype || p === null;
}

function addHook<H>(s: Set<H>, h: H): Unsubscribe {
  s.add(h);
  return () => {
    s.delete(h);
  };
}

export function createStoreCore<T extends object, Mutative extends boolean = true>(
  initialState: T,
  options?: { id?: string; mutative?: Mutative },
): StoreCore<T, Mutative> {
  const id = options?.id ?? `staet-${++nextStoreId}`;
  const mutative = options?.mutative ?? true;
  let state = initialState;
  const listeners = new Set<StateListener<T>>();
  const beforeHooks = new Set<BeforeSetHook<T>>();
  const afterHooks = new Set<AfterSetHook<T>>();
  const mountHooks = new Set<() => void | Unsubscribe>();
  const mountCleanups = new Set<() => void>();
  const destroyHooks = new Set<() => void>();
  const refs = new Map<PropertyKey, SidecarRef<unknown>>();
  let mounted = false;

  let cachedViewSource: T | undefined;
  let cachedView: T | undefined;
  let batchPrevState: T | undefined;
  let hasBatchPrev = false;

  const flushListeners = () => {
    if (listeners.size === 0) {
      hasBatchPrev = false;
      batchPrevState = undefined;
      return;
    }
    const prev = hasBatchPrev && batchPrevState !== undefined ? batchPrevState : state;
    hasBatchPrev = false;
    batchPrevState = undefined;
    const current = getView();
    for (const listener of listeners) {
      listener(current, prev);
    }
  };

  const getView = (): T => {
    if (refs.size === 0) {
      return state;
    }
    if (cachedViewSource === state && cachedView !== undefined) {
      return cachedView;
    }
    const view: Record<PropertyKey, unknown> = Object.fromEntries(Object.entries(state));
    for (const [key, refBox] of refs) {
      view[key] = refBox;
    }
    cachedViewSource = state;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- view is a shallow copy of T with sidecar refs
    cachedView = view as T;
    return cachedView;
  };

  const commit = (candidate: T, actionName?: string, silent = false): void => {
    const prev = state;
    let next = candidate;
    for (const h of beforeHooks) {
      const t = h(next, prev, actionName);
      if (t !== undefined) {
        next = t;
      }
    }
    if (Object.is(next, prev)) {
      return;
    }
    state = next;
    cachedViewSource = cachedView = undefined;
    if (silent) {
      return;
    }
    for (const h of afterHooks) {
      h(next, prev, actionName);
    }
    if (listeners.size) {
      if (isBatching()) {
        if (!hasBatchPrev) {
          hasBatchPrev = true;
          batchPrevState = prev;
        }
        scheduleFlush(flushListeners);
      } else {
        const cur = getView();
        for (const l of listeners) {
          l(cur, prev);
        }
      }
    }
  };

  const set = (updater: StateUpdater<T, Mutative>, actionName?: string): void => {
    const prevState = state;
    let nextState: T;

    if (typeof updater === "function") {
      if (mutative) {
        nextState = mutativeCreate(prevState, (draft) => {
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- mutative updater branch
          const result = (updater as (d: unknown) => unknown)(draft);
          if (result === undefined || result === draft) {
            return;
          }
          if (isRawReturn(result)) {
            // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- RawReturnBox<T>
            return result as RawReturnBox<T>;
          }
          const clean = unwrap(result);
          if (isPlainRecord(clean)) {
            void Object.assign(draft, clean);
            return;
          }
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- non-record return replaces T
          return clean as T;
        });
      } else {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- immutable updater branch
        const result = (updater as (s: T) => unknown)(prevState);
        if (result === undefined || Object.is(result, prevState)) {
          return;
        }
        const clean = unwrap(result);
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- non-record return replaces T
        nextState = isPlainRecord(clean) ? { ...prevState, ...clean } : (clean as T);
      }
    } else {
      const partial = unwrap(updater);
      if (!isPlainRecord(partial)) {
        return;
      }
      if (!Object.entries(partial).some(([k, v]) => !Object.is(Reflect.get(prevState, k), v))) {
        return;
      }
      nextState = { ...prevState, ...partial };
    }

    commit(nextState, actionName);
  };

  const subscribe: StoreSubscribe<T> = (
    arg1: StateListener<T> | ((state: T) => unknown),
    arg2?: { fireImmediately?: boolean } | ((value: unknown, prev: unknown) => void),
    arg3?: SubscribeOptions<unknown>,
  ): Unsubscribe => {
    if (typeof arg2 === "function") {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- subscribe overload 2 has selector as arg1
      const selector = arg1 as (state: T) => unknown;
      const listener = arg2;
      const equalityFn = arg3?.equalityFn ?? Object.is;
      let prevSelected = selector(getView());
      if (arg3?.fireImmediately) {
        listener(prevSelected, prevSelected);
      }
      return addHook(listeners, (next) => {
        const nextSelected = selector(next);
        if (!equalityFn(prevSelected, nextSelected)) {
          const previous = prevSelected;
          prevSelected = nextSelected;
          listener(nextSelected, previous);
        }
      });
    }
    const listener = arg1 as StateListener<T>;
    if (arg2?.fireImmediately) {
      const current = getView();
      listener(current, current);
    }
    return addHook(listeners, listener);
  };

  const unmount = (): void => {
    if (mounted) {
      mounted = false;
      for (const c of mountCleanups) {
        c();
      }
      mountCleanups.clear();
    }
  };

  const runMount = (setup: () => void | Unsubscribe): void | Unsubscribe => {
    const c = setup();
    if (typeof c === "function") {
      mountCleanups.add(c);
    }
    return c;
  };

  const mount = (): Unsubscribe => {
    if (!mounted) {
      mounted = true;
      for (const s of mountHooks) {
        runMount(s);
      }
    }
    return unmount;
  };

  const onMount = (setup: () => void | Unsubscribe): Unsubscribe => {
    mountHooks.add(setup);
    const c = mounted ? runMount(setup) : undefined;
    return () => {
      mountHooks.delete(setup);
      if (c) {
        mountCleanups.delete(c);
      }
    };
  };

  const core: StoreCore<T, Mutative> = {
    id,
    mutative,
    get: getView,
    getRawState: () => state,
    getInitialState: () => initialState,
    set,
    setRaw: commit,
    subscribe,
    reset: () => commit(initialState, "reset"),
    mount,
    destroy: () => {
      unmount();
      for (const h of destroyHooks) {
        h();
      }
      for (const s of [destroyHooks, mountHooks, beforeHooks, afterHooks, listeners]) {
        s.clear();
      }
    },
    batch,
    onBeforeSet: (h) => addHook(beforeHooks, h),
    onAfterSet: (h) => addHook(afterHooks, h),
    onMount,
    onDestroy: (h) => addHook(destroyHooks, h),
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- refs map stores SidecarRef<V> by key
    getRef: <V>(k: PropertyKey) => refs.get(k) as SidecarRef<V> | undefined,
    setRef: <V>(k: PropertyKey, b: SidecarRef<V>) => {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- refs map stores SidecarRef<unknown>
      refs.set(k, b as SidecarRef<unknown>);
      cachedViewSource = cachedView = undefined;
    },
  };

  return core;
}
