# Sidecar Ref Storage via `staet.ref()`

`staet` enables tracked reads (`@staet/tracked`) and draft updates (`@staet/mutative`) by default. Storing a mutable reference (such as a React `RefObject`, DOM node, timer handle, or imperative class instance) directly inside reactive state causes `@staet/mutative` to copy or proxy mutable `.current` boxes, causes `@staet/proxy` to wrap refs in tracking proxies, triggers unnecessary subscriber notifications, and risks serializing non-JSON objects in `@staet/persist` and `@staet/devtools`.

We decided to keep a branded `ref(initialValue)` helper (exposed on `staet.ref` and the store creator context `{ ref }`) that stores ref values in a per-store sidecar `WeakMap` outside reactive state. On the store wrapper, ref properties are exposed as `{ current, get, set }` objects (compatible with React's `RefObject<T>` and omitting `.use()`) and surfaced on `get()`, `.computed()`, and `.effects()` views without entering drafts, tracking proxies, persistence, or devtools snapshots.

## Considered Options

- **Auto-detect `{ current }` objects in state**: Rejected because ordinary domain objects with a `current` key (e.g., pagination `{ current: 1 }`) would be misclassified as non-reactive refs.
- **Reactive refs in regular state**: Rejected because DOM mount/unmount assignments should not trigger re-renders or persist/devtools snapshots.

## Consequences

- Supersedes Orchestratr's `docs/adr/0005-sustain-store-refs-sidecar.md` once Orchestratr finishes migrating from `@orchestratr/sustain` to `staet`.
