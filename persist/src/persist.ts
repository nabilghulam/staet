import {
  definePlugin,
  type PluginContext,
  type StateListener,
  type StorePlugin,
  type Unsubscribe,
} from "@staet/core";
import { jsonCodec, type PersistCodec } from "./codec";
import {
  createCrossTabSync,
  validateWithSchema,
  type CrossTabSync,
  type StandardSchemaV1,
} from "./helpers";
import { sanitizeHydrated } from "./sanitize";
import { createLocalStorage, type StateStorage, type StorageSource } from "./storage";

export interface PersistApi<T> {
  hasHydrated: () => boolean;
  isHydrating: () => boolean;
  onHydrated: (listener: (state: T) => void) => Unsubscribe;
  rehydrate: () => Promise<void>;
  clearStorage: () => Promise<void>;
}

export interface PersistExtension<T> {
  readonly persist: PersistApi<T>;
}

interface PersistCommonOptions<T extends object> {
  partialize?: (state: T) => Partial<T>;
  version?: number;
  migrate?: (persistedState: unknown, version: number) => Partial<T> | Promise<Partial<T>>;
  merge?: (persistedState: Partial<T>, currentState: T) => T;
  skipHydration?: boolean;
  onHydrated?: (state: T) => void;
  onError?: (error: unknown) => void;
  debounce?: number;
  schema?: StandardSchemaV1<unknown, Partial<T>>;
  clearOnError?: boolean;
}

export interface KeyValuePersistOptions<T extends object> extends PersistCommonOptions<T> {
  name: string;
  storage?: StorageSource;
  codec?: PersistCodec;
  crossTab?: boolean;
}

export interface TypedAdapterPersistOptions<T extends object> extends PersistCommonOptions<T> {
  get: () => Partial<T> | null | undefined | Promise<Partial<T> | null | undefined>;
  set: (value: Partial<T>, prev: Partial<T>) => void | Promise<void>;
  remove?: () => void | Promise<void>;
}

export interface ImperativePersistContext<T extends object> {
  get: () => T;
  set: PluginContext<T>["set"];
  hydrate: (partial: Partial<T>) => void;
  subscribe: (listener: StateListener<T>) => Unsubscribe;
}

export type ImperativePersistHandler<T extends object> = (
  ctx: ImperativePersistContext<T>,
) => void | Unsubscribe;

export type PersistOptions<T extends object> =
  | KeyValuePersistOptions<T>
  | TypedAdapterPersistOptions<T>
  | ImperativePersistHandler<T>;

function isThenable<T>(value: unknown): value is PromiseLike<T> {
  return (
    typeof value === "object" &&
    value !== null &&
    "then" in value &&
    typeof value.then === "function"
  );
}

function stripFunctions<T extends object>(state: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(state)) {
    if (typeof value !== "function") {
      out[key] = value;
    }
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- filtered own entries of T form Partial<T>
  return out as Partial<T>;
}

function parseStoredPayload(
  raw: string,
  codec: PersistCodec,
): { state: unknown; version: number } | null {
  const parsed: unknown = codec.deserialize(raw);
  if (typeof parsed !== "object" || parsed === null || !("state" in parsed)) {
    return null;
  }
  const version = "version" in parsed && typeof parsed.version === "number" ? parsed.version : 0;
  return { state: parsed.state, version };
}

const activeKeys = new Set<string>();

function trackKey(key: string): () => void {
  if (
    activeKeys.has(key) &&
    typeof process !== "undefined" &&
    process.env?.NODE_ENV !== "production"
  ) {
    console.warn(`[@staet/persist] duplicate key "${key}"`);
  }
  activeKeys.add(key);
  return () => activeKeys.delete(key);
}

export function persist<T extends object>(
  options: PersistOptions<T>,
): StorePlugin<T, PersistExtension<T>> {
  return definePlugin<T, PersistExtension<T>>({
    name: "persist",
    setup(ctx) {
      let hydrated = false;
      let hydrating = false;
      let suppressingWrite = false;
      const hydrationListeners = new Set<(state: T) => void>();

      const markHydrated = () => {
        hydrating = false;
        hydrated = true;
        const current = ctx.get();
        for (const listener of hydrationListeners) {
          listener(current);
        }
      };

      if (typeof options === "function") {
        const hydrate = (partial: Partial<T>) => {
          suppressingWrite = true;
          try {
            const clean = sanitizeHydrated(partial);
            ctx.core.setRaw({ ...ctx.core.getRawState(), ...clean }, "persist:hydrate");
          } finally {
            suppressingWrite = false;
          }
          markHydrated();
        };

        const cleanup = options({
          get: ctx.get,
          set: ctx.set,
          hydrate,
          subscribe: (listener) =>
            ctx.subscribe((next, prev) => {
              if (!suppressingWrite) {
                listener(next, prev);
              }
            }),
        });

        if (typeof cleanup === "function") {
          ctx.onDestroy(cleanup);
        }

        return {
          persist: {
            hasHydrated: () => hydrated,
            isHydrating: () => hydrating,
            onHydrated: (listener) => {
              if (hydrated) {
                listener(ctx.get());
              }
              hydrationListeners.add(listener);
              return () => {
                hydrationListeners.delete(listener);
              };
            },
            rehydrate: async () => {
              /* managed by imperative handler */
            },
            clearStorage: async () => {
              /* managed by imperative handler */
            },
          },
        };
      }

      const version = options.version ?? 0;
      const partialize = options.partialize ?? stripFunctions;
      const merge =
        options.merge ?? ((persisted: Partial<T>, current: T) => ({ ...current, ...persisted }));
      if (options.onHydrated) {
        hydrationListeners.add(options.onHydrated);
      }

      const isTypedAdapter = "get" in options && "set" in options;
      const storageKey = isTypedAdapter
        ? ""
        : ctx.scopeKey
          ? `${options.name}:${ctx.scopeKey}`
          : options.name;
      const codec = isTypedAdapter ? jsonCodec : (options.codec ?? jsonCodec);
      let resolvedStorage: StateStorage | undefined;
      let crossTabSync: CrossTabSync | undefined;

      const getStorage = async (): Promise<StateStorage> => {
        if (resolvedStorage) {
          return resolvedStorage;
        }
        const source = "storage" in options ? options.storage : undefined;
        resolvedStorage =
          typeof source === "function" ? await source() : (source ?? createLocalStorage());
        return resolvedStorage;
      };

      const clearStorage = async (): Promise<void> => {
        try {
          if (isTypedAdapter) {
            await options.remove?.();
          } else {
            const storage = await getStorage();
            await storage.removeItem(storageKey);
          }
        } catch (error) {
          options.onError?.(error);
        }
      };

      const applyHydratedPayload = async (rawPayload: unknown, storedVersion: number) => {
        const sanitized = sanitizeHydrated(rawPayload);
        const migrated: unknown =
          options.migrate && storedVersion !== version
            ? await options.migrate(sanitized, storedVersion)
            : sanitized;
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- migrated payload is Partial<T>
        let nextPartial = migrated as Partial<T>;
        if (options.schema) {
          const checked = await validateWithSchema(options.schema, migrated);
          if (!checked.ok) {
            options.onError?.(checked.error);
            if (options.clearOnError) {
              await clearStorage();
            }
            return;
          }
          nextPartial = checked.value;
        }
        suppressingWrite = true;
        try {
          const merged = merge(nextPartial, ctx.core.getRawState());
          ctx.core.setRaw(merged, "persist:hydrate");
        } finally {
          suppressingWrite = false;
        }
      };

      const rehydrate = async (): Promise<void> => {
        hydrating = true;
        try {
          if (isTypedAdapter) {
            const data = await options.get();
            if (data != null) {
              await applyHydratedPayload(data, version);
            }
          } else {
            const storage = await getStorage();
            const raw = storage.getItem(storageKey);
            const str = isThenable<string | null>(raw) ? await raw : raw;
            if (typeof str === "string") {
              const parsed = parseStoredPayload(str, codec);
              if (parsed) {
                await applyHydratedPayload(parsed.state, parsed.version);
              }
            }
          }
          markHydrated();
        } catch (error) {
          hydrating = false;
          options.onError?.(error);
        }
      };

      let debounceTimer: ReturnType<typeof setTimeout> | undefined;
      let lastPersisted = partialize(ctx.core.getRawState());

      const writeState = (next: T): void => {
        const nextSlice = partialize(next);
        const prevSlice = lastPersisted;
        lastPersisted = nextSlice;
        try {
          if (isTypedAdapter) {
            const res = options.set(nextSlice, prevSlice);
            if (isThenable(res)) {
              void Promise.resolve(res).catch((error) => options.onError?.(error));
            }
          } else {
            const serialized = codec.serialize({ state: nextSlice, version });
            crossTabSync?.broadcast(serialized);
            if (resolvedStorage) {
              const res = resolvedStorage.setItem(storageKey, serialized);
              if (isThenable(res)) {
                void Promise.resolve(res).catch((error) => options.onError?.(error));
              }
            } else {
              void getStorage()
                .then((storage) => storage.setItem(storageKey, serialized))
                .catch((error) => options.onError?.(error));
            }
          }
        } catch (error) {
          options.onError?.(error);
        }
      };

      ctx.onAfterSet((next) => {
        if (suppressingWrite) {
          return;
        }
        if (options.debounce && options.debounce > 0) {
          if (debounceTimer !== undefined) {
            clearTimeout(debounceTimer);
          }
          debounceTimer = setTimeout(() => {
            debounceTimer = undefined;
            writeState(next);
          }, options.debounce);
        } else {
          writeState(next);
        }
      });

      if (!isTypedAdapter) {
        ctx.onMount(() => trackKey(storageKey));
      }

      if (!isTypedAdapter && options.crossTab) {
        crossTabSync = createCrossTabSync(storageKey, (raw) => {
          try {
            const parsed = parseStoredPayload(raw, codec);
            if (parsed) {
              void applyHydratedPayload(parsed.state, parsed.version);
            }
          } catch (error) {
            options.onError?.(error);
          }
        });
      }

      ctx.onDestroy(() => {
        if (debounceTimer !== undefined) {
          clearTimeout(debounceTimer);
        }
        crossTabSync?.destroy();
        hydrationListeners.clear();
      });

      if (!options.skipHydration) {
        if (!isTypedAdapter && !options.schema && typeof options.storage !== "function") {
          const syncStorage = options.storage ?? createLocalStorage();
          resolvedStorage = syncStorage;
          try {
            const raw = syncStorage.getItem(storageKey);
            if (!isThenable(raw)) {
              if (typeof raw === "string") {
                const parsed = parseStoredPayload(raw, codec);
                if (
                  parsed &&
                  (!options.migrate || parsed.version === version) &&
                  typeof parsed.state === "object" &&
                  parsed.state !== null
                ) {
                  suppressingWrite = true;
                  try {
                    const clean = sanitizeHydrated(parsed.state as Partial<T>);
                    ctx.core.setRaw(merge(clean, ctx.core.getRawState()), "persist:hydrate");
                  } finally {
                    suppressingWrite = false;
                  }
                }
              }
              markHydrated();
            } else {
              void rehydrate();
            }
          } catch (error) {
            options.onError?.(error);
          }
        } else {
          void rehydrate();
        }
      }

      return {
        persist: {
          hasHydrated: () => hydrated,
          isHydrating: () => hydrating,
          onHydrated: (listener) => {
            if (hydrated) {
              listener(ctx.get());
            }
            hydrationListeners.add(listener);
            return () => {
              hydrationListeners.delete(listener);
            };
          },
          rehydrate,
          clearStorage,
        },
      };
    },
  });
}
