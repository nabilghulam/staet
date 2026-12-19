import { createAccessorNode, type AccessorHooks } from "./accessors";
import { createSidecarRef, isRefDescriptor, ref } from "./refs";
import { shallowEqual } from "./shallow";
import { createStoreCore } from "./store-core";
import {
  SUBSTORE_SYMBOL,
  type NestedVanillaAccessors,
  type StateCreator,
  type StoreConfig,
  type StoreCore,
  type StorePlugin,
  type SubstoreDescriptor,
  type Unsubscribe,
} from "./types";

function isSubstore(value: unknown): value is { [SUBSTORE_SYMBOL]: SubstoreDescriptor } {
  return typeof value === "object" && value !== null && SUBSTORE_SYMBOL in value;
}

export function definePlugin<T extends object, Ext extends object = Record<never, never>>(
  plugin: StorePlugin<T, Ext>,
): StorePlugin<T, Ext> {
  return plugin;
}

export interface VanillaStoreBase<T extends object, Mutative extends boolean = true> {
  readonly id: string;
  readonly [SUBSTORE_SYMBOL]: SubstoreDescriptor;
  get: () => T;
  set: StoreCore<T, Mutative>["set"];
  subscribe: StoreCore<T, Mutative>["subscribe"];
  reset: () => void;
  destroy: () => void;
  mount: () => Unsubscribe;
  batch: StoreCore<T, Mutative>["batch"];
  computed: <C extends object>(
    selector: (state: T) => C,
  ) => VanillaStoreBase<T, Mutative> &
    NestedVanillaAccessors<T, Mutative> & {
      readonly [K in keyof C]: {
        get: () => C[K];
        subscribe: (listener: (value: C[K], prev: C[K]) => void) => Unsubscribe;
      };
    };
  effects: <E extends object>(
    this: ThisType<unknown>,
    factory: (store: VanillaStore<T, Mutative>) => E,
  ) => VanillaStore<T, Mutative> & { readonly effects: E };
}

export type VanillaStore<T extends object, Mutative extends boolean = true> = VanillaStoreBase<
  T,
  Mutative
> &
  NestedVanillaAccessors<T, Mutative>;

export function createStore<T extends object>(
  creator: StateCreator<T, true>,
  config?: StoreConfig<T>,
  accessorHooks?: AccessorHooks,
): VanillaStore<T, true> {
  const coreHolder: { current?: StoreCore<T, true> } = {};
  const pendingMounts = new Set<() => void | Unsubscribe>();
  const pendingDestroys = new Set<() => void>();
  const reg = <H extends () => unknown>(
    p: Set<H>,
    b: (c: StoreCore<T, true>, h: H) => Unsubscribe,
    h: H,
  ): Unsubscribe => (coreHolder.current ? b(coreHolder.current, h) : (p.add(h), () => p.delete(h)));
  const ctx = {
    set: (u: Parameters<StoreCore<T, true>["set"]>[0], a?: string) => coreHolder.current?.set(u, a),
    get: (): T => coreHolder.current?.get() ?? ({} as T),
    ref,
    onMount: (h: () => void | Unsubscribe) => reg(pendingMounts, (c, f) => c.onMount(f), h),
    onDestroy: (h: () => void) => reg(pendingDestroys, (c, f) => c.onDestroy(f), h),
  };

  const rawInitial = creator(ctx);
  const cleanInitial: Record<string, unknown> = {};
  const pendingRefs = new Map<string, unknown>();
  const substores = new Map<string, SubstoreDescriptor>();
  const ownedChildCores: Array<StoreCore<Record<string, unknown>, boolean>> = [];

  for (const [key, value] of Object.entries(rawInitial)) {
    if (isRefDescriptor(value)) {
      pendingRefs.set(key, value.initialValue);
    } else if (isSubstore(value)) {
      const desc = value[SUBSTORE_SYMBOL];
      if (config?.isolateSubstores) {
        const isolated = createStore(desc.creator, {
          ...desc.config,
          isolateSubstores: true,
        });
        const isolatedDesc = isolated[SUBSTORE_SYMBOL];
        substores.set(key, isolatedDesc);
        ownedChildCores.push(isolatedDesc.core);
        cleanInitial[key] = isolatedDesc.core.get();
      } else {
        substores.set(key, desc);
        cleanInitial[key] = desc.core.get();
      }
    } else {
      cleanInitial[key] = value;
    }
  }

  const core = createStoreCore<T, true>(cleanInitial as T, {
    id: config?.id,
    mutative: config?.mutative as true | undefined,
  });
  coreHolder.current = core;

  for (const [key, initVal] of pendingRefs) {
    core.setRef(key, createSidecarRef(initVal));
  }
  for (const setup of pendingMounts) {
    core.onMount(setup);
  }
  for (const hook of pendingDestroys) {
    core.onDestroy(hook);
  }

  // Wire bidirectional Substore sync without Proxy wrapping
  for (const [k, cd] of substores) {
    let syncing = false;
    const guard = (fn: () => void) => {
      if (!syncing) {
        syncing = true;
        try {
          fn();
        } finally {
          syncing = false;
        }
      }
    };
    const uc = cd.core.subscribe((cn) =>
      guard(() => {
        const pr = core.getRawState() as Record<string, unknown>;
        if (!Object.is(pr[k], cn)) {
          core.setRaw({ ...pr, [k]: cn } as T, `substore:${k}`);
        }
      }),
    );
    const up = core.subscribe((pn) => {
      const ns = (pn as Record<string, unknown>)[k];
      if (typeof ns === "object" && ns && !Object.is(cd.core.getRawState(), ns)) {
        guard(() => cd.core.setRaw(ns as Record<string, unknown>, `parent:${k}`));
      }
    });
    core.onDestroy(() => (uc(), up()));
  }
  for (const cc of ownedChildCores) {
    core.onDestroy(cc.destroy);
  }

  const extensions: Record<PropertyKey, unknown> = {};
  if (config?.plugins) {
    const pluginCtx = {
      id: core.id,
      scopeKey: config?.scopeKey,
      core: core as unknown as StoreCore<T, boolean>,
      get: core.get,
      set: core.set as unknown as (updater: never, actionName?: string) => void,
      subscribe: core.subscribe,
      onBeforeSet: core.onBeforeSet,
      onAfterSet: core.onAfterSet,
      onMount: core.onMount,
      onDestroy: core.onDestroy,
    };
    for (const plugin of config.plugins) {
      const ext = plugin.setup(pluginCtx as never);
      if (ext && typeof ext === "object") {
        Object.assign(extensions, ext);
      }
    }
  }

  const descriptor: SubstoreDescriptor = {
    creator: creator as unknown as StateCreator<Record<string, unknown>, boolean>,
    config: (config ?? {}) as unknown as StoreConfig<Record<string, unknown>>,
    core: core as unknown as StoreCore<Record<string, unknown>, boolean>,
  };

  const accessorCache = new Map<string, Record<PropertyKey, unknown>>();
  const computedProps = new Map<string, Record<PropertyKey, unknown>>();
  let effectsObj: Record<string, unknown> | undefined;

  const base: Record<PropertyKey, unknown> = {
    id: core.id,
    [SUBSTORE_SYMBOL]: descriptor,
    get: core.get,
    set: core.set,
    subscribe: core.subscribe,
    reset: core.reset,
    mount: core.mount,
    destroy: core.destroy,
    batch: core.batch,
    ...extensions,
  };

  const storeProxy = new Proxy(base, {
    get(target, prop, receiver) {
      if (prop === "effects" && effectsObj !== undefined) {
        return effectsObj;
      }
      if (prop in target || typeof prop === "symbol") {
        return Reflect.get(target, prop, receiver);
      }
      const computed = computedProps.get(prop);
      if (computed) {
        return computed;
      }
      const refBox = core.getRef(prop);
      if (refBox) {
        return refBox;
      }
      const value = (core.getRawState() as Record<PropertyKey, unknown>)[prop];
      if (typeof value === "function") {
        return value;
      }
      let accessor = accessorCache.get(prop);
      if (!accessor) {
        accessor = createAccessorNode(
          core as unknown as StoreCore<Record<string, unknown>, boolean>,
          [prop],
          accessorHooks,
        );
        accessorCache.set(prop, accessor);
      }
      return accessor;
    },
  });

  base.computed = <C extends object>(sel: (state: T) => C, keys?: Array<string>) => {
    const cache = new WeakMap<object, [T, C]>();
    const read = (c: StoreCore<T, boolean>, cur: T): C => {
      const hit = cache.get(c);
      if (hit && Object.is(hit[0], cur)) {
        return hit[1];
      }
      const n = sel(cur);
      const r = hit && shallowEqual(hit[1], n) ? hit[1] : n;
      cache.set(c, [cur, r]);
      return r;
    };
    const coreB = core as unknown as StoreCore<T, boolean>;
    const ev = () => read(coreB, core.get()) as Record<string, unknown>;
    const useComp = accessorHooks?.computed;
    for (const k of keys ?? Object.keys(ev())) {
      const entry: Record<string, unknown> = {
        get: () => ev()[k],
        subscribe: (l: (v: unknown, p: unknown) => void) => {
          let prev = ev()[k];
          return core.subscribe(() => {
            const next = ev()[k];
            if (!Object.is(prev, next)) {
              l(next, prev);
              prev = next;
            }
          });
        },
      };
      if (useComp) {
        entry.use = useComp(
          () => coreB as unknown as StoreCore<Record<string, unknown>, boolean>,
          read as unknown as (
            c: StoreCore<Record<string, unknown>, boolean>,
            s: Record<string, unknown>,
          ) => Record<string, unknown>,
          k,
        );
      }
      computedProps.set(k, entry);
    }
    return storeProxy;
  };

  base.effects = <E extends object>(factory: (store: VanillaStore<T, true>) => E) => {
    effectsObj = factory(storeProxy as unknown as VanillaStore<T, true>) as Record<string, unknown>;
    return storeProxy;
  };

  return storeProxy as unknown as VanillaStore<T, true>;
}
