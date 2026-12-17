# staet

Lightweight reactive state management for React and TypeScript with automatic property tracking (`@staet/tracked` + `@staet/proxy`), copy-on-write draft updates (`@staet/mutative`), lazy nested accessors, Substores, Sidecar Refs, and opt-in plugins (`@staet/persist`, `@staet/devtools`).

## Packages

| Package           |             Min + Gzip | Role                                                          |
| :---------------- | ---------------------: | :------------------------------------------------------------ |
| `staet`           | **4.60 KB** (combined) | Main React package (`staet`, `<Provider>`, `batch`, `ref`)    |
| `@staet/core`     |                2.49 KB | Zero-React vanilla store engine                               |
| `@staet/mutative` |                1.48 KB | Copy-on-write drafts (Objects, Arrays, `Map`, `Set`)          |
| `@staet/proxy`    |                0.77 KB | Minimal property-access tracker                               |
| `@staet/tracked`  |                0.49 KB | React 18+ `useSyncExternalStore` tracked hook                 |
| `@staet/persist`  |                1.40 KB | Key-value storage, typed DB/Drizzle adapters, imperative sync |
| `@staet/devtools` |                0.69 KB | Redux DevTools Extension bridge                               |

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
```

## Persistence (localStorage, Drizzle / DB, or Custom Sync)

```ts
import { staet } from "staet";
import { persist } from "@staet/persist";

// 1. Typed DB / Drizzle adapter (no JSON.stringify, automatic echo-loop prevention)
const prefsStore = staet(() => ({ theme: "dark" }), {
  plugins: [
    persist({
      debounce: 250,
      get: () => db.query.prefs.findFirst(),
      set: (next) => db.insert(prefs).values(next).onConflictDoUpdate(...),
    }),
  ],
});

// 2. Imperative push/realtime sync
const liveStore = staet(() => ({ count: 0 }), {
  plugins: [
    persist(({ hydrate, subscribe }) => {
      socket.on("sync", (data) => hydrate(data));
      return subscribe((next) => socket.emit("update", next));
    }),
  ],
});
```

## Benchmarks

Measured with Bun on macOS (`bun packages/@staet/benchmarks/scripts/run-bench.ts`, 25,000 iterations after warmup). Run `vp run --filter @staet/benchmarks bench:size` for bundle sizes.

### Store Flat `setState` (10 subscribers)

| Library | ops/sec |
| :--- | ---: |
| **staet (`field.set`)** | **7,702,283** |
| zustand | 6,686,056 |
| **staet (partial `set`)** | **5,600,254** |
| **staet (`mutative: true`)** | **2,247,452** |
| valtio | 1,971,162 |
| legend-state | 891,933 |
| jotai | 880,995 |

### Draft Update (nested object)

| Library | ops/sec |
| :--- | ---: |
| **`@staet/mutative`** | **828,266** |
| mutative | 597,737 |
| immer | 182,528 |

### Proxy Track + `isChanged` (unrelated update)

| Library | ops/sec |
| :--- | ---: |
| **`@staet/proxy`** | **2,555,987** |
| proxy-compare | 1,112,758 |

## License

MIT
