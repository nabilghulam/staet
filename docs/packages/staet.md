# staet

Lightweight reactive state management for React and TypeScript with automatic property tracking (`@staet/tracked` + `@staet/proxy`), draft updates (`@staet/mutative`), lazy nested accessors, substores, sidecar refs, scoped stores and lifecycle hooks, tree-shakeable subpath helpers (`staet/watch`, `staet/derive`, `staet/family`), and plugins (`@staet/persist`, `@staet/history`, `@staet/devtools`).

## Packages

| Package                            |             Min + Gzip | Role                                                                                                             |
| :--------------------------------- | ---------------------: | :--------------------------------------------------------------------------------------------------------------- |
| `staet`                            | **4.97 KB** (combined) | Main React package (`staet`, `staet.ref`, `batch`, `ref`, `rawReturn`, `shallowEqual`, `definePlugin`, SSR-safe) |
| `staet/watch`                      |                0.42 KB | Auto-tracking watcher across one or more stores                                                                  |
| `staet/derive`                     |                0.72 KB | Derive values from one or more stores with `.use()`                                                              |
| `staet/family`                     |                0.32 KB | Keyed store family with `remove`/`clear`/LRU `destroy()`                                                         |
| [`@staet/core`](./core.md)         |                2.70 KB | Framework-independent store engine                                                                               |
| [`@staet/mutative`](./mutative.md) |                1.48 KB | Copy-on-write drafts (Objects, Arrays, `Map`, `Set`)                                                             |
| [`@staet/proxy`](./proxy.md)       |                0.77 KB | Minimal property-access tracker                                                                                  |
| [`@staet/tracked`](./tracked.md)   |                0.49 KB | React 19 `useSyncExternalStore` tracked hook                                                                     |
| [`@staet/persist`](./persist.md)   |                2.33 KB | Key-value storage, codecs, `crossTab` sync, Standard Schema, DB adapters, real-time synchronization              |
| [`@staet/history`](./history.md)   |                0.65 KB | Snapshot-based undo/redo plugin (`undo`, `redo`, `pause`/`resume`, `limit`)                                      |
| [`@staet/devtools`](./devtools.md) |                0.69 KB | Redux DevTools Extension bridge                                                                                  |

## Install

```bash
npm install @staet/react
# or
pnpm add @staet/react
# or
bun add @staet/react
```

> [!NOTE]
> Requires `react` (`^19.0.0`) as a peer dependency. Ships standard ESM (`.mjs` + `.d.mts`) and works with any JavaScript package manager and bundler.

## Quick Start

```tsx
import { staet } from "@staet/react";

const store = staet(({ set }) => ({
  user: { name: "Ada", prefs: { theme: "dark", fontSize: 14 } },
  count: 0,
  inc: () =>
    set((draft) => {
      draft.count += 1;
    }),
}));

function ThemeBadge() {
  // Tracked nested read — only re-renders when user.prefs.theme changes
  const prefs = store.user.prefs.use();
  return <span>{prefs.theme}</span>;
}

function ThemeLabel() {
  // Selector read with optional equalityFn
  const theme = store.use((s) => s.user.prefs.theme, Object.is);
  return <span>{theme}</span>;
}

// Update nested state with a draft
store.user.set((draft) => {
  draft.prefs.theme = "light";
});

// Selector subscription (optional equalityFn and fireImmediately)
const unsub = store.subscribe(
  (s) => s.user.prefs.theme,
  (next, prev) => console.log(prev, "->", next),
  { fireImmediately: true },
);
```

## Sidecar Refs (`ref` / `staet.ref`)

Store mutable non-reactive values (DOM nodes, React `RefObject`s, timers, imperative class instances) outside reactive state. Sidecar refs skip drafts, tracking proxies, re-renders, persistence, and devtools snapshots.

```ts
import { ref, staet } from "@staet/react";

const editorStore = staet(({ ref: createRef }) => ({
  text: "",
  inputEl: createRef<HTMLInputElement | null>(null), // or staet.ref / imported ref
  focus: () => editorStore.inputEl.current?.focus(),
}));

// SidecarRef<T> exposes { current, get, set } (no .use())
editorStore.inputEl.current = el;
editorStore.inputEl.set(el);
editorStore.inputEl.get();
```

See [ADR 0003: Sidecar Ref Storage](../adr/0003-sidecar-ref-storage.md) for the design rationale.

## Lifecycle (`onMount`, `onDestroy`, `mount`, `destroy`, `reset`)

```ts
import { staet } from "@staet/react";
import { watch } from "@staet/react/watch";

const counterStore = staet(({ set, onMount, onDestroy }) => {
  onMount(() => {
    // Reversible setup: survives React StrictMode double-invoke and <Activity> hide/show
    const stop = watch((get) => {
      const count = get(counterStore).count;
      return () => {
        void count;
      };
    });
    return () => stop();
  });

  onDestroy(() => {
    // Permanent cleanup: runs only on explicit counterStore.destroy()
  });

  return {
    count: 0,
    inc: () =>
      set((draft) => {
        draft.count += 1;
      }),
  };
});

// Non-Provider stores with onMount must be mounted explicitly (guard for SSR if needed)
const unmount = counterStore.mount();
counterStore.reset(); // restores initial state
unmount(); // runs onMount cleanups (can be re-mounted)
counterStore.destroy(); // runs onDestroy hooks permanently
```

## Scoped `<Provider>`, `scopeKey`, and `store.useStore()`

Use `provider: true` to isolate an independent store instance (actions, accessors, sidecar refs, plugins, and substores) per React subtree.

```tsx
const editorStore = staet(
  ({ set, onMount }) => {
    onMount(() => {
      return () => {
        /* cleanup */
      };
    });
    return {
      text: "",
      setText: (text: string) =>
        set((draft) => {
          draft.text = text;
        }),
    };
  },
  { provider: true },
);

function EditorShell({ docId, initialText }: { docId: string; initialText: string }) {
  return (
    <editorStore.Provider key={docId} scopeKey={docId} initialValue={{ text: initialText }}>
      <EditorView />
    </editorStore.Provider>
  );
}

function EditorView() {
  const store = editorStore.useStore(); // falls back to root store outside <Provider>
  const text = store.text.use();
  return <textarea value={text} onChange={(e) => store.setText(e.target.value)} />;
}
```

`<store.Provider>` accepts `StaetProviderProps<T>`:

- `children?: ReactNode`
- `initialValue?: Partial<UnwrapState<T>>` — applied once on mount
- `value?: Partial<UnwrapState<T>>` — override/controlled initial slice
- `scopeKey?: string` — forwarded to plugins (e.g. `@staet/persist` namespacing, `@staet/devtools` labeling)

`<store.Provider>` calls `scoped.mount()` on mount and runs the returned cleanup on unmount; it does **not** call `destroy()` on unmount so stores survive `<StrictMode>` and React `<Activity mode="hidden">`. `store.Context` is also exposed for advanced interop.

## Config Options (`StaetConfig<T>`)

| Option             | Type                         | Default     | Description                                                                                                 |
| :----------------- | :--------------------------- | :---------- | :---------------------------------------------------------------------------------------------------------- |
| `id`               | `string`                     | auto        | Stable store identifier (used by plugins like `@staet/devtools`).                                           |
| `scopeKey`         | `string`                     | `undefined` | Optional scope identity forwarded to plugins.                                                               |
| `mutative`         | `boolean`                    | `true`      | Enables copy-on-write draft updates via `@staet/mutative`.                                                  |
| `tracked`          | `boolean`                    | `true`      | Enables automatic property-access tracking via `@staet/tracked`.                                            |
| `provider`         | `boolean`                    | `false`     | Enables scoped `<store.Provider>` isolation semantics.                                                      |
| `plugins`          | `ReadonlyArray<StorePlugin>` | `[]`        | Plugins (`persist`, `history`, `devtools`, custom).                                                         |
| `isolateSubstores` | `boolean`                    | `false`     | Isolates composed substores on standalone stores; automatically forced to `true` inside `<store.Provider>`. |

## Store Methods (`StaetStoreBase<T>`)

| Member                                    | Description                                                                 |
| :---------------------------------------- | :-------------------------------------------------------------------------- |
| `id`                                      | Readonly store identifier.                                                  |
| `use()` / `use(selector, equalityFn?)`    | React hook reading tracked state or a selected slice.                       |
| `get()`                                   | Returns the current state view (with unwrapped substores and sidecar refs). |
| `set(updater, actionName?)`               | Updates state via partial object, draft recipe, or updater function.        |
| `subscribe(listener, options?)`           | Subscribes to all changes (`{ fireImmediately?: boolean }`).                |
| `subscribe(selector, listener, options?)` | Subscribes to a selected slice (`{ equalityFn?, fireImmediately? }`).       |
| `reset()`                                 | Restores the initial state.                                                 |
| `mount()`                                 | Runs `onMount` hooks; returns a reversible `Unsubscribe`.                   |
| `destroy()`                               | Runs `onDestroy` hooks and clears subscribers permanently.                  |
| `batch(fn)`                               | Batches multiple updates inside `fn` into one flush.                        |
| `useStore()`                              | Returns the active `<Provider>` scoped store instance (or root store).      |
| `Provider` / `Context`                    | Scoped React provider component and underlying React Context.               |
| `computed(selector)`                      | Adds lazy derived properties with `{ use, get, subscribe }`.                |
| `effects(factory)`                        | Legacy helper (prefer `onMount(() => watch(...))` from `staet/watch`).      |
| `persist?` / `history?`                   | Typed plugin handles when `@staet/persist` / `@staet/history` are attached. |

Each non-function, non-ref property exposes a lazy `StaetAccessor<V>` (`{ use, get, set, subscribe }`). Arrays, `Map`, `Set`, `Date`, and `RegExp` are leaf accessors; plain objects also expose nested accessors.

## Substores

Compose one `staet` store inside another to share state and automatically isolate it inside a parent `<Provider>`:

```tsx
const authSubstore = staet(() => ({ user: null as string | null }));
const appStore = staet(() => ({
  auth: authSubstore,
  sidebarOpen: true,
}));

function Welcome() {
  const user = appStore.auth.user.use();
  return <h1>Hello, {user ?? "Guest"}</h1>;
}

appStore.auth.user.set("Ada");
```

## Subpath Helpers (No Plugin Required)

```ts
import { derive } from "@staet/react/derive";
import { storeFamily } from "@staet/react/family";
import { watch } from "@staet/react/watch";

// Auto-tracking reactive side effect with cleanup
const stop = watch((get) => {
  const count = get(counterStore).count;
  return () => {
    /* cleanup */
  };
});

// Lazy cross-store derived value (also exposes .get(), .subscribe(), .use(), .destroy())
const fullName = derive((get) => `${get(userStore).first} ${get(userStore).last}`, {
  equalityFn: Object.is,
});

// Keyed store registry with optional keyOf and LRU eviction calling destroy()
const tabStore = storeFamily((id: string) => staet(() => ({ id, dirty: false })), {
  maxSize: 50,
});
tabStore.has("a");
tabStore.keys();
tabStore.size();
tabStore.remove("a"); // calls destroy() on removed store
tabStore.clear(); // calls destroy() on all stores
```

## Top-Level Exports

- `staet(creator, config?)` (with `staet.ref` attached)
- `ref(initialValue)` — branded sidecar ref descriptor
- `batch(fn)` — batch updates across stores into a single flush
- `rawReturn(value)` — return a raw value from a draft recipe without finalization
- `shallowEqual(a, b)` — shallow equality comparison helper
- `definePlugin(plugin)` — typed helper for authoring custom `StorePlugin`s

## Plugins

- [`@staet/persist`](./persist.md) — Key-value storage (`jsonCodec`/`extendedCodec`), `crossTab` sync, Standard Schema validation, typed DB adapters, and real-time synchronization.
- [`@staet/history`](./history.md) — Snapshot-based undo/redo (`undo`, `redo`, `canUndo`, `canRedo`, `clear`, `pause`, `resume`, `isPaused`, `getPast`, `getFuture`).
- [`@staet/devtools`](./devtools.md) — Redux DevTools Extension bridge with `RESET`, `COMMIT`, and time-travel support.

## Benchmarks

Measured with Bun on macOS (`bun packages/benchmarks/scripts/run-bench.ts`, 25,000 iterations after warmup). Run `bun run bench:size` for bundle sizes.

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
