# @staet/core

Framework-independent reactive store engine powering `staet`, with lazy nested accessors, substores, sidecar refs, lifecycle hooks, batching, and plugins.

## Install

```bash
npm install @staet/core
# or
pnpm add @staet/core
# or
bun add @staet/core
```

## Quick Start

```ts
import { createStore, ref } from "@staet/core";

const store = createStore(({ set, get, ref: createRef, onMount, onDestroy }) => {
  onMount(() => {
    const id = setInterval(() => set((d) => ({ count: d.count + 1 })), 1000);
    return () => clearInterval(id);
  });

  onDestroy(() => {
    console.log("final count:", get().count);
  });

  return {
    count: 0,
    user: { name: "Ada", prefs: { theme: "dark" } },
    timer: createRef<ReturnType<typeof setInterval> | null>(null),
    inc: () =>
      set((draft) => {
        draft.count += 1;
      }),
  };
});

const unmount = store.mount();
store.user.prefs.theme.set("light");
console.log(store.user.prefs.theme.get()); // "light"
store.timer.current = null; // does not trigger subscribers
unmount();
store.destroy();
```

## Sidecar Refs (`ref`)

Store mutable non-reactive values (DOM nodes, timers, imperative instances) outside reactive state so mutations skip drafts, tracking proxies, subscriber notifications, and persistence.

```ts
import { createStore, ref } from "@staet/core";

const store = createStore(() => ({
  count: 0,
  handle: ref<{ stop: () => void } | null>(null),
}));

// Also available via creator context: createStore(({ ref }) => ({ handle: ref(null) }))
store.handle.current = { stop: () => {} };
store.handle.set(null);
store.handle.get(); // null
```

`SidecarRef<T>` exposes `{ current: T; get: () => T; set: (value: T) => void }`. Values are stored in a per-store sidecar `Map` and surfaced on `get()` views.

## API Reference

### `createStore(creator, config?)`

Creates a `VanillaStore<T, Mutative>`.

- **`creator(ctx)`** receives `CreatorContext`:
  - `set(updater, actionName?)` — accepts a partial object, a draft recipe (when `mutative: true`, default), or a state updater returning partial/full state.
  - `get()` — returns the current state view (with unwrapped substores and sidecar refs).
  - `ref(initialValue)` — creates a branded `RefDescriptor<V>`.
  - `onMount(setup)` — registers a reversible setup hook returning optional cleanup. Returns an `Unsubscribe`.
  - `onDestroy(hook)` — registers a permanent cleanup hook invoked only on `store.destroy()`. Returns an `Unsubscribe`.
- **`config`** (`StoreConfig<T>`):

| Option             | Type                         | Default     | Description                                                                                               |
| :----------------- | :--------------------------- | :---------- | :-------------------------------------------------------------------------------------------------------- |
| `id`               | `string`                     | auto        | Stable store identifier (used by plugins like `@staet/devtools`).                                         |
| `scopeKey`         | `string`                     | `undefined` | Optional scope identity forwarded to `PluginContext.scopeKey`.                                            |
| `mutative`         | `boolean`                    | `true`      | Enables copy-on-write draft updates via `@staet/mutative`.                                                |
| `plugins`          | `ReadonlyArray<StorePlugin>` | `[]`        | Plugins extending behavior and store handles.                                                             |
| `isolateSubstores` | `boolean`                    | `false`     | Isolates composed substores when cloning a store (automatically enabled by `staet`'s `<store.Provider>`). |

### Store Methods (`VanillaStoreBase`)

| Member                                    | Description                                                                               |
| :---------------------------------------- | :---------------------------------------------------------------------------------------- |
| `id`                                      | Readonly store identifier.                                                                |
| `get()`                                   | Returns the current state view.                                                           |
| `set(updater, actionName?)`               | Updates state via partial object, draft recipe, or updater function.                      |
| `subscribe(listener, options?)`           | Subscribes to all state changes (`{ fireImmediately?: boolean }`).                        |
| `subscribe(selector, listener, options?)` | Subscribes to a selected slice (`{ equalityFn?, fireImmediately? }`).                     |
| `reset()`                                 | Restores the initial state.                                                               |
| `mount()`                                 | Runs all `onMount` hooks; returns an `Unsubscribe` that runs their cleanups (reversible). |
| `destroy()`                               | Runs all `onDestroy` hooks and clears subscribers (permanent).                            |
| `batch(fn)`                               | Batches multiple state updates inside `fn` into a single notification flush.              |
| `computed(selector, keys?)`               | Registers lazy derived getter properties on the store.                                    |
| `effects(factory)`                        | Registers effect helpers bound to the store (legacy; prefer `onMount` + `staet/watch`).   |

Every non-function, non-ref property exposes a lazy `VanillaAccessor<V>` (`{ get, set, subscribe }`). Nested plain objects also expose child accessors.

### Plugins (`definePlugin`)

```ts
import { definePlugin } from "@staet/core";

const logger = <T extends object>() =>
  definePlugin<T, { logCount: () => number }>({
    name: "logger",
    setup(ctx) {
      let count = 0;
      ctx.onAfterSet((next, prev, actionName) => {
        count += 1;
        console.log(actionName ?? "setState", prev, "->", next);
      });
      return { logCount: () => count };
    },
  });
```

`PluginContext<T>` provides: `id`, `scopeKey`, `core`, `get`, `set`, `subscribe`, `onBeforeSet`, `onAfterSet`, `onMount`, `onDestroy`.

### Helpers & Low-Level Exports

- `batch(fn)` — batches updates across one or more stores into a single flush.
- `shallowEqual(a, b)` — shallow equality comparison for objects, arrays, `Map`, and `Set`.
- `ref(initialValue)` / `isRefDescriptor(value)` / `createSidecarRef(initialValue)` — sidecar ref helpers.
- `createStoreCore(initialState, config?)` — low-level reactive core (`StoreCore`).
- `createAccessorNode`, `readPath`, `setPathValue` — accessor tree helpers.
- Symbols: `REF_SYMBOL`, `SUBSTORE_SYMBOL`.
