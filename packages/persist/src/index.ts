/**
 * @module
 * Opt-in persistence plugin for `staet` supporting key-value storage, typed DB/API adapters, and imperative sync.
 */

export { extendedCodec, jsonCodec, type PersistCodec } from "./codec";
export type { StandardSchemaIssue, StandardSchemaV1 } from "./helpers";
export {
  persist,
  type ImperativePersistContext,
  type ImperativePersistHandler,
  type KeyValuePersistOptions,
  type PersistApi,
  type PersistExtension,
  type PersistOptions,
  type TypedAdapterPersistOptions,
} from "./persist";
export { sanitizeHydrated } from "./sanitize";
export {
  createJSONStorage,
  createLocalStorage,
  createMemoryStorage,
  createSessionStorage,
  type StateStorage,
  type StorageSource,
} from "./storage";
