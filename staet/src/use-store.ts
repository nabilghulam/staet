import { readPath, shallowEqual, type EqualityFn, type StoreCore } from "@staet/core";
import { createProxy, isChanged, type AffectedMap, type ProxyCache } from "@staet/proxy";
import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

// [committed, lastSnap, affected, proxyCache, hasPrev, prevSel, sHasPrev, sPrev, sInit]
type SliceState<T, Base, Selected> = [
  boolean,
  Base | undefined,
  AffectedMap,
  ProxyCache,
  boolean,
  Selected | undefined,
  boolean,
  Selected | undefined,
  T | undefined,
];

function useStoreSlice<T extends object, Base, Selected>(
  core: StoreCore<T, boolean>,
  readBase: (state: T) => Base,
  tracked: boolean,
  selector?: (value: Base) => Selected,
  equalityFn: EqualityFn<Selected> = shallowEqual,
): Base | Selected {
  const ref = useRef<SliceState<T, Base, Selected>>([
    false,
    undefined,
    new WeakMap(),
    new WeakMap(),
    false,
    undefined,
    false,
    undefined,
    undefined,
  ]);
  const st = ref.current;

  const subscribe = useCallback((cb: () => void) => core.subscribe(cb), [core]);

  const getSnapshot = useCallback((): Base | Selected => {
    const base = readBase(core.get());
    if (selector) {
      const next = selector(base);
      if (st[4] && equalityFn(st[5] as Selected, next)) {
        return st[5] as Selected;
      }
      st[4] = true;
      st[5] = next;
      return next;
    }
    if (tracked && st[0] && !isChanged(st[1], base, st[2], new WeakMap())) {
      return st[1] as Base;
    }
    return base;
  }, [core, readBase, tracked, selector, equalityFn, st]);

  const getServerSnapshot = useCallback((): Base | Selected => {
    const init = core.getInitialState();
    const base = readBase(init);
    if (!selector) {
      return base;
    }
    if (st[6] && Object.is(st[8], init)) {
      return st[7] as Selected;
    }
    const next = selector(base);
    st[8] = init;
    if (st[6] && equalityFn(st[7] as Selected, next)) {
      return st[7] as Selected;
    }
    st[6] = true;
    st[7] = next;
    return next;
  }, [core, readBase, selector, equalityFn, st]);

  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const renderAffected: AffectedMap = new WeakMap();

  useIsomorphicLayoutEffect(() => {
    if (!selector && tracked) {
      st[0] = true;
      st[1] = snapshot as Base;
      st[2] = renderAffected;
    }
  });

  if (!selector && tracked) {
    return createProxy(snapshot as Base, renderAffected, st[3]);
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
