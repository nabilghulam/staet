import type { Draft, RawReturnBox } from "@staet/mutative";

export const REF_SYMBOL: unique symbol = Symbol.for("@staet/core/ref");
export const SUBSTORE_SYMBOL: unique symbol = Symbol.for("@staet/core/substore");

export type EqualityFn<T> = (a: T, b: T) => boolean;
export type StateListener<T> = (state: T, prevState: T) => void;
export type Unsubscribe = () => void;

export interface SubscribeOptions<Selected> {
  equalityFn?: EqualityFn<Selected>;
  fireImmediately?: boolean;
}

export interface StoreSubscribe<T> {
  (listener: StateListener<T>, options?: { fireImmediately?: boolean }): Unsubscribe;
  <Selected>(
    selector: (state: T) => Selected,
    listener: (value: Selected, prev: Selected) => void,
    options?: SubscribeOptions<Selected>,
  ): Unsubscribe;
}

export interface RefDescriptor<T> {
  readonly [REF_SYMBOL]: true;
  readonly initialValue: T;
}

export interface SidecarRef<T> {
  current: T;
  get: () => T;
  set: (value: T) => void;
}

export type StateUpdater<T, Mutative extends boolean = true> =
  | Partial<T>
  | (Mutative extends true
      ? (draft: Draft<T>) => void | Partial<T> | T | RawReturnBox<T>
      : (state: T) => Partial<T> | T);

export type ValueUpdater<V, Mutative extends boolean = true> =
  | V
  | (Mutative extends true
      ? (draft: Draft<V>) => void | V | Draft<V> | RawReturnBox<V>
      : (prev: V) => V);

export interface StoreCore<T extends object, Mutative extends boolean = true> {
  readonly id: string;
  readonly mutative: boolean;
  get: () => T;
  getRawState: () => T;
  getInitialState: () => T;
  set: (updater: StateUpdater<T, Mutative>, actionName?: string) => void;
  setRaw: (nextState: T, actionName?: string, silent?: boolean) => void;
  subscribe: StoreSubscribe<T>;
  reset: () => void;
  destroy: () => void;
  mount: () => Unsubscribe;
  batch: <R>(fn: () => R) => R;
  onBeforeSet: (hook: BeforeSetHook<T>) => Unsubscribe;
  onAfterSet: (hook: AfterSetHook<T>) => Unsubscribe;
  onMount: (setup: () => void | Unsubscribe) => Unsubscribe;
  onDestroy: (hook: () => void) => Unsubscribe;
  getRef: <V>(key: PropertyKey) => SidecarRef<V> | undefined;
  setRef: <V>(key: PropertyKey, refBox: SidecarRef<V>) => void;
}

export type BeforeSetHook<T> = (nextState: T, prevState: T, actionName?: string) => T | void;
export type AfterSetHook<T> = (state: T, prevState: T, actionName?: string) => void;

export interface PluginContext<T extends object> {
  readonly id: string;
  readonly scopeKey?: string;
  readonly core: StoreCore<T, boolean>;
  get: () => T;
  set: (updater: StateUpdater<T, boolean>, actionName?: string) => void;
  subscribe: StoreSubscribe<T>;
  onBeforeSet: (hook: BeforeSetHook<T>) => Unsubscribe;
  onAfterSet: (hook: AfterSetHook<T>) => Unsubscribe;
  onMount: (setup: () => void | Unsubscribe) => Unsubscribe;
  onDestroy: (hook: () => void) => Unsubscribe;
}

export interface StorePlugin<T extends object = object, Ext extends object = Record<never, never>> {
  readonly name: string;
  setup: (ctx: PluginContext<T>) => Ext | void;
}

export interface StoreConfig<T extends object = object> {
  id?: string;
  scopeKey?: string;
  mutative?: boolean;
  // oxlint-disable-next-line typescript/no-explicit-any -- plugin extension variance requires any
  plugins?: ReadonlyArray<StorePlugin<NoInfer<T>, any>>;
  isolateSubstores?: boolean;
}

export interface CreatorContext<T extends object, Mutative extends boolean = true> {
  set: (updater: StateUpdater<T, Mutative>, actionName?: string) => void;
  get: () => T;
  ref: <V>(initialValue: V) => RefDescriptor<V>;
  onMount: (setup: () => void | Unsubscribe) => Unsubscribe;
  onDestroy: (hook: () => void) => Unsubscribe;
}

export type StateCreator<T extends object, Mutative extends boolean = true> = (
  ctx: CreatorContext<NoInfer<T>, Mutative>,
) => T;

export interface VanillaAccessor<V, Mutative extends boolean = true> {
  get: () => V;
  set: (updater: ValueUpdater<V, Mutative>) => void;
  subscribe: (listener: (value: V, prev: V) => void) => Unsubscribe;
}

export type UnwrapSubstore<V> = V extends {
  readonly [SUBSTORE_SYMBOL]: SubstoreDescriptor;
  get: () => infer S;
}
  ? S
  : V;

export type UnwrapState<T> = {
  [K in keyof T]: T[K] extends RefDescriptor<infer R> ? SidecarRef<R> : UnwrapSubstore<T[K]>;
};

export type NestedVanillaAccessors<T, Mutative extends boolean = true> = {
  [K in keyof T]: T[K] extends RefDescriptor<infer R>
    ? SidecarRef<R>
    : T[K] extends (...args: Array<never>) => unknown
      ? T[K]
      : T[K] extends { readonly [SUBSTORE_SYMBOL]: SubstoreDescriptor; get: () => infer S }
        ? VanillaAccessor<S, Mutative> & NestedVanillaAccessors<S, Mutative>
        : T[K] extends Record<string, unknown>
          ? VanillaAccessor<T[K], Mutative> & NestedVanillaAccessors<T[K], Mutative>
          : VanillaAccessor<T[K], Mutative>;
};

export interface SubstoreDescriptor {
  readonly creator: StateCreator<Record<string, unknown>, boolean>;
  readonly config: StoreConfig<Record<string, unknown>>;
  readonly core: StoreCore<Record<string, unknown>, boolean>;
}
