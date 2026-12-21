---
name: staet
description: Use when creating, editing, or debugging reactive state with staet or @staet/* — stores, tracked .use() reads, nested accessors, draft updates, sidecar refs, scoped Providers, mount/destroy lifecycle, watchers, derived stores, store families, persistence, undo/redo history, or devtools.
---

# `staet`

Reactive state management for React 19+ and TypeScript with automatic property tracking, copy-on-write draft updates, lazy nested accessors, sidecar refs, and scoped `<Provider>` isolation.

## Quick Reference

| Need                                                   | Use                                                                                          |
| :----------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| React store with state, actions, lifecycle             | `staet((ctx) => ({ ... }), config?)`                                                         |
| Tracked read in a component                            | `store.<path>.use()` or `store.use(selector, equalityFn?)`                                   |
| Non-reactive read / update                             | `store.get()` / `store.set((draft) => { ... }, actionName?)` / `store.<path>.set(value)`     |
| Mutable non-reactive value (DOM node, timer, instance) | `ref(initial)` / `staet.ref(initial)` / creator `{ ref }` → `{ current, get, set }`          |
| Derived state on one store                             | `store.computed(selector)` → `{ use, get, subscribe }`                                       |
| Subtree-isolated store instance                        | `staet(creator, { provider: true })` + `<store.Provider scopeKey={id}>` + `store.useStore()` |
| Reactive side effect with cleanup                      | `onMount(() => watch((get) => ...))` via `staet/watch`                                       |
| Cross-store lazy derived value                         | `derive((get) => ...)` via `staet/derive`                                                    |
| Keyed store registry with LRU eviction                 | `storeFamily(factory, { maxSize })` via `staet/family`                                       |
| Persistence / undo-redo / DevTools                     | `@staet/persist` / `@staet/history` / `@staet/devtools`                                      |

For subpath helper APIs and zero-React `@staet/core`, read [references/helpers.md](references/helpers.md).
For plugin options and store handles (`persist`, `history`, `devtools`), read [references/plugins.md](references/plugins.md).

## Store & Scoped `<Provider>` Pattern

```tsx
import { staet } from "@staet/react";
import { watch } from "@staet/react/watch";

export const editorStore = staet(
  ({ set, ref: createRef, onMount, onDestroy }) => {
    onMount(() => {
      // Reversible setup: survives StrictMode double-invoke and <Activity> hide/show
      const stop = watch((get) => {
        const text = get(editorStore).text;
        return () => {
          void text; // per-run cleanup
        };
      });
      return () => stop();
    });

    onDestroy(() => {
      // Permanent cleanup: runs only on explicit store.destroy()
    });

    return {
      text: "",
      inputEl: createRef<HTMLTextAreaElement | null>(null),
      setText: (text: string) =>
        set((draft) => {
          draft.text = text;
        }, "editor/setText"),
      focus: () => editorStore.inputEl.current?.focus(),
    };
  },
  { provider: true },
);

export function EditorShell({ docId, initialText }: { docId: string; initialText: string }) {
  return (
    <editorStore.Provider key={docId} scopeKey={docId} initialValue={{ text: initialText }}>
      <EditorView />
    </editorStore.Provider>
  );
}

function EditorView() {
  const store = editorStore.useStore();
  const text = store.text.use();
  return (
    <textarea
      ref={(el) => store.inputEl.set(el)}
      value={text}
      onChange={(e) => store.setText(e.target.value)}
    />
  );
}
```

## Lifecycle & Scoping Rules

- **Reversible `onMount` vs permanent `onDestroy`**: `<store.Provider>` calls `scoped.mount()` on mount and runs the returned cleanup on unmount. It leaves `destroy()` untouched so stores survive `<StrictMode>` (`setup -> cleanup -> setup`) and React `<Activity mode="hidden">`.
- **Non-Provider stores with `onMount`**: call `store.mount()` explicitly after creation (guard with `if (typeof window !== "undefined")` when imported during SSR). Call `store.destroy()` only when permanently disposing a store (for example, LRU eviction in `staet/family`).
- **`scopeKey` and React `key`**: pass `scopeKey` to `<store.Provider>` so plugins (`@staet/persist` namespacing, `@staet/devtools` labeling) see the scope identity; pass React `key` to switch scopes cleanly.
- **`store.useStore()`**: returns the active scoped `StaetStore` instance (with actions, accessors, sidecar refs, plugin handles, and `.computed()`), falling back to the root store outside a `<Provider>`.
- **Sidecar refs**: `SidecarRef<T>` exposes `{ current, get, set }` and skips drafts, tracking proxies, re-renders, persistence, and devtools snapshots. There is no `.refs` property and no `.use()` hook on refs.

## Common Mistakes

| Mistake                                                                   | Fix                                                                                                 |
| :------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------- |
| Reading `store.refs` or calling `store.myRef.use()`                       | Define a sidecar ref with `ref()` / `staet.ref()` / `{ ref }` and access `{ current, get, set }`.   |
| Calling `store.destroy()` inside a Provider cleanup                       | Rely on the cleanup function returned from `onMount()`; reserve `destroy()` for permanent disposal. |
| Wrapping a `staet` store in manual `createContext` / `useState`           | Pass `{ provider: true }` to `staet(...)` and render `<store.Provider>` with `store.useStore()`.    |
| Forgetting to mount a non-Provider store that registers `onMount`         | Call `store.mount()` explicitly (guarded for SSR).                                                  |
| Using legacy `store.effects()` for reactive side effects                  | Use `onMount(() => watch(...))` from `staet/watch`.                                                 |
| Expecting `Map`/`Set`/`Date`/`RegExp` to persist with default `jsonCodec` | Pass `codec: extendedCodec` from `@staet/persist`.                                                  |
