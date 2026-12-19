# staet

`staet` is a lightweight, zero-bloat reactive state management library for TypeScript and React built on minimal `@staet/*` primitives.

## Language

**Store**:
A reactive state container created by `staet()` or `@staet/core`, holding state, actions, **Accessors**, **Sidecar Refs**, and **Substores** with optional **Plugins**.
_Avoid_: Sustain store, atom (for a root store)

**Accessor**:
A lazily cached, non-callable `{ use, get, set, subscribe }` handle exposed on a **Store** property (at any nesting depth) for reading, updating, or subscribing to that slice of state.
_Avoid_: Callable accessor, signal, lens

**Substore**:
A **Store** composed as a property inside a parent **Store**, synchronized bidirectionally and automatically isolated inside a parent **Scoped Provider**.
_Avoid_: Atom, child atom, nested slice

**Sidecar Ref**:
A mutable `{ current, get, set }` box created with `staet.ref()` and kept in a `WeakMap` outside reactive state so mutations skip drafts, property tracking, re-renders, and persistence.
_Avoid_: Reactive ref, mutable state field

**Scoped Provider**:
The `<store.Provider>` React component enabled by `provider: true` that isolates an independent **Store** instance (including its actions, **Accessors**, **Sidecar Refs**, **Plugins**, and **Substores**) per React subtree via `useStore()` and `Context`.
_Avoid_: Context wrapper, store provider HOC

**Plugin**:
An opt-in extension passed via a **Store**'s `plugins` option that hooks into its lifecycle and update pipeline without bundling unused features into core.
_Avoid_: Middleware proxy, store enhancer

**Derived Store**:
A read-only reactive value computed from one or more **Stores** that updates subscribers only when its derived output changes.
_Avoid_: Computed atom, selector store, cross-store view

**Watcher**:
An auto-tracking reactive side effect that subscribes to whichever **Store** properties it reads during execution and re-runs with cleanup when those properties change.
_Avoid_: Observer, autorun, reactive listener

**Store Family**:
A keyed registry of independent **Store** instances created on demand per parameter, with explicit lifecycle removal that destroys evicted instances.
_Avoid_: Atom family, dynamic store map, store pool
