# staet / @staet/*

In-house reactive client-state library family (`staet`, `@staet/core`, `@staet/mutative`, `@staet/proxy`, `@staet/tracked`, `@staet/persist`, `@staet/history`, `@staet/devtools`) plus `@staet/benchmarks`.

- **Build contract**: unlike source-only `packages/*`, all 8 distributable `@staet/*` packages pack via `vp pack` into `dist/` (`.mjs` + `.d.mts`). Run `bun run build:staet` (or `vp -C packages/@staet/<pkg> pack`) after editing so consumers see fresh declarations and bundles.
- **Public API & zero-React core**: `staet` exports `.`, `./watch`, `./derive`, and `./family`. `@staet/core`, `@staet/mutative`, `@staet/proxy`, `@staet/history`, and `@staet/devtools` must stay zero-React (enforced by their ES2023 tsconfigs). `react` stays a peer dependency of `staet` and `@staet/tracked` — never bundle React.
- **Opt-in plugins**: never remove any `packages/@staet/*` package because it has zero current importers.
- **Lint boundary**: `packages/@staet/**` is exempt from consumer-only state restrictions; `staet` and `@staet/tracked` retain native `react/rules-of-hooks` and `react/exhaustive-deps`.
- **Bundle-size gate**: after changing `staet` or core runtime packages, run `bun run build:staet && vp run --filter @staet/benchmarks bench:size`.

## Pointers

- Usage, `<Provider>`, and ADR 0005 lifecycle: `.agents/skills/staet/SKILL.md` · [packages/@staet/staet/README.md](staet/README.md)
- Vocabulary & ADRs: [GLOSSARY.md](GLOSSARY.md) · `docs/adr/`
