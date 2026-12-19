import {
  batch,
  createStore,
  ref,
  SUBSTORE_SYMBOL,
  type EqualityFn,
  type StateCreator,
  type StoreCore,
  type VanillaStore,
} from "@staet/core";
import { createContext, createElement, useContext, useEffect, useState } from "react";
import type { StaetConfig, StaetProviderProps, StaetStore } from "./types";
import { useStorePath, useStoreRoot, useStoreSelected } from "./use-store";

export function staet<T extends object>(
  creator: StateCreator<T, true>,
  config?: StaetConfig<T>,
): StaetStore<T, true> {
  const tracked = config?.tracked ?? true;
  const useProviderContext = config?.provider ?? false;
  const StoreContext = createContext<StaetStore<T, true> | null>(null);
  const computedDefs: Array<{ selector: (state: T) => object; keys: Array<string> }> = [];
  const effectFactories: Array<(store: StaetStore<T, true>) => object> = [];

  const getActiveCore = (fallback: StoreCore<T, true>): StoreCore<T, boolean> => {
    const scoped = useContext(StoreContext);
    return (useProviderContext && scoped
      ? scoped[SUBSTORE_SYMBOL].core
      : fallback) as unknown as StoreCore<T, boolean>;
  };

  const makeAccessorHooks = (resolve: (core: StoreCore<T, true>) => StoreCore<T, boolean>) => ({
    use: (
      core: StoreCore<Record<string, unknown>, boolean>,
      path: ReadonlyArray<string>,
      selector?: (value: unknown) => unknown,
      equalityFn?: EqualityFn<unknown>,
    ) =>
      useStorePath(
        resolve(core as unknown as StoreCore<T, true>) as unknown as StoreCore<
          Record<string, unknown>,
          boolean
        >,
        path,
        tracked,
        selector,
        equalityFn,
      ),
  });

  function makeReactStore(
    vanillaInstance: VanillaStore<T, true>,
    resolveCore: () => StoreCore<T, boolean>,
    isRoot: boolean,
  ): StaetStore<T, true> {
    const core = vanillaInstance[SUBSTORE_SYMBOL].core as unknown as StoreCore<T, boolean>;
    let effectsObj: Record<string, unknown> | undefined;
    const computed = new Map<string, Record<string, unknown>>();

    const attachComputed = (selector: (state: T) => object, keys: Array<string>) => {
      const cache = new WeakMap<object, { s: T; r: Record<string, unknown> }>();
      const memo = (c: StoreCore<T, boolean>, s: T) => {
        const hit = cache.get(c);
        if (hit && Object.is(hit.s, s)) {
          return hit.r;
        }
        const r = selector(s) as Record<string, unknown>;
        cache.set(c, { s, r });
        return r;
      };
      for (const key of keys) {
        computed.set(key, {
          get: () => memo(core, core.get())[key],
          subscribe: (listener: (v: unknown, p: unknown) => void) => {
            let prev = memo(core, core.get())[key];
            return core.subscribe((nextState) => {
              const next = memo(core, nextState)[key];
              if (!Object.is(prev, next)) {
                const old = prev;
                prev = next;
                listener(next, old);
              }
            });
          },
          use: () => {
            const c = resolveCore();
            return useStoreSelected(c, (s) => memo(c, s)[key]);
          },
        });
      }
    };

    if (!isRoot) {
      for (const def of computedDefs) {
        attachComputed(def.selector, def.keys);
      }
    }

    const proxy = new Proxy(vanillaInstance as unknown as Record<PropertyKey, unknown>, {
      get(target, prop, receiver) {
        if (prop === "use") {
          return (selector?: (state: T) => unknown, equalityFn?: EqualityFn<unknown>) =>
            useStoreRoot(resolveCore(), tracked, selector, equalityFn);
        }
        if (prop === "useStore") {
          return () => (isRoot && useProviderContext ? (useContext(StoreContext) ?? proxy) : proxy);
        }
        if (prop === "Provider") {
          return Provider;
        }
        if (prop === "Context") {
          return StoreContext;
        }
        if (typeof prop === "string" && computed.has(prop)) {
          return computed.get(prop);
        }
        if (prop === "computed") {
          return <C extends object>(selector: (state: T) => C) => {
            const keys = Object.keys(selector(core.get()));
            if (isRoot) {
              computedDefs.push({ selector, keys });
            }
            attachComputed(selector, keys);
            return proxy;
          };
        }
        if (prop === "effects") {
          if (effectsObj !== undefined) {
            return effectsObj;
          }
          return <E extends object>(factory: (store: StaetStore<T, true>) => E) => {
            if (isRoot) {
              effectFactories.push(factory as (store: StaetStore<T, true>) => object);
            }
            effectsObj = factory(proxy as unknown as StaetStore<T, true>) as Record<
              string,
              unknown
            >;
            vanillaInstance.effects(() => effectsObj as E);
            return proxy;
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    if (!isRoot) {
      for (const factory of effectFactories) {
        effectsObj = factory(proxy as unknown as StaetStore<T, true>) as Record<string, unknown>;
        vanillaInstance.effects(() => effectsObj as object);
      }
    }

    return proxy as unknown as StaetStore<T, true>;
  }

  const vanilla = createStore(creator, config, makeAccessorHooks(getActiveCore));
  const rootCore = vanilla[SUBSTORE_SYMBOL].core as unknown as StoreCore<T, true>;
  const reactStore = makeReactStore(vanilla, () => getActiveCore(rootCore), true);

  function Provider(props: StaetProviderProps<T>) {
    const [scopedStore] = useState(() => {
      const scopedVanilla = createStore(
        creator,
        { ...config, scopeKey: props.scopeKey, isolateSubstores: true },
        makeAccessorHooks((c) => c as unknown as StoreCore<T, boolean>),
      );
      const core = scopedVanilla[SUBSTORE_SYMBOL].core as unknown as StoreCore<T, boolean>;
      if (props.initialValue) {
        core.set(props.initialValue as never, "provider:init");
      }
      return makeReactStore(scopedVanilla, () => core, false);
    });

    useEffect(() => {
      if (props.value) {
        scopedStore.set(props.value as never, "provider:value");
      }
    }, [props.value, scopedStore]);

    useEffect(() => scopedStore.mount(), [scopedStore]);

    return createElement(StoreContext.Provider, { value: scopedStore }, props.children);
  }

  return reactStore;
}

staet.ref = ref;
staet.batch = batch;
