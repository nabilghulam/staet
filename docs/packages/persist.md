# @staet/persist

Framework-independent persistence plugin for `staet` and `@staet/core` supporting key-value storage (with `jsonCodec` or `extendedCodec`), cross-tab sync, Standard Schema v1 validation, typed DB/API adapters, and real-time synchronization.

## Install

```bash
npm install @staet/persist
# or
pnpm add @staet/persist
# or
bun add @staet/persist
```

## Modes

### 1. Key-Value Storage (`KeyValuePersistOptions`)

```ts
import { staet } from "@staet/react";
import { createLocalStorage, extendedCodec, persist } from "@staet/persist";

const settingsStore = staet(() => ({ theme: "dark", tags: new Set<string>() }), {
  plugins: [
    persist({
      name: "app-settings",
      storage: createLocalStorage(), // default; also createSessionStorage / createMemoryStorage
      codec: extendedCodec, // default is jsonCodec; preserves Map/Set/Date/RegExp/BigInt/undefined
      crossTab: true, // BroadcastChannel with storage-event fallback
      version: 1,
      migrate: (persisted, version) => (version === 0 ? { theme: "dark" } : persisted),
      schema: settingsSchema, // any Standard Schema v1 validator (Zod, Valibot, ArkType)
      clearOnError: false, // default: preserves storage on invalid payload
      onError: (err) => console.error(err),
      debounce: 100,
    }),
  ],
});
```

### 2. Typed DB / API Adapter (`TypedAdapterPersistOptions`)

```ts
const prefsStore = staet(() => ({ theme: "dark" }), {
  plugins: [
    persist({
      debounce: 250,
      get: () => db.query.prefs.findFirst(),
      set: (value, prev) => db.update(prefs).set(value),
      remove: () => db.delete(prefs),
    }),
  ],
});
```

### 3. Imperative Push / Realtime Sync (`ImperativePersistHandler`)

```ts
const liveStore = staet(() => ({ count: 0 }), {
  plugins: [
    persist(({ get, set, hydrate, subscribe }) => {
      const onSync = (data: { count: number }) => hydrate(data);
      socket.on("sync", onSync);
      const unsub = subscribe((next) => socket.emit("update", next));
      return () => {
        socket.off("sync", onSync);
        unsub();
      };
    }),
  ],
});
```

## Options

### Common Options (`PersistCommonOptions<T>`)

| Option          | Type                                                        | Default          | Description                                                           |
| :-------------- | :---------------------------------------------------------- | :--------------- | :-------------------------------------------------------------------- |
| `partialize`    | `(state: T) => Partial<T>`                                  | strips functions | Selects which slice of state to persist.                              |
| `version`       | `number`                                                    | `0`              | Schema version stored alongside the payload.                          |
| `migrate`       | `(persisted, version) => Partial<T> \| Promise<Partial<T>>` | `undefined`      | Transforms persisted state when `version` differs.                    |
| `merge`         | `(persisted, current) => T`                                 | shallow merge    | Custom merge of hydrated state with current state.                    |
| `skipHydration` | `boolean`                                                   | `false`          | Defers hydration until `store.persist.rehydrate()` is called.         |
| `onHydrated`    | `(state: T) => void`                                        | `undefined`      | Callback invoked after hydration completes.                           |
| `onError`       | `(error: unknown) => void`                                  | `undefined`      | Callback invoked on storage, codec, or schema errors.                 |
| `debounce`      | `number`                                                    | `undefined`      | Debounces writes in milliseconds.                                     |
| `schema`        | `StandardSchemaV1<unknown, Partial<T>>`                     | `undefined`      | Validates hydrated payloads before merging.                           |
| `clearOnError`  | `boolean`                                                   | `false`          | Removes stored payload if deserialization or schema validation fails. |

### Key-Value Only (`KeyValuePersistOptions<T>`)

| Option     | Type            | Default                | Description                                                                 |
| :--------- | :-------------- | :--------------------- | :-------------------------------------------------------------------------- |
| `name`     | `string`        | required               | Storage key (namespaced by `scopeKey` when provided).                       |
| `storage`  | `StorageSource` | `createLocalStorage()` | `StateStorage` or factory returning sync/async `StateStorage`.              |
| `codec`    | `PersistCodec`  | `jsonCodec`            | Serialization codec (`jsonCodec` or `extendedCodec`).                       |
| `crossTab` | `boolean`       | `false`                | Syncs updates across browser tabs via `BroadcastChannel` / `storage` event. |

## Store Handle (`store.persist`)

| Method         | Signature                                       | Description                                                          |
| :------------- | :---------------------------------------------- | :------------------------------------------------------------------- |
| `hasHydrated`  | `() => boolean`                                 | Returns `true` once hydration has completed.                         |
| `isHydrating`  | `() => boolean`                                 | Returns `true` while async hydration is in flight.                   |
| `onHydrated`   | `(listener: (state: T) => void) => Unsubscribe` | Fires when hydration completes (or immediately if already hydrated). |
| `rehydrate`    | `() => Promise<void>`                           | Manually reloads and merges persisted state.                         |
| `clearStorage` | `() => Promise<void>`                           | Removes the persisted entry via `storage.removeItem` / `remove()`.   |

## Additional Exports

- **Codecs**: `jsonCodec`, `extendedCodec` (`undefined`, `BigInt`, `Date`, `RegExp`, `Map`, `Set`, and keys colliding with internal tags), `type PersistCodec`.
- **Storage helpers**: `createLocalStorage()`, `createSessionStorage()`, `createMemoryStorage()` (safe in-memory fallback when Web Storage is unavailable), `createJSONStorage(getStorage)`, `type StateStorage`, `type StorageSource`.
- **Sanitization**: `sanitizeHydrated(value)` — recursively strips `__proto__`, `constructor`, and `prototype` keys from plain objects.
- **Types**: `StandardSchemaV1`, `StandardSchemaIssue`, `PersistApi`, `PersistExtension`, `PersistOptions`, `KeyValuePersistOptions`, `TypedAdapterPersistOptions`, `ImperativePersistContext`, `ImperativePersistHandler`.
