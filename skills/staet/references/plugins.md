# Plugins (`@staet/persist`, `@staet/history`, `@staet/devtools`)

All plugins are zero-React and attach via `plugins: [...]` on `staet(..., { plugins })` or `createStore(..., { plugins })`.

## `@staet/persist`

Supports three modes:

1. **Key-value storage** (`name`, `storage`, `codec`, `crossTab`)
2. **Typed DB/API adapter** (`get`, `set`, `remove`)
3. **Imperative push / realtime sync** (`({ get, set, hydrate, subscribe }) => cleanup`)

```ts
import { createLocalStorage, extendedCodec, persist } from "@staet/persist";
import { staet } from "@staet/react";

const settingsStore = staet(() => ({ theme: "dark", tags: new Set<string>() }), {
  plugins: [
    persist({
      name: "app-settings",
      storage: createLocalStorage(), // or createSessionStorage() / createMemoryStorage()
      codec: extendedCodec, // default jsonCodec; extendedCodec preserves Map/Set/Date/RegExp/BigInt/undefined
      crossTab: true, // BroadcastChannel with storage-event fallback
      version: 1,
      migrate: (persisted, version) => (version === 0 ? { theme: "dark" } : persisted),
      schema: settingsSchema, // Standard Schema v1 (Zod, Valibot, ArkType)
      clearOnError: false,
      debounce: 100,
    }),
  ],
});
```

- Storage key is automatically namespaced by `scopeKey` when provided.
- Common options: `partialize`, `version`, `migrate`, `merge`, `skipHydration`, `onHydrated`, `onError`, `debounce`, `schema`, `clearOnError`.
- Store handle (`store.persist`): `hasHydrated()`, `isHydrating()`, `onHydrated(listener)`, `rehydrate()`, `clearStorage()`.
- Additional helpers: `createJSONStorage(getStorage)`, `sanitizeHydrated(value)`.

## `@staet/history`

Snapshot-based undo/redo plugin. Automatically ignores internal actions prefixed with `history:` or `persist:`.

```ts
import { history } from "@staet/history";
import { staet } from "@staet/react";

const editorStore = staet(() => ({ text: "", cursor: 0 }), {
  plugins: [
    history({
      limit: 100,
      partialize: (s) => ({ text: s.text }),
      // equalityFn defaults to shallowEqual
    }),
  ],
});

editorStore.history?.undo();
editorStore.history?.redo();
```

- Store handle (`store.history`): `undo(steps?)`, `redo(steps?)`, `canUndo()`, `canRedo()`, `clear()`, `pause()`, `resume()`, `isPaused()`, `getPast()`, `getFuture()`.

## `@staet/devtools`

Redux DevTools Extension bridge (`globalThis.__REDUX_DEVTOOLS_EXTENSION__`, no-op when absent).

```ts
import { devtools } from "@staet/devtools";
import { staet } from "@staet/react";

const counterStore = staet(
  ({ set }) => ({
    count: 0,
    inc: () =>
      set((draft) => {
        draft.count += 1;
      }, "counter/inc"),
  }),
  {
    id: "counter",
    plugins: [devtools({ name: "Counter" })],
  },
);
```

- Options: `name` (default `ctx.id`), `enabled` (default `true`), `anonymousActionType` (default `"setState"`).
- When `scopeKey` is set (for example via `<store.Provider scopeKey={docId}>`), connection name is `${name}:${scopeKey}`.
- Supports `RESET`, `COMMIT`, `JUMP_TO_STATE`, `JUMP_TO_ACTION`, and `ROLLBACK`.
