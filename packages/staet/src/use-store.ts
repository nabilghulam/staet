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
      if (st[4] && st[5] !== undefined && equalityFn(st[5], next)) {
        return st[5];
      }
      st[4] = true;
      st[5] = next;
      return next;
    }
    if (tracked && st[0] && st[1] !== undefined && !isChanged(st[1], base, st[2], new WeakMap())) {
      return st[1];
    }
    return base;
  }, [core, readBase, tracked, selector, equalityFn, st]);

  const getServerSnapshot = useCallback((): Base | Selected => {
    const init = core.getInitialState();
    const base = readBase(init);
    if (!selector) {
      return base;
    }
    if (st[6] && st[7] !== undefined && Object.is(st[8], init)) {
      return st[7];
    }
    const next = selector(base);
    st[8] = init;
    if (st[6] && st[7] !== undefined && equalityFn(st[7], next)) {
      return st[7];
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
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- !selector guarantees snapshot is Base
      st[1] = snapshot as Base;
      st[2] = renderAffected;
    }
  });

  if (!selector && tracked) {
    // oxlint-disable-next-line react/refs -- st[3] is a stable WeakMap initialized once for render-phase proxy memoization
    return createProxy(snapshot, renderAffected, st[3]);
  }
  return snapshot;
}

const identity = <T>(value: T): T => value;

export function useStoreSelected<T extends object, Selected>(
  core: StoreCore<T, boolean>,
  selector: (state: T) => Selected,
  equalityFn: EqualityFn<Selected> = shallowEqual,
): Selected {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- selector is provided so useStoreSlice returns Selected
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
