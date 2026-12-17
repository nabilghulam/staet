# Client-state scope and plugin boundaries

`staet` stays a vanilla TypeScript and React client-state library with a ~5 KB min+gzip core budget. Net-new competitor capabilities ship as opt-in packages or tree-shakeable subpath exports (e.g., `@staet/history`, `staet/watch`, `staet/derive`, `staet/family`), and undo/redo history uses structural-sharing immutable snapshots rather than JSON patches to avoid bloating `@staet/mutative`.

## Considered Options

- **Multi-framework adapters (Vue, Solid, Svelte, Angular)**: Deferred; React is the only target renderer and `@staet/core` already provides a vanilla entry point.
- **Async server-state / Suspense / revalidation**: Excluded; server cache belongs in TanStack Query rather than duplicating its lifecycle in client state.
- **Fine-grained JSX primitives (`<Memo>`, `<Show>`, `<For>`), offline sync queues/CRDTs, and JSON patches**: Excluded; `@staet/tracked` auto-tracked hooks cover React rendering, and snapshot-based history reuses `@staet/mutative` copy-on-write with negligible overhead.

## Consequences

- `@staet/persist` remains a persistence and cross-tab sync plugin (with opt-in codecs and Standard Schema validation), not an offline-first CRDT engine.
- Future features that push `staet` core past ~5 KB min+gzip must be extracted into a subpath export or `@staet/*` package.
