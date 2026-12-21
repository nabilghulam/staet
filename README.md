# staet

Lightweight reactive state management for React and TypeScript with automatic property tracking (`@staet/tracked` + `@staet/proxy`), copy-on-write draft updates (`@staet/mutative`), lazy nested accessors, substores, sidecar refs, tree-shakeable subpath helpers (`staet/watch`, `staet/derive`, `staet/family`), and opt-in plugins (`@staet/persist`, `@staet/history`, `@staet/devtools`).

## Packages

| Package                                | Role                                                                                                       |
| :------------------------------------- | :--------------------------------------------------------------------------------------------------------- |
| [`staet`](packages/staet)              | Main React package (`staet`, `<Provider>`, `batch`, `ref`, SSR-safe) + `./watch`, `./derive`, `./family`   |
| [`@staet/core`](packages/core)         | Zero-React vanilla store engine                                                                            |
| [`@staet/mutative`](packages/mutative) | Copy-on-write drafts (Objects, Arrays, `Map`, `Set`)                                                       |
| [`@staet/proxy`](packages/proxy)       | Minimal property-access tracker                                                                            |
| [`@staet/tracked`](packages/tracked)   | React 19+ `useSyncExternalStore` tracked hook                                                              |
| [`@staet/persist`](packages/persist)   | KV storage (`codec`/`extendedCodec`), `crossTab` sync, Standard Schema, typed DB adapters, imperative sync |
| [`@staet/history`](packages/history)   | Snapshot-based undo/redo plugin (`undo`, `redo`, `pause`/`resume`, `limit`)                                |
| [`@staet/devtools`](packages/devtools) | Redux DevTools Extension bridge                                                                            |
| `@staet/benchmarks`                    | Private bundle-size & runtime benchmark suite                                                              |

See [packages/staet/README.md](packages/staet/README.md) for usage examples and benchmarks.

## Development

Requires [Bun](https://bun.sh) and [Vite+ (`vp`)](https://viteplus.dev).

```bash
bun install
bun run build        # pack all 8 distributable packages to dist/
bun run typecheck    # TypeScript check across all workspaces
bun run test         # run test suite
bun run check        # format + lint + typecheck
bun run bench:size   # bundle-size benchmark gate
```

## Documentation

- [GLOSSARY.md](GLOSSARY.md) — domain vocabulary
- [docs/adr/](docs/adr/) — architectural decision records
- [AGENTS.md](AGENTS.md) — contributor & agent guidelines

## License

MIT © [Nabil Ghulam](https://github.com/nabilghulam)
