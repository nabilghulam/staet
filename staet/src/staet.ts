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
  const compDefs: Array<[(state: T) => object, Array<string>]> = [];
  const effDefs: Array<(store: StaetStore<T, true>) => object> = [];

  const getActiveCore = (fb: StoreCore<T, true>): StoreCore<T, boolean> => {
    const sc = useContext(StoreContext);
    return (useProviderContext && sc ? sc[SUBSTORE_SYMBOL].core : fb) as unknown as StoreCore<
      T,
      boolean
    >;
  };

  const makeHooks = (resolve: (c: StoreCore<T, true>) => StoreCore<T, boolean>) => ({
    use: (
      c: StoreCore<Record<string, unknown>, boolean>,
      p: ReadonlyArray<string>,
      sel?: (v: unknown) => unknown,
      eq?: EqualityFn<unknown>,
    ) =>
      useStorePath(
        resolve(c as unknown as StoreCore<T, true>) as unknown as StoreCore<
          Record<string, unknown>,
          boolean
        >,
        p,
        tracked,
        sel,
        eq,
      ),
    computed:
      (
        getCore: () => StoreCore<Record<string, unknown>, boolean>,
        read: (
          c: StoreCore<Record<string, unknown>, boolean>,
          s: Record<string, unknown>,
        ) => Record<string, unknown>,
        k: string,
      ) =>
      () => {
        const c = resolve(getCore() as unknown as StoreCore<T, true>) as unknown as StoreCore<
          Record<string, unknown>,
          boolean
        >;
        return useStoreSelected(c, (s) => read(c, s)[k]);
      },
  });

  function wrap(
    v: VanillaStore<T, true>,
    resolve: () => StoreCore<T, boolean>,
    isRoot: boolean,
  ): StaetStore<T, true> {
    const core = v[SUBSTORE_SYMBOL].core as unknown as StoreCore<T, boolean>;
    let eff: Record<string, unknown> | undefined;

    if (!isRoot) {
      for (const [s, k] of compDefs) {
        (v.computed as (sel: (state: T) => object, keys?: Array<string>) => unknown)(s, k);
      }
    }

    const proxy = new Proxy(v as unknown as Record<PropertyKey, unknown>, {
      get(target, prop, receiver) {
        if (prop === "use") {
          return (sel?: (s: T) => unknown, eq?: EqualityFn<unknown>) =>
            useStoreRoot(resolve(), tracked, sel, eq);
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
        if (prop === "computed") {
          return <C extends object>(sel: (state: T) => C) => {
            const keys = Object.keys(sel(core.get()));
            if (isRoot) {
              compDefs.push([sel, keys]);
            }
            (v.computed as (s: (state: T) => C, k?: Array<string>) => unknown)(sel, keys);
            return proxy;
          };
        }
        if (prop === "effects") {
          return (
            eff ??
            (<E extends object>(fn: (s: StaetStore<T, true>) => E) => {
              if (isRoot) {
                effDefs.push(fn as (s: StaetStore<T, true>) => object);
              }
              eff = fn(proxy as unknown as StaetStore<T, true>) as Record<string, unknown>;
              v.effects(() => eff as E);
              return proxy;
            })
          );
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    if (!isRoot) {
      for (const fn of effDefs) {
        eff = fn(proxy as unknown as StaetStore<T, true>) as Record<string, unknown>;
        v.effects(() => eff as object);
      }
    }

    return proxy as unknown as StaetStore<T, true>;
  }

  const rootV = createStore(creator, config, makeHooks(getActiveCore));
  const rootCore = rootV[SUBSTORE_SYMBOL].core as unknown as StoreCore<T, true>;
  const root = wrap(rootV, () => getActiveCore(rootCore), true);

  function Provider(props: StaetProviderProps<T>) {
    const [scoped] = useState(() => {
      const sv = createStore(
        creator,
        { ...config, scopeKey: props.scopeKey, isolateSubstores: true },
        makeHooks((c) => c as unknown as StoreCore<T, boolean>),
      );
      const sc = sv[SUBSTORE_SYMBOL].core as unknown as StoreCore<T, boolean>;
      if (props.initialValue) {
        sc.set(props.initialValue as never, "provider:init");
      }
      return wrap(sv, () => sc, false);
    });

    useEffect(() => {
      if (props.value) {
        scoped.set(props.value as never, "provider:value");
      }
    }, [props.value, scoped]);

    useEffect(() => scoped.mount(), [scoped]);

    return createElement(StoreContext.Provider, { value: scoped }, props.children);
  }

  return root;
}

staet.ref = ref;
staet.batch = batch;
