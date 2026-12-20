# staet

Lightweight reactive state management for React and TypeScript with automatic property tracking (`@staet/tracked` + `@staet/proxy`), copy-on-write draft updates (`@staet/mutative`), lazy nested accessors, Substores, Sidecar Refs, tree-shakeable subpath helpers (`staet/watch`, `staet/derive`, `staet/family`), and opt-in plugins (`@staet/persist`, `@staet/history`, `@staet/devtools`).

## Packages

| Package           |             Min + Gzip | Role                                                                                                       |
| :---------------- | ---------------------: | :--------------------------------------------------------------------------------------------------------- |
| `staet`           | **4.97 KB** (combined) | Main React package (`staet`, `<Provider>`, `batch`, `ref`, SSR-safe)                                       |
| `staet/watch`     |                0.42 KB | Auto-tracking Watcher across one or more stores                                                            |
| `staet/derive`    |                0.72 KB | Lazy cross-store Derived Store with `.use()`                                                               |
| `staet/family`    |                0.32 KB | Keyed Store Family with `remove`/`clear`/LRU `destroy()`                                                   |
| `@staet/core`     |                2.70 KB | Zero-React vanilla store engine                                                                            |
| `@staet/mutative` |                1.48 KB | Copy-on-write drafts (Objects, Arrays, `Map`, `Set`)                                                       |
| `@staet/proxy`    |                0.77 KB | Minimal property-access tracker                                                                            |
| `@staet/tracked`  |                0.49 KB | React 19+ `useSyncExternalStore` tracked hook                                                              |
| `@staet/persist`  |                2.33 KB | KV storage (`codec`/`extendedCodec`), `crossTab` sync, Standard Schema, typed DB adapters, imperative sync |
| `@staet/history`  |                0.65 KB | Snapshot-based undo/redo plugin (`undo`, `redo`, `pause`/`resume`, `limit`)                                |
| `@staet/devtools` |                0.69 KB | Redux DevTools Extension bridge                                                                            |

## Quick Start

```tsx
import { staet } from "staet";

const store = staet(({ set }) => ({
  user: { name: "Ada", prefs: { theme: "dark", fontSize: 14 } },
  count: 0,
  inc: () =>
    set((draft) => {
      draft.count += 1;
    }),
}));

// Tracked nested reads — only re-renders when user.prefs.theme changes
const prefs = store.user.prefs.use();
// Single-pass nested draft update
store.user.set((draft) => {
  draft.prefs.theme = "light";
});

// Selector subscription (optional equalityFn and fireImmediately)
const unsub = store.subscribe(
  (s) => s.user.prefs.theme,
  (theme, prev) => console.log(prev, "->", theme),
  { fireImmediately: true },
);
```

## Subpath Helpers (No Plugin Required)

```ts
import { watch } from "staet/watch";
import { derive } from "staet/derive";
import { storeFamily } from "staet/family";

// Auto-tracking reactive side effect with cleanup
const stop = watch((get) => {
  const count = get(counterStore).count;
  return () => {
    /* cleanup */
  };
});

// Lazy cross-store derived value (also exposes .use() for React)
const fullName = derive((get) => `${get(userStore).first} ${get(userStore).last}`);

// Keyed store registry with optional LRU eviction calling destroy()
const tabStore = storeFamily((id: string) => staet(() => ({ id, dirty: false })), {
  maxSize: 50,
});
```

## Persistence (localStorage, Codecs, Cross-Tab, Schema, or DB)

```ts
import { staet } from "staet";
import { extendedCodec, persist } from "@staet/persist";

// 1. Key-value storage with Map/Set/Date/RegExp/BigInt codec, cross-tab sync, and Standard Schema
const settingsStore = staet(() => ({ tags: new Set<string>(), theme: "dark" }), {
  plugins: [
    persist({
      name: "app-settings",
      codec: extendedCodec, // default is JSON
      crossTab: true, // BroadcastChannel with storage-event fallback
      schema: settingsSchema, // any Standard Schema v1 validator (Zod, Valibot, ArkType)
      clearOnError: false, // default: preserves storage on invalid payload
      onError: (err) => console.error(err),
    }),
  ],
});

// 2. Typed DB / Drizzle adapter (no JSON.stringify, automatic echo-loop prevention)
const prefsStore = staet(() => ({ theme: "dark" }), {
  plugins: [
    persist({
      debounce: 250,
      get: () => db.query.prefs.findFirst(),
      set: (next) => db.insert(prefs).values(next).onConflictDoUpdate(...),
    }),
  ],
});

// 3. Imperative push/realtime sync
const liveStore = staet(() => ({ count: 0 }), {
  plugins: [
    persist(({ hydrate, subscribe }) => {
      socket.on("sync", (data) => hydrate(data));
      return subscribe((next) => socket.emit("update", next));
    }),
  ],
});
```

## Undo / Redo History (`@staet/history`)

```ts
import { staet } from "staet";
import { history } from "@staet/history";

const editorStore = staet(() => ({ text: "", cursor: 0 }), {
  plugins: [
    history({
      limit: 100,
      partialize: (s) => ({ text: s.text }),
    }),
  ],
});

editorStore.history?.undo();
editorStore.history?.redo();
```

## Benchmarks

Measured with Bun on macOS (`bun packages/@staet/benchmarks/scripts/run-bench.ts`, 25,000 iterations after warmup). Run `vp run --filter @staet/benchmarks bench:size` for bundle sizes.

### Store Flat `setState` (10 subscribers)

| Library                      |       ops/sec |
| :--------------------------- | ------------: |
| **staet (`field.set`)**      | **7,702,283** |
| zustand                      |     6,686,056 |
| **staet (partial `set`)**    | **5,600,254** |
| **staet (`mutative: true`)** | **2,247,452** |
| valtio                       |     1,971,162 |
| legend-state                 |       891,933 |
| jotai                        |       880,995 |

### Draft Update (nested object)

| Library               |     ops/sec |
| :-------------------- | ----------: |
| **`@staet/mutative`** | **828,266** |
| mutative              |     597,737 |
| immer                 |     182,528 |

### Proxy Track + `isChanged` (unrelated update)

| Library            |       ops/sec |
| :----------------- | ------------: |
| **`@staet/proxy`** | **2,555,987** |
| proxy-compare      |     1,112,758 |

## License

MIT
