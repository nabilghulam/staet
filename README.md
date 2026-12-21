# staet

Lightweight reactive state management for React and TypeScript with automatic property tracking (`@staet/tracked` + `@staet/proxy`), copy-on-write draft updates (`@staet/mutative`), lazy nested accessors, substores, sidecar refs, scoped `<Provider>` lifecycle, tree-shakeable subpath helpers (`staet/watch`, `staet/derive`, `staet/family`), and opt-in plugins (`@staet/persist`, `@staet/history`, `@staet/devtools`).

## Packages

| Package                                          | Role                                                                                                                                                               |
| :----------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`staet`](packages/staet/README.md)              | Main React package (`staet`, `staet.ref`, `<Provider>`, `batch`, `ref`, `rawReturn`, `shallowEqual`, `definePlugin`, SSR-safe) + `./watch`, `./derive`, `./family` |
| [`@staet/core`](packages/core/README.md)         | Zero-React vanilla store engine                                                                                                                                    |
| [`@staet/mutative`](packages/mutative/README.md) | Copy-on-write drafts (Objects, Arrays, `Map`, `Set`)                                                                                                               |
| [`@staet/proxy`](packages/proxy/README.md)       | Minimal property-access tracker                                                                                                                                    |
| [`@staet/tracked`](packages/tracked/README.md)   | React 19+ `useSyncExternalStore` tracked hook                                                                                                                      |
| [`@staet/persist`](packages/persist/README.md)   | KV storage (`codec`/`extendedCodec`), `crossTab` sync, Standard Schema, typed DB adapters, imperative sync                                                         |
| [`@staet/history`](packages/history/README.md)   | Snapshot-based undo/redo plugin (`undo`, `redo`, `pause`/`resume`, `limit`)                                                                                        |
| [`@staet/devtools`](packages/devtools/README.md) | Redux DevTools Extension bridge                                                                                                                                    |
| `@staet/benchmarks`                              | Private bundle-size & runtime benchmark suite                                                                                                                      |

See [packages/staet/README.md](packages/staet/README.md) for the complete API guide, examples, and benchmarks.

## Agent Skill

Install the `staet` skill for AI coding agents:

```bash
npx skills add https://github.com/nabilghulam/staet
```

Source lives in [`skills/staet/SKILL.md`](skills/staet/SKILL.md) with progressive reference guides under `skills/staet/references/`.

## Development

Requires [Bun](https://bun.sh) and [Vite+ (`vp`)](https://viteplus.dev).

```bash
bun install
bun run build        # pack all 8 distributable packages to dist/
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
