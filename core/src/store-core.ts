import { create as mutativeCreate, isRawReturn, type RawReturnBox } from "@staet/mutative";
import { getUntracked } from "@staet/proxy";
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

function unwrapFast<T>(value: T): T {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  const untracked = getUntracked(value);
  return untracked ?? value;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

function addHook<H>(setRef: Set<H>, hook: H) {
  setRef.add(hook);
  return () => {
    setRef.delete(hook);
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
    const prev = hasBatchPrev ? (batchPrevState as T) : state;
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
    const view: Record<PropertyKey, unknown> = { ...(state as Record<PropertyKey, unknown>) };
    for (const [key, refBox] of refs) {
      view[key] = refBox;
    }
    cachedViewSource = state;
    cachedView = view as T;
    return cachedView;
  };

  const commit = (candidate: T, actionName?: string, silent = false): void => {
    const prevState = state;
    let nextState = candidate;
    if (beforeHooks.size > 0) {
      for (const hook of beforeHooks) {
        const transformed = hook(nextState, prevState, actionName);
        if (transformed !== undefined) {
          nextState = transformed;
        }
      }
    }
    if (Object.is(nextState, prevState)) {
      return;
    }
    state = nextState;
    cachedViewSource = undefined;
    cachedView = undefined;

    if (!silent) {
      if (afterHooks.size > 0) {
        for (const hook of afterHooks) {
          hook(nextState, prevState, actionName);
        }
      }
      if (listeners.size > 0) {
        if (isBatching()) {
          if (!hasBatchPrev) {
            hasBatchPrev = true;
            batchPrevState = prevState;
          }
          scheduleFlush(flushListeners);
        } else {
          const current = getView();
          for (const listener of listeners) {
            listener(current, prevState);
          }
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
          const result = (updater as (d: unknown) => unknown)(draft);
          if (result === undefined || result === draft) {
            return;
          }
          if (isRawReturn(result)) {
            return result as RawReturnBox<T>;
          }
          const clean = unwrapFast(result);
          if (isPlainRecord(clean)) {
            const nextDraft = draft as Record<string, unknown>;
            for (const key of Object.keys(clean)) {
              nextDraft[key] = clean[key];
            }
            return;
          }
          return clean as T;
        });
      } else {
        const result = (updater as (s: T) => unknown)(prevState);
        if (result === undefined || Object.is(result, prevState)) {
          return;
        }
        const clean = unwrapFast(result);
        nextState = isPlainRecord(clean) ? ({ ...prevState, ...clean } as T) : (clean as T);
      }
    } else {
      const partial = unwrapFast(updater);
      if (!isPlainRecord(partial)) {
        return;
      }
      let changed = false;
      const prevRecord = prevState as Record<string, unknown>;
      const partialRecord = partial as Record<string, unknown>;
      for (const key of Object.keys(partialRecord)) {
        if (!Object.is(prevRecord[key], partialRecord[key])) {
          changed = true;
          break;
        }
      }
      if (!changed) {
        return;
      }
      nextState = { ...prevState, ...partial };
    }

    commit(nextState, actionName);
  };

  const subscribe: StoreSubscribe<T> = ((
    arg1: StateListener<T> | ((state: T) => unknown),
    arg2?: { fireImmediately?: boolean } | ((value: unknown, prev: unknown) => void),
    arg3?: SubscribeOptions<unknown>,
  ): Unsubscribe => {
    if (typeof arg2 === "function") {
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
  }) as StoreSubscribe<T>;

  const unmount = (): void => {
    if (mounted) {
      mounted = false;
      for (const cleanup of mountCleanups) {
        cleanup();
      }
      mountCleanups.clear();
    }
  };

  const runMount = (setup: () => void | Unsubscribe): void | Unsubscribe => {
    const cleanup = setup();
    if (typeof cleanup === "function") {
      mountCleanups.add(cleanup);
    }
    return cleanup;
  };

  const mount = (): Unsubscribe => {
    if (!mounted) {
      mounted = true;
      for (const setup of mountHooks) {
        runMount(setup);
      }
    }
    return unmount;
  };

  const onMount = (setup: () => void | Unsubscribe): Unsubscribe => {
    mountHooks.add(setup);
    const cleanup = mounted ? runMount(setup) : undefined;
    return () => {
      mountHooks.delete(setup);
      if (cleanup) {
        mountCleanups.delete(cleanup);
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
    setRaw: (nextState, actionName, silent) => commit(nextState, actionName, silent),
    subscribe,
    reset: () => commit(initialState, "reset"),
    mount,
    destroy: () => {
      unmount();
      for (const hook of destroyHooks) {
        hook();
      }
      destroyHooks.clear();
      mountHooks.clear();
      beforeHooks.clear();
      afterHooks.clear();
      listeners.clear();
    },
    batch,
    onBeforeSet: (hook) => addHook(beforeHooks, hook),
    onAfterSet: (hook) => addHook(afterHooks, hook),
    onMount,
    onDestroy: (hook) => addHook(destroyHooks, hook),
    getRef: <V>(key: PropertyKey) => refs.get(key) as SidecarRef<V> | undefined,
    setRef: <V>(key: PropertyKey, refBox: SidecarRef<V>) => {
      refs.set(key, refBox as SidecarRef<unknown>);
      cachedViewSource = undefined;
      cachedView = undefined;
    },
  };

  return core;
}
