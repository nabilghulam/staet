import type {
  EqualityFn,
  RefDescriptor,
  SidecarRef,
  StoreConfig,
  StoreCore,
  StorePlugin,
  SubstoreDescriptor,
  SUBSTORE_SYMBOL,
  Unsubscribe,
  UnwrapState,
  ValueUpdater,
} from "@staet/core";
import type { Context, FC, ReactNode } from "react";

export type UnionToIntersection<U> = (U extends unknown ? (k: U) => void : never) extends (
  k: infer I,
) => void
  ? I
  : never;

// oxlint-disable-next-line typescript/no-explicit-any -- plugin extension variance requires any
export type InferPluginExtensions<Plugins extends ReadonlyArray<StorePlugin<any, any>>> =
  Plugins extends readonly []
    ? Record<never, never>
    : UnionToIntersection<
        {
          // oxlint-disable-next-line typescript/no-explicit-any -- plugin extension variance requires any
          [K in keyof Plugins]: Plugins[K] extends StorePlugin<any, infer Ext> ? Ext : never;
        }[number]
      >;

export interface StaetConfig<T extends object = object> extends StoreConfig<T> {
  tracked?: boolean;
  provider?: boolean;
}

export interface StaetPersistHandle<T> {
  hasHydrated: () => boolean;
  isHydrating: () => boolean;
  onHydrated: (listener: (state: T) => void) => Unsubscribe;
  rehydrate: () => Promise<void>;
  clearStorage: () => Promise<void>;
}

export interface StaetHistoryHandle<Snapshot = unknown> {
  undo: (steps?: number) => void;
  redo: (steps?: number) => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  clear: () => void;
  pause: () => void;
  resume: () => void;
  isPaused: () => boolean;
  getPast: () => ReadonlyArray<Snapshot>;
  getFuture: () => ReadonlyArray<Snapshot>;
}

export interface StaetProviderProps<T extends object> {
  children?: ReactNode;
  initialValue?: Partial<UnwrapState<T>>;
  value?: Partial<UnwrapState<T>>;
  scopeKey?: string;
}

export interface StaetAccessor<V, Mutative extends boolean = true> {
  use: {
    (): V;
    <Selected>(selector: (value: V) => Selected, equalityFn?: EqualityFn<Selected>): Selected;
  };
  get: () => V;
  set: (updater: ValueUpdater<V, Mutative>) => void;
  subscribe: (listener: (value: V, prev: V) => void) => Unsubscribe;
}

export type NestedStaetAccessors<T, Mutative extends boolean = true> = {
  [K in keyof T]: T[K] extends RefDescriptor<infer R>
    ? SidecarRef<R>
    : T[K] extends (...args: Array<never>) => unknown
      ? T[K]
      : T[K] extends { readonly [SUBSTORE_SYMBOL]: SubstoreDescriptor; get: () => infer S }
        ? StaetAccessor<S, Mutative> & NestedStaetAccessors<S, Mutative>
        : T[K] extends ReadonlyArray<unknown> | Map<unknown, unknown> | Set<unknown> | Date | RegExp
          ? StaetAccessor<T[K], Mutative>
          : T[K] extends object
            ? StaetAccessor<T[K], Mutative> & NestedStaetAccessors<T[K], Mutative>
            : StaetAccessor<T[K], Mutative>;
};

export interface StaetUseHook<T> {
  (): T;
  <Selected>(selector: (state: T) => Selected, equalityFn?: EqualityFn<Selected>): Selected;
}

export interface StaetStoreBase<T extends object, Mutative extends boolean = true> {
  readonly id: string;
  readonly [SUBSTORE_SYMBOL]: SubstoreDescriptor;
  readonly persist?: StaetPersistHandle<T>;
  readonly history?: StaetHistoryHandle<Partial<T>>;
  use: StaetUseHook<UnwrapState<T>>;
  get: () => UnwrapState<T>;
  set: StoreCore<T, Mutative>["set"];
  subscribe: StoreCore<T, Mutative>["subscribe"];
  reset: () => void;
  mount: () => Unsubscribe;
  destroy: () => void;
  batch: StoreCore<T, Mutative>["batch"];
  useStore: <This>(this: This) => This;
  Provider: FC<StaetProviderProps<T>>;
  Context: Context<StaetStore<T, Mutative> | null>;
  computed: <This, C extends object>(
    this: This,
    selector: (state: UnwrapState<T>) => C,
  ) => This & {
    readonly [K in keyof C]: {
      use: () => C[K];
      get: () => C[K];
      subscribe: (listener: (value: C[K], prev: C[K]) => void) => Unsubscribe;
    };
  };
  effects: <This, E extends object>(
    this: This,
    factory: (store: This) => E,
  ) => This & { readonly effects: E };
}

export type StaetStore<T extends object, Mutative extends boolean = true> = StaetStoreBase<
  T,
  Mutative
> &
  NestedStaetAccessors<T, Mutative>;
