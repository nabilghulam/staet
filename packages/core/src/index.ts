/**
 * @module
 * Zero-React reactive store engine with lazy accessors, substores, sidecar refs, and plugins.
 */

export { createAccessorNode, readPath, setPathValue, type AccessorHooks } from "./accessors";
export { batch } from "./batch";
export {
  createStore,
  definePlugin,
  type VanillaStore,
  type VanillaStoreBase,
} from "./create-store";
export { createSidecarRef, isRefDescriptor, ref } from "./refs";
export { shallowEqual } from "./shallow";
export { createStoreCore } from "./store-core";
export {
  REF_SYMBOL,
  SUBSTORE_SYMBOL,
  type AfterSetHook,
  type BeforeSetHook,
  type CreatorContext,
  type EqualityFn,
  type NestedVanillaAccessors,
  type PluginContext,
  type RefDescriptor,
  type SidecarRef,
  type StateCreator,
  type StateListener,
  type StateUpdater,
  type StoreConfig,
  type StoreCore,
  type StorePlugin,
  type StoreSubscribe,
  type SubscribeOptions,
  type SubstoreDescriptor,
  type Unsubscribe,
  type UnwrapState,
  type UnwrapSubstore,
  type ValueUpdater,
  type VanillaAccessor,
} from "./types";
