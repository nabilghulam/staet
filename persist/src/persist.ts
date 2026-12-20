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

function createOnHydrated<T extends object>(
  getState: () => T,
  listeners: Set<(state: T) => void>,
  isHydrated: () => boolean,
) {
  return (listener: (state: T) => void): Unsubscribe => {
    if (isHydrated()) {
      listener(getState());
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
}

function hydrateSync<T extends object>(params: {
  raw: string;
  codec: PersistCodec;
  hasMigrate: boolean;
  version: number;
  merge: (persisted: Partial<T>, current: T) => T;
  ctx: PluginContext<T>;
  setSuppress: (value: boolean) => void;
}): void {
  const parsed = parseStoredPayload(params.raw, params.codec);
  if (
    !parsed ||
    (params.hasMigrate && parsed.version !== params.version) ||
    typeof parsed.state !== "object" ||
    parsed.state === null
  ) {
    return;
  }
  params.setSuppress(true);
  try {
    const clean = sanitizeHydrated(parsed.state as Partial<T>);
    params.ctx.core.setRaw(params.merge(clean, params.ctx.core.getRawState()), "persist:hydrate");
  } finally {
    params.setSuppress(false);
  }
}

function setupImperativePersist<T extends object>(
  ctx: PluginContext<T>,
  handler: ImperativePersistHandler<T>,
): PersistExtension<T> {
  let hydrated = false;
  let suppressingWrite = false;
  const hydrationListeners = new Set<(state: T) => void>();
  const hydrate = (partial: Partial<T>) => {
    suppressingWrite = true;
    try {
      ctx.core.setRaw(
        { ...ctx.core.getRawState(), ...sanitizeHydrated(partial) },
        "persist:hydrate",
      );
    } finally {
      suppressingWrite = false;
    }
    hydrated = true;
    const current = ctx.get();
    for (const listener of hydrationListeners) {
      listener(current);
    }
  };
  const cleanup = handler({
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
      isHydrating: () => false,
      onHydrated: createOnHydrated(ctx.get, hydrationListeners, () => hydrated),
      rehydrate: async () => {
        /* managed by imperative handler */
      },
      clearStorage: async () => {
        /* managed by imperative handler */
      },
    },
  };
}

interface AdapterPersistRuntime<T extends object> {
  ctx: PluginContext<T>;
  options: KeyValuePersistOptions<T> | TypedAdapterPersistOptions<T>;
  isTypedAdapter: boolean;
  storageKey: string;
  codec: PersistCodec;
  version: number;
  partialize: (state: T) => Partial<T>;
  merge: (persisted: Partial<T>, current: T) => T;
  getStorage: () => Promise<StateStorage>;
  getResolvedStorage: () => StateStorage | undefined;
  getCrossTabSync: () => CrossTabSync | undefined;
  setSuppress: (v: boolean) => void;
  setHydrating: (v: boolean) => void;
  markHydrated: () => void;
}

function isTypedPersistAdapter<T extends object>(
  options: KeyValuePersistOptions<T> | TypedAdapterPersistOptions<T>,
): options is TypedAdapterPersistOptions<T> {
  return "get" in options && "set" in options;
}

function createAdapterIO<T extends object>(rt: AdapterPersistRuntime<T>) {
  const { ctx, options, storageKey, codec, version, partialize, merge } = rt;
  let lastPersisted = partialize(ctx.core.getRawState());

  const clearStorage = async (): Promise<void> => {
    try {
      if (isTypedPersistAdapter(options)) {
        await options.remove?.();
      } else {
        await (await rt.getStorage()).removeItem(storageKey);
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
    rt.setSuppress(true);
    try {
      ctx.core.setRaw(merge(nextPartial, ctx.core.getRawState()), "persist:hydrate");
    } finally {
      rt.setSuppress(false);
    }
  };
  const rehydrate = async (): Promise<void> => {
    rt.setHydrating(true);
    try {
      if (isTypedPersistAdapter(options)) {
        const data = await options.get();
        if (data != null) {
          await applyHydratedPayload(data, version);
        }
      } else {
        const raw = (await rt.getStorage()).getItem(storageKey);
        const str = isThenable<string | null>(raw) ? await raw : raw;
        const parsed = typeof str === "string" ? parseStoredPayload(str, codec) : null;
        if (parsed) {
          await applyHydratedPayload(parsed.state, parsed.version);
        }
      }
      rt.markHydrated();
    } catch (error) {
      rt.setHydrating(false);
      options.onError?.(error);
    }
  };
  const writeState = (next: T): void => {
    const nextSlice = partialize(next);
    const prevSlice = lastPersisted;
    lastPersisted = nextSlice;
    try {
      if (isTypedPersistAdapter(options)) {
        const res = options.set(nextSlice, prevSlice);
        if (isThenable(res)) {
          void Promise.resolve(res).catch((error) => options.onError?.(error));
        }
        return;
      }
      const serialized = codec.serialize({ state: nextSlice, version });
      rt.getCrossTabSync()?.broadcast(serialized);
      const resolved = rt.getResolvedStorage();
      const pending = resolved
        ? resolved.setItem(storageKey, serialized)
        : rt.getStorage().then((storage) => storage.setItem(storageKey, serialized));
      if (isThenable(pending)) {
        void Promise.resolve(pending).catch((error) => options.onError?.(error));
      }
    } catch (error) {
      options.onError?.(error);
    }
  };
  return { clearStorage, applyHydratedPayload, rehydrate, writeState };
}

function startInitialHydration<T extends object>(params: {
  ctx: PluginContext<T>;
  options: KeyValuePersistOptions<T> | TypedAdapterPersistOptions<T>;
  storageKey: string;
  codec: PersistCodec;
  version: number;
  merge: (persisted: Partial<T>, current: T) => T;
  setResolvedStorage: (s: StateStorage) => void;
  setSuppress: (v: boolean) => void;
  markHydrated: () => void;
  rehydrate: () => Promise<void>;
}): void {
  const { options, storageKey, codec, version, merge, ctx } = params;
  if (options.skipHydration) {
    return;
  }
  if (isTypedPersistAdapter(options) || options.schema || typeof options.storage === "function") {
    void params.rehydrate();
    return;
  }
  const syncStorage = options.storage ?? createLocalStorage();
  params.setResolvedStorage(syncStorage);
  try {
    const raw = syncStorage.getItem(storageKey);
    if (isThenable(raw)) {
      void params.rehydrate();
      return;
    }
    if (typeof raw === "string") {
      hydrateSync({
        raw,
        codec,
        hasMigrate: Boolean(options.migrate),
        version,
        merge,
        ctx,
        setSuppress: params.setSuppress,
      });
    }
    params.markHydrated();
  } catch (error) {
    options.onError?.(error);
  }
}

function registerAfterSetWrite<T extends object>(
  ctx: PluginContext<T>,
  debounceMs: number | undefined,
  isSuppressed: () => boolean,
  writeState: (next: T) => void,
): () => void {
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  ctx.onAfterSet((next) => {
    if (isSuppressed()) {
      return;
    }
    if (!debounceMs || debounceMs <= 0) {
      writeState(next);
      return;
    }
    if (debounceTimer !== undefined) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = undefined;
      writeState(next);
    }, debounceMs);
  });
  return () => {
    if (debounceTimer !== undefined) {
      clearTimeout(debounceTimer);
    }
  };
}

function wireCrossTabSync(
  storageKey: string,
  codec: PersistCodec,
  onPayload: (state: unknown, version: number) => void,
  onError?: (error: unknown) => void,
): CrossTabSync {
  return createCrossTabSync(storageKey, (raw) => {
    try {
      const parsed = parseStoredPayload(raw, codec);
      if (parsed) {
        onPayload(parsed.state, parsed.version);
      }
    } catch (error) {
      onError?.(error);
    }
  });
}

function resolveAdapterConfig<T extends object>(
  ctx: PluginContext<T>,
  options: KeyValuePersistOptions<T> | TypedAdapterPersistOptions<T>,
) {
  const isTypedAdapter = isTypedPersistAdapter(options);
  return {
    isTypedAdapter,
    version: options.version ?? 0,
    partialize: options.partialize ?? stripFunctions,
    merge: options.merge ?? ((persisted: Partial<T>, current: T) => ({ ...current, ...persisted })),
    storageKey: isTypedAdapter
      ? ""
      : ctx.scopeKey
        ? `${options.name}:${ctx.scopeKey}`
        : options.name,
    codec: isTypedAdapter ? jsonCodec : (options.codec ?? jsonCodec),
  };
}

function setupAdapterPersist<T extends object>(
  ctx: PluginContext<T>,
  options: KeyValuePersistOptions<T> | TypedAdapterPersistOptions<T>,
): PersistExtension<T> {
  let hydrated = false;
  let hydrating = false;
  let suppressingWrite = false;
  const hydrationListeners = new Set<(state: T) => void>();
  if (options.onHydrated) {
    hydrationListeners.add(options.onHydrated);
  }
  const cfg = resolveAdapterConfig(ctx, options);
  let resolvedStorage: StateStorage | undefined;
  let crossTabSync: CrossTabSync | undefined;

  const markHydrated = () => {
    hydrating = false;
    hydrated = true;
    const current = ctx.get();
    for (const listener of hydrationListeners) {
      listener(current);
    }
  };
  const getStorage = async (): Promise<StateStorage> => {
    if (resolvedStorage) {
      return resolvedStorage;
    }
    const source = "storage" in options ? options.storage : undefined;
    resolvedStorage =
      typeof source === "function" ? await source() : (source ?? createLocalStorage());
    return resolvedStorage;
  };
  const io = createAdapterIO({
    ctx,
    options,
    ...cfg,
    getStorage,
    getResolvedStorage: () => resolvedStorage,
    getCrossTabSync: () => crossTabSync,
    setSuppress: (v) => (suppressingWrite = v),
    setHydrating: (v) => (hydrating = v),
    markHydrated,
  });
  const clearDebounce = registerAfterSetWrite(
    ctx,
    options.debounce,
    () => suppressingWrite,
    io.writeState,
  );
  if (!isTypedPersistAdapter(options)) {
    ctx.onMount(() => trackKey(cfg.storageKey));
    if (options.crossTab) {
      crossTabSync = wireCrossTabSync(
        cfg.storageKey,
        cfg.codec,
        (state, ver) => void io.applyHydratedPayload(state, ver),
        options.onError,
      );
    }
  }
  ctx.onDestroy(() => {
    clearDebounce();
    crossTabSync?.destroy();
    hydrationListeners.clear();
  });
  startInitialHydration({
    ctx,
    options,
    ...cfg,
    setResolvedStorage: (s) => (resolvedStorage = s),
    setSuppress: (v) => (suppressingWrite = v),
    markHydrated,
    rehydrate: io.rehydrate,
  });
  return {
    persist: {
      hasHydrated: () => hydrated,
      isHydrating: () => hydrating,
      onHydrated: createOnHydrated(ctx.get, hydrationListeners, () => hydrated),
      rehydrate: io.rehydrate,
      clearStorage: io.clearStorage,
    },
  };
}

export function persist<T extends object>(
  options: PersistOptions<T>,
): StorePlugin<T, PersistExtension<T>> {
  return definePlugin<T, PersistExtension<T>>({
    name: "persist",
    setup: (ctx) =>
      typeof options === "function"
        ? setupImperativePersist(ctx, options)
        : setupAdapterPersist(ctx, options),
  });
}
