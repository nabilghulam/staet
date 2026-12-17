import {
  batch,
  createStore,
  ref,
  SUBSTORE_SYMBOL,
  type EqualityFn,
  type StateCreator,
  type StoreCore,
} from "@staet/core";
import { createContext, createElement, useContext, useEffect, useRef } from "react";
import type { StaetConfig, StaetProviderProps, StaetStore } from "./types";
import { useStorePath, useStoreRoot, useStoreSelected } from "./use-store";

export function staet<T extends object>(
  creator: StateCreator<T, true>,
  config?: StaetConfig<T>,
): StaetStore<T, true> {
  const tracked = config?.tracked ?? true;
  const useProviderContext = config?.provider ?? false;
  const StoreContext = createContext<StoreCore<T, true> | null>(null);

  const vanilla = createStore(creator, config, {
    use: (core, path, selector, equalityFn) => {
      const scoped = useProviderContext ? useContext(StoreContext) : null;
      const activeCore = (scoped ?? core) as unknown as StoreCore<Record<string, unknown>, boolean>;
      return useStorePath(activeCore, path, tracked, selector, equalityFn);
    },
  });

  const rootCore = vanilla[SUBSTORE_SYMBOL].core as unknown as StoreCore<T, true>;

  function Provider(props: StaetProviderProps<T>) {
    const scopedRef = useRef<StoreCore<T, true> | null>(null);
    if (scopedRef.current === null) {
      const scopedVanilla = createStore(creator, { ...config, isolateSubstores: true });
      const scopedCore = scopedVanilla[SUBSTORE_SYMBOL].core as unknown as StoreCore<T, true>;
      if (props.initialValue) {
        scopedCore.set(props.initialValue as never, "provider:init");
      }
      scopedRef.current = scopedCore;
    }

    useEffect(() => {
      if (props.value && scopedRef.current) {
        scopedRef.current.set(props.value as never, "provider:value");
      }
    }, [props.value]);

    useEffect(() => {
      const currentCore = scopedRef.current;
      return () => {
        currentCore?.destroy();
      };
    }, []);

    return createElement(StoreContext.Provider, { value: scopedRef.current }, props.children);
  }

  function useRoot<Selected = T>(
    selector?: (state: T) => Selected,
    equalityFn?: EqualityFn<Selected>,
  ): T | Selected {
    const scoped = useProviderContext ? useContext(StoreContext) : null;
    const activeCore = (scoped ?? rootCore) as unknown as StoreCore<T, boolean>;
    if (selector) {
      return useStoreSelected(activeCore, selector, equalityFn);
    }
    return useStoreRoot(activeCore, tracked);
  }

  let effectsObj: Record<string, unknown> | undefined;

  const reactStore = new Proxy(vanilla as unknown as Record<PropertyKey, unknown>, {
    get(target, prop, receiver) {
      if (prop === "use") {
        return useRoot;
      }
      if (prop === "Provider") {
        return Provider;
      }
      if (prop === "Context") {
        return StoreContext;
      }
      if (prop === "computed") {
        return <C extends object>(selector: (state: T) => C) => {
          const withComputed = vanilla.computed(selector) as unknown as Record<
            PropertyKey,
            {
              get: () => unknown;
              subscribe: (l: (v: unknown, p: unknown) => void) => () => void;
              use?: () => unknown;
            }
          >;
          const cache = new WeakMap<object, { lastState: T; lastResult: C }>();
          const getMemoized = (activeCore: StoreCore<T, boolean>, state: T): C => {
            const hit = cache.get(activeCore);
            if (hit && Object.is(hit.lastState, state)) {
              return hit.lastResult;
            }
            const next = selector(state);
            cache.set(activeCore, { lastState: state, lastResult: next });
            return next;
          };
          const sample = getMemoized(rootCore as unknown as StoreCore<T, boolean>, rootCore.get());
          for (const key of Object.keys(sample)) {
            const entry = withComputed[key];
            if (entry) {
              entry.use = () => {
                const scoped = useProviderContext ? useContext(StoreContext) : null;
                const activeCore = (scoped ?? rootCore) as unknown as StoreCore<T, boolean>;
                return useStoreSelected(
                  activeCore,
                  (s) => (getMemoized(activeCore, s) as Record<string, unknown>)[key],
                );
              };
            }
          }
          return reactStore;
        };
      }
      if (prop === "effects") {
        if (effectsObj !== undefined) {
          return effectsObj;
        }
        return <E extends object>(factory: (store: StaetStore<T, true>) => E) => {
          effectsObj = factory(reactStore as unknown as StaetStore<T, true>) as Record<
            string,
            unknown
          >;
          vanilla.effects(() => effectsObj as E);
          return reactStore;
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });

  return reactStore as unknown as StaetStore<T, true>;
}

staet.ref = ref;
staet.batch = batch;
