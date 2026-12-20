import { createProxy, isChanged, type AffectedMap, type ProxyCache } from "@staet/proxy";
import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface TrackedHookState<T> {
  hasCommitted: boolean;
  lastSnapshot: T | undefined;
  committedAffected: AffectedMap;
  proxyCache: ProxyCache;
}

export function useTrackedStore<T>(
  subscribe: (onStoreChange: () => void) => () => void,
  getSnapshot: () => T,
  getServerSnapshot?: () => T,
): T {
  const stateRef = useRef<TrackedHookState<T> | null>(null);
  if (stateRef.current === null) {
    stateRef.current = {
      hasCommitted: false,
      lastSnapshot: undefined,
      committedAffected: new WeakMap(),
      proxyCache: new WeakMap(),
    };
  }

  const getTrackedSnapshot = useCallback((): T => {
    const next = getSnapshot();
    const ref = stateRef.current;
    if (
      ref?.hasCommitted &&
      ref.lastSnapshot !== undefined &&
      !isChanged(ref.lastSnapshot, next, ref.committedAffected, new WeakMap())
    ) {
      return ref.lastSnapshot;
    }
    return next;
  }, [getSnapshot]);

  const snapshot = useSyncExternalStore(
    subscribe,
    getTrackedSnapshot,
    getServerSnapshot ?? getSnapshot,
  );

  const renderAffected: AffectedMap = new WeakMap();

  useIsomorphicLayoutEffect(() => {
    const ref = stateRef.current;
    if (ref) {
      ref.hasCommitted = true;
      ref.lastSnapshot = snapshot;
      ref.committedAffected = renderAffected;
    }
  });

  // oxlint-disable-next-line react/refs -- proxyCache is a stable WeakMap initialized once for render-phase proxy memoization
  return createProxy(snapshot, renderAffected, stateRef.current.proxyCache);
}

export function createTrackedSelector<State>(
  useSelector: <Selected>(selector: (state: State) => Selected) => Selected,
): () => State {
  return function useTrackedState(): State {
    const affectedRef = useRef<AffectedMap>(new WeakMap());
    const prevStateRef = useRef<State | undefined>(undefined);
    const hasCommittedRef = useRef(false);
    const proxyCacheRef = useRef<ProxyCache>(new WeakMap());

    const selector = useCallback((next: State): State => {
      if (
        hasCommittedRef.current &&
        prevStateRef.current !== undefined &&
        !isChanged(prevStateRef.current, next, affectedRef.current, new WeakMap())
      ) {
        return prevStateRef.current;
      }
      return next;
    }, []);

    const state = useSelector(selector);
    const renderAffected: AffectedMap = new WeakMap();

    useIsomorphicLayoutEffect(() => {
      hasCommittedRef.current = true;
      prevStateRef.current = state;
      affectedRef.current = renderAffected;
    });

    return createProxy(state, renderAffected, proxyCacheRef.current);
  };
}
