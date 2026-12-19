# staet / @staet/*

- **Build exception**: Unlike other `packages/*`, `@staet/*` packages (`staet`, `@staet/core`, `@staet/mutative`, `@staet/proxy`, `@staet/tracked`, `@staet/persist`, `@staet/history`, `@staet/devtools`) build into `dist/` via `vp pack`. After editing any `@staet/*` package, run `vp pack` in that package folder so `dist/` stays current.
- **Keep on-demand plugins**: Never remove any `packages/@staet/*` package because it has zero importers — these packages are opt-in plugins meant to be used on demand.
- **Bundle size gate (CI-only)**: `vp run ready` does not run `@staet/benchmarks`. After changing `staet` or core runtime packages, run `bun run --filter '@staet/*' --filter staet build && bun run --filter @staet/benchmarks bench:size` (checked in `.github/workflows/ci.yml`).

## Pointers

- Usage, stores, and APIs: read the `staet` skill (`.agents/skills/staet/SKILL.md`) and [packages/@staet/staet/README.md](staet/README.md).
- Domain vocabulary: [packages/@staet/GLOSSARY.md](GLOSSARY.md).
