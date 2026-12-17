import { readPath, shallowEqual, type EqualityFn, type StoreCore } from "@staet/core";
import { useTrackedStore } from "@staet/tracked";
import { useCallback, useRef, useSyncExternalStore } from "react";

export function useStoreSelected<T extends object, Selected>(
  core: StoreCore<T, boolean>,
  selector: (state: T) => Selected,
  equalityFn: EqualityFn<Selected> = shallowEqual,
): Selected {
  const prevRef = useRef<{ hasValue: boolean; value: Selected | undefined }>({
    hasValue: false,
    value: undefined,
  });
  const serverPrevRef = useRef<{
    hasValue: boolean;
    value: Selected | undefined;
    initial: T | undefined;
  }>({
    hasValue: false,
    value: undefined,
    initial: undefined,
  });

  const subscribe = useCallback(
    (onStoreChange: () => void) => core.subscribe(onStoreChange),
    [core],
  );

  const getSnapshot = useCallback((): Selected => {
    const next = selector(core.get());
    if (prevRef.current.hasValue && equalityFn(prevRef.current.value as Selected, next)) {
      return prevRef.current.value as Selected;
    }
    prevRef.current.hasValue = true;
    prevRef.current.value = next;
    return next;
  }, [core, selector, equalityFn]);

  const getServerSnapshot = useCallback((): Selected => {
    const initial = core.getInitialState();
    if (serverPrevRef.current.hasValue && Object.is(serverPrevRef.current.initial, initial)) {
      return serverPrevRef.current.value as Selected;
    }
    const next = selector(initial);
    if (
      serverPrevRef.current.hasValue &&
      equalityFn(serverPrevRef.current.value as Selected, next)
    ) {
      serverPrevRef.current.initial = initial;
      return serverPrevRef.current.value as Selected;
    }
    serverPrevRef.current = { hasValue: true, value: next, initial };
    return next;
  }, [core, selector, equalityFn]);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function useStoreRoot<T extends object>(core: StoreCore<T, boolean>, tracked: boolean): T {
  const subscribe = useCallback(
    (onStoreChange: () => void) => core.subscribe(onStoreChange),
    [core],
  );
  const getSnapshot = useCallback(() => core.get(), [core]);
  const getServerSnapshot = useCallback(() => core.getInitialState(), [core]);

  if (tracked) {
    return useTrackedStore(subscribe, getSnapshot, getServerSnapshot);
  }
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function useStorePath(
  core: StoreCore<Record<string, unknown>, boolean>,
  path: ReadonlyArray<string>,
  tracked: boolean,
  selector?: (value: unknown) => unknown,
  equalityFn?: EqualityFn<unknown>,
): unknown {
  if (selector) {
    return useStoreSelected(core, (state) => selector(readPath(state, path)), equalityFn);
  }
  const subscribe = useCallback(
    (onStoreChange: () => void) => core.subscribe(onStoreChange),
    [core],
  );
  const getSnapshot = useCallback(() => readPath(core.get(), path), [core, path]);
  const getServerSnapshot = useCallback(() => readPath(core.getInitialState(), path), [core, path]);

  if (tracked) {
    return useTrackedStore(subscribe, getSnapshot, getServerSnapshot);
  }
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
