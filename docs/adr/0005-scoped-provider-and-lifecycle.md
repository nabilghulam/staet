# Scoped Provider full-store exposure and reversible mount lifecycle

`staet`'s `<store.Provider>` exposes the full isolated `StaetStore` instance via `Context` and `store.useStore()` (instead of raw `StoreCore`), and replaces irreversible `destroy()` in `useEffect` cleanup with a reversible `onMount(setup => cleanup)` lifecycle separate from permanent `onDestroy(cleanup)`.

## Considered Options

- **Keep raw `StoreCore` in Context**: Rejected; consumers calling `useContext(store.Context)` lost actions, setters, sidecar refs, plugin handles (`persist`/`history`), `.computed()`, and `.effects()`, while `Provider` was already allocating the full `scopedVanilla` store and discarding it.
- **Magic context routing for module-level `store.action()` / `store.set()`**: Rejected; JavaScript cannot reliably infer the calling React subtree for arbitrary synchronous imperative calls. Module-level actions/setters stay bound to the root store, while `store.useStore()` returns the active scoped store handle for scoped calls.
- **Deferred-timeout `destroy()` on `useEffect` cleanup**: Rejected; timers are fragile under slow mounts and React 19.2 `<Activity mode="hidden">`, which hides subtrees indefinitely before returning them to `"visible"`.
- **Automatic subscriber ref-counting (`0 -> 1 -> 0`)**: Deferred; reversible `onMount` / `onDestroy` driven by `Provider` (or explicit `store.mount()`) matches React's Effect contract deterministically without edge cases around temporary zero-subscriber gaps.
- **Built-in auto-tracking `watch` inside `@staet/core` `creator(ctx)`**: Rejected; pulling `@staet/proxy` into `@staet/core` would violate [ADR 0004](0004-client-scope-and-plugin-boundaries.md)'s ~5 KB min+gzip core budget. Users compose `onMount(() => watch(...))` with `staet/watch`.

## Consequences

- `<store.Provider>` survives React 18/19 `<StrictMode>` (`setup -> cleanup -> setup`) and React 19.2 `<Activity>` without destroying substore sync, plugins, or registered lifecycle hooks.
- `creator(ctx)` gains `onMount(setup => cleanup)` (reversible, registrations retained across unmount/remount) and exposes the existing `onDestroy(cleanup)` (permanent, invoked only on explicit `store.destroy()`).
- `<store.Provider>` accepts an optional `scopeKey?: string` prop (mount-time identity; use React `key` to switch scopes) surfaced to plugins via `ctx` so `@staet/persist` can namespace storage/cross-tab keys and `@staet/devtools` can label sibling instances; dev mode warns when concurrent active `persist` Providers share the same key.
