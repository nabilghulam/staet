import { readPath, shallowEqual, type EqualityFn, type StoreCore } from "@staet/core";
import { createProxy, isChanged, type AffectedMap, type ProxyCache } from "@staet/proxy";
import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface SliceHookState<T, Base, Selected> {
  hasCommitted: boolean;
  lastSnapshot: Base | undefined;
  committedAffected: AffectedMap;
  proxyCache: ProxyCache;
  hasPrev: boolean;
  prevSelected: Selected | undefined;
  serverHasPrev: boolean;
  serverPrev: Selected | undefined;
  serverInitial: T | undefined;
}

function useStoreSlice<T extends object, Base, Selected>(
  core: StoreCore<T, boolean>,
  readBase: (state: T) => Base,
  tracked: boolean,
  selector?: (value: Base) => Selected,
  equalityFn: EqualityFn<Selected> = shallowEqual,
): Base | Selected {
  const stateRef = useRef<SliceHookState<T, Base, Selected>>({
    hasCommitted: false,
    lastSnapshot: undefined,
    committedAffected: new WeakMap(),
    proxyCache: new WeakMap(),
    hasPrev: false,
    prevSelected: undefined,
    serverHasPrev: false,
    serverPrev: undefined,
    serverInitial: undefined,
  });

  const subscribe = useCallback(
    (onStoreChange: () => void) => core.subscribe(onStoreChange),
    [core],
  );

  const getSnapshot = useCallback((): Base | Selected => {
    const base = readBase(core.get());
    if (selector) {
      const next = selector(base);
      if (stateRef.current.hasPrev && equalityFn(stateRef.current.prevSelected as Selected, next)) {
        return stateRef.current.prevSelected as Selected;
      }
      stateRef.current.hasPrev = true;
      stateRef.current.prevSelected = next;
      return next;
    }
    if (
      tracked &&
      stateRef.current.hasCommitted &&
      !isChanged(
        stateRef.current.lastSnapshot,
        base,
        stateRef.current.committedAffected,
        new WeakMap(),
      )
    ) {
      return stateRef.current.lastSnapshot as Base;
    }
    return base;
  }, [core, readBase, tracked, selector, equalityFn]);

  const getServerSnapshot = useCallback((): Base | Selected => {
    const initial = core.getInitialState();
    const base = readBase(initial);
    if (!selector) {
      return base;
    }
    if (stateRef.current.serverHasPrev && Object.is(stateRef.current.serverInitial, initial)) {
      return stateRef.current.serverPrev as Selected;
    }
    const next = selector(base);
    if (
      stateRef.current.serverHasPrev &&
      equalityFn(stateRef.current.serverPrev as Selected, next)
    ) {
      stateRef.current.serverInitial = initial;
      return stateRef.current.serverPrev as Selected;
    }
    stateRef.current.serverHasPrev = true;
    stateRef.current.serverPrev = next;
    stateRef.current.serverInitial = initial;
    return next;
  }, [core, readBase, selector, equalityFn]);

  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const renderAffected: AffectedMap = new WeakMap();

  useIsomorphicLayoutEffect(() => {
    if (!selector && tracked) {
      stateRef.current.hasCommitted = true;
      stateRef.current.lastSnapshot = snapshot as Base;
      stateRef.current.committedAffected = renderAffected;
    }
  });

  if (!selector && tracked) {
    return createProxy(snapshot as Base, renderAffected, stateRef.current.proxyCache);
  }
  return snapshot;
}

const identity = <T>(value: T): T => value;

export function useStoreSelected<T extends object, Selected>(
  core: StoreCore<T, boolean>,
  selector: (state: T) => Selected,
  equalityFn: EqualityFn<Selected> = shallowEqual,
): Selected {
  return useStoreSlice(core, identity, false, selector, equalityFn) as Selected;
}

export function useStoreRoot<T extends object, Selected = T>(
  core: StoreCore<T, boolean>,
  tracked: boolean,
  selector?: (state: T) => Selected,
  equalityFn?: EqualityFn<Selected>,
): T | Selected {
  return useStoreSlice(core, identity, tracked, selector, equalityFn);
}

export function useStorePath(
  core: StoreCore<Record<string, unknown>, boolean>,
  path: ReadonlyArray<string>,
  tracked: boolean,
  selector?: (value: unknown) => unknown,
  equalityFn?: EqualityFn<unknown>,
): unknown {
  const readAtPath = useCallback((state: Record<string, unknown>) => readPath(state, path), [path]);
  return useStoreSlice(core, readAtPath, tracked, selector, equalityFn);
}
