# staet / @staet/*

Standalone reactive client-state library family (`staet`, `@staet/core`, `@staet/mutative`, `@staet/proxy`, `@staet/tracked`, `@staet/persist`, `@staet/history`, `@staet/devtools`) plus `@staet/benchmarks`.

- **Build contract**: all 8 distributable packages pack via `vp pack` into `dist/` (`.mjs` + `.d.mts`). Run `bun run build` (or `vp -C packages/<pkg> pack`) after editing so consumers see fresh declarations and bundles.
- **Public API & zero-React core**: `staet` exports `.`, `./watch`, `./derive`, and `./family`. `@staet/core`, `@staet/mutative`, `@staet/proxy`, `@staet/history`, `@staet/devtools`, and `@staet/persist` must stay zero-React (enforced by their ES2023 tsconfigs and Oxlint `no-restricted-imports`). `react` stays a peer dependency of `staet` and `@staet/tracked` — never bundle React.
- **Opt-in plugins**: never remove any `packages/*` package because it has zero current importers.
- **Bundle-size gate**: after changing `staet` or core runtime packages, run `bun run build && bun run bench:size`.

## Pointers

- Usage & API docs: [packages/staet/README.md](packages/staet/README.md)
- Vocabulary & ADRs: [GLOSSARY.md](GLOSSARY.md) · [docs/adr/](docs/adr/)
