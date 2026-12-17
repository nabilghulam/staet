# Flat Plugin Pipeline, Lazy Non-Callable Accessors, and Boundary-Only Sanitization

In `@orchestratr/sustain`, every `setState` traversed both the partial update and the entire resulting state tree twice (enumerating `Object.keys` and `Object.getOwnPropertyNames` per object) for prototype-pollution and cycle checks, ran through 3–4 stacked JS `Proxy` wrappers (`mutative` -> `persist` -> `atom-sync` -> `validation`), and eagerly allocated recursive callable `Accessor` functions (`store.prop(val)`) at store creation time. We decided to move prototype-pollution sanitization exclusively to untrusted persistence hydration boundaries in `@staet/persist`, replace stacked `StoreCore` Proxies with a flat internal plugin interceptor pipeline (`plugins: [...]`), and drop callable `store.prop(val)` in favor of lazily allocated, cached `{ use, get, set, subscribe }` accessor objects.

## Considered Options

- **Keep hot-path sanitization on every `setState`**: Rejected because prototype pollution originates from untrusted serialized payloads (`JSON.parse`), not typed in-memory state updates; full-tree walks on every write make throughput non-competitive with Zustand, Jotai, and Valtio.
- **Keep callable `store.prop(val)` accessors**: Rejected because zero consumers used it, it forced every accessor to allocate a closure function, and it created React callback-ref collisions (`<div ref={store.someRef} />`).
- **Keep stacked Proxy middleware**: Rejected because each Proxy layer adds trap dispatch overhead on `get`, `set`, and `subscribe` and obscured bugs like `mutative: false` being bypassed by accessors.

## Consequences

- In-memory `setState` assumes trusted callers; any untrusted external payload entering a store outside `@staet/persist` must be sanitized at its own boundary.
- Callers migrating from `@orchestratr/sustain` must use `store.prop.set(value)` instead of `store.prop(value)` and attach persistence/devtools via `plugins: [persist(...), devtools(...)]`.
