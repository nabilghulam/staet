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

function makeStaetHooks<T extends object>(
  tracked: boolean,
  resolve: (c: StoreCore<T, true>) => StoreCore<T, boolean>,
) {
  return {
    use: (
      c: StoreCore<Record<string, unknown>, boolean>,
      p: ReadonlyArray<string>,
      sel?: (v: unknown) => unknown,
      eq?: EqualityFn<unknown>,
    ) =>
      useStorePath(
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- makeHooks erases T to Record<string, unknown>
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
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- makeHooks erases T to Record<string, unknown>
        const c = resolve(getCore() as unknown as StoreCore<T, true>) as unknown as StoreCore<
          Record<string, unknown>,
          boolean
        >;
        return useStoreSelected(c, (s) => read(c, s)[k]);
      },
  };
}

interface WrapStaetOptions<T extends object> {
  v: VanillaStore<T, true>;
  resolve: () => StoreCore<T, boolean>;
  isRoot: boolean;
  tracked: boolean;
  useProviderContext: boolean;
  StoreContext: React.Context<StaetStore<T, true> | null>;
  Provider: (props: StaetProviderProps<T>) => React.ReactElement;
  compDefs: Array<[(state: T) => object, Array<string>]>;
  effDefs: Array<(store: StaetStore<T, true>) => object>;
}

function wrapStaetStore<T extends object>(opts: WrapStaetOptions<T>): StaetStore<T, true> {
  const {
    v,
    resolve,
    isRoot,
    tracked,
    useProviderContext,
    StoreContext,
    Provider,
    compDefs,
    effDefs,
  } = opts;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- StoreCore<T, true> widens to StoreCore<T, boolean>
  const core = v[SUBSTORE_SYMBOL].core as unknown as StoreCore<T, boolean>;
  let eff: Record<string, unknown> | undefined;

  if (!isRoot) {
    for (const [s, k] of compDefs) {
      (v.computed as (sel: (state: T) => object, keys?: Array<string>) => unknown)(s, k);
    }
  }

  const proxy = new Proxy(v, {
    get(target, prop, receiver) {
      if (prop === "use") {
        return (sel?: (s: T) => unknown, eq?: EqualityFn<unknown>) =>
          useStoreRoot(resolve(), tracked, sel, eq);
      }
      if (prop === "useStore") {
        // oxlint-disable-next-line react-hooks/rules-of-hooks -- useProviderContext is a static store config flag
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
              effDefs.push(fn);
            }
            // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- proxy implements StaetStore<T, true>
            const effResult = fn(proxy as unknown as StaetStore<T, true>);
            eff = Object.fromEntries(Object.entries(effResult));
            // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- effResult has type E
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
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- proxy implements StaetStore<T, true>
      eff = Object.fromEntries(Object.entries(fn(proxy as unknown as StaetStore<T, true>)));
      v.effects(() => eff ?? {});
    }
  }

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- proxy implements StaetStore<T, true>
  return proxy as unknown as StaetStore<T, true>;
}

export function staet<T extends object>(
  creator: StateCreator<T, true>,
  config?: StaetConfig<T>,
): StaetStore<T, true> {
  const tracked = config?.tracked ?? true;
  const useProviderContext = config?.provider ?? false;
  const StoreContext = createContext<StaetStore<T, true> | null>(null);
  const compDefs: Array<[(state: T) => object, Array<string>]> = [];
  const effDefs: Array<(store: StaetStore<T, true>) => object> = [];

  const useActiveCore = (fb: StoreCore<T, true>): StoreCore<T, boolean> => {
    const sc = useContext(StoreContext);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- StoreCore<T, true> widens to StoreCore<T, boolean>
    return (useProviderContext && sc ? sc[SUBSTORE_SYMBOL].core : fb) as unknown as StoreCore<
      T,
      boolean
    >;
  };

  function Provider(props: StaetProviderProps<T>): React.ReactElement {
    const [scoped] = useState<StaetStore<T, true>>(() => {
      const sv = createStore(
        creator,
        { ...config, scopeKey: props.scopeKey, isolateSubstores: true },
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- StoreCore<T, true> widens to StoreCore<T, boolean>
        makeStaetHooks<T>(tracked, (c) => c as unknown as StoreCore<T, boolean>),
      );
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- StoreCore<T, true> widens to StoreCore<T, boolean>
      const sc = sv[SUBSTORE_SYMBOL].core as unknown as StoreCore<T, boolean>;
      if (props.initialValue) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Partial<UnwrapState<T>> assignable to set
        sc.set(props.initialValue as never, "provider:init");
      }
      return wrapStaetStore({
        v: sv,
        resolve: () => sc,
        isRoot: false,
        tracked,
        useProviderContext,
        StoreContext,
        Provider,
        compDefs,
        effDefs,
      });
    });

    useEffect(() => {
      if (props.value) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Partial<UnwrapState<T>> assignable to set
        scoped.set(props.value as never, "provider:value");
      }
    }, [props.value, scoped]);

    useEffect(() => scoped.mount(), [scoped]);

    return createElement(StoreContext.Provider, { value: scoped }, props.children);
  }

  const rootV = createStore(creator, config, makeStaetHooks<T>(tracked, useActiveCore));
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SUBSTORE_SYMBOL core has type StoreCore<T, true>
  const rootCore = rootV[SUBSTORE_SYMBOL].core as unknown as StoreCore<T, true>;
  const useRootCore = () => useActiveCore(rootCore);
  return wrapStaetStore({
    v: rootV,
    resolve: useRootCore,
    isRoot: true,
    tracked,
    useProviderContext,
    StoreContext,
    Provider,
    compDefs,
    effDefs,
  });
}

staet.ref = ref;
staet.batch = batch;
