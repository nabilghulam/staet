# Subpath Helpers & `@staet/core`

Reference for tree-shakeable `staet/*` subpath helpers and the zero-React `@staet/core` engine.

## `staet/watch`

Auto-tracking reactive side effect across one or more stores. Re-runs whenever any store value read via `get(store)` changes; returning a function runs per-run cleanup before the next run and on stop.

```ts
import { watch } from "@staet/react/watch";

const stop = watch((get) => {
  const count = get(counterStore).count;
  const user = get(authStore).user;
  document.title = `${user ?? "Guest"} (${count})`;
  return () => {
    // cleanup before next run or stop()
  };
});

stop();
```

Use inside `onMount(() => watch(...))` so the watcher follows the store's mount lifecycle.

## `staet/derive`

Lazy cross-store derived store exposing `{ get, subscribe, use, destroy }`.

```ts
import { derive } from "@staet/react/derive";

const fullName = derive((get) => `${get(userStore).first} ${get(userStore).last}`, {
  equalityFn: Object.is,
});

// In React:
const name = fullName.use();
```

Call `fullName.destroy()` when disposing a dynamically created derived store.

## `staet/family`

Keyed store registry with optional `keyOf` and LRU eviction that calls `destroy()` on evicted/removed stores.

```ts
import { staet } from "@staet/react";
import { storeFamily } from "@staet/react/family";

const tabStore = storeFamily((id: string) => staet(() => ({ id, dirty: false })), {
  maxSize: 50,
});

const tab = tabStore("tab-1");
tabStore.has("tab-1");
tabStore.keys();
tabStore.size();
tabStore.remove("tab-1"); // calls destroy() on removed store
tabStore.clear(); // calls destroy() on all stores
```

## `@staet/core` (Zero-React)

Use `createStore(creator, config?)` when you need a store with no React dependency:

```ts
import { createStore, definePlugin, ref } from "@staet/core";

const store = createStore(({ set, get, ref: createRef, onMount, onDestroy }) => ({
  count: 0,
  handle: createRef<number | null>(null),
  inc: () =>
    set((draft) => {
      draft.count += 1;
    }),
}));

const unmount = store.mount();
store.count.set(1);
store.count.get(); // 1
unmount();
store.destroy();
```

`StoreConfig<T>` accepts `id`, `scopeKey`, `mutative` (default `true`), `plugins`, and `isolateSubstores`.

Use `definePlugin<T, Ext>({ name, setup(ctx) { ... } })` to author custom plugins with lifecycle hooks (`ctx.onAfterSet`, `ctx.id`, `ctx.scopeKey`).
