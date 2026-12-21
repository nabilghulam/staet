# staet 0.1.0 npm Publish Readiness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the CI/Release workflow ordering, defer JSR from the `0.1.0` critical path, verify the full local release gate (build, check, test, pack, bundle size), and leave the repo ready to commit and tag `v0.1.0` for npm OIDC publishing.

**Architecture:** Both `.github/workflows/ci.yml` and `.github/workflows/release.yml` must run `bun run build` before `bun run check` and `bun run test` because workspace imports resolve to `dist/`. JSR jobs are gated off for `0.1.0` without deleting `deno.json` or `packages/*/jsr.json`, keeping the change minimal and reversible.

**Tech Stack:** Bun 1.4.4, Vite+ (`vp`), TypeScript, Oxlint, Vitest, GitHub Actions, npm OIDC (`npm-publish` environment), `publint`, `@arethetypeswrong/cli`.

**Spec:** [docs/superpowers/specs/2026-12-21-npm-publish-readiness-design.md](../specs/2026-12-21-npm-publish-readiness-design.md)

## Global Constraints

- `bun run build` must run before `bun run check` and `bun run test` on a clean checkout.
- Zero-React packages (`@staet/core`, `@staet/mutative`, `@staet/proxy`, `@staet/history`, `@staet/devtools`, `@staet/persist`) and `react` peer-dependency rules remain untouched.
- OpenSSF Scorecard essentials stay intact: `SECURITY.md`, `.github/dependabot.yml`, `.github/workflows/scorecard.yml`, SHA-pinned Actions, least-privilege permissions, `persist-credentials: false`, and `actions/attest-build-provenance`.
- JSR (`deno.json` and `packages/*/jsr.json`) stays in the repo untouched for a future follow-up, but must not block `0.1.0` CI or Release.
- Do not tag `v0.1.0` or push until the user confirms external GitHub/npm OIDC setup.

## Review Focus

- **Clean checkout without `dist/`:** Moving `bun run build` before `bun run check` and `bun run test` must prevent the `Cannot find module '/packages/proxy/dist/index.mjs'` failure seen when `dist/` is missing or mid-build.
- **Publish command compatibility on Node 22:** `release.yml` currently defaults to `npm stage publish "$tgz" --access public`; verify whether that subcommand exists in the npm version bundled with Node 22 and switch default/command to `npm publish "$tgz" --access public` if not (gated by the `npm-publish` GitHub environment).
- **JSR non-blocking on tag push:** `publish-jsr` in `release.yml` currently triggers whenever `github.event_name == 'push'`; gating it off prevents a `v0.1.0` tag push from failing before JSR scopes/OIDC are set up.
- **Tarball & bundle-size gate:** Running `bun run build && bun run verify:pack && bun run bench:size` sequentially must pass with zero regressions and no leaked internal files (`docs/`, `tests/`, `benchmarks/`, `skills/`, `.github/`).
- **Uncommitted release work:** All modified/untracked release files should be reviewed via `git status --short` before committing so no stray scratch files (including untracked artifacts if unwanted) slip into the release commit.

---

### Task 1: Fix workflow step ordering and defer JSR in `ci.yml`

**Files:**

- Modify: `.github/workflows/ci.yml`

- [ ] **Step 1: Reorder `Build all publishable packages` before `Run checks` and `Run tests`**
      In `.github/workflows/ci.yml`, move the `bun run build` step immediately after `Install dependencies`, ahead of `bun run check` and `bun run test`, keeping `bun run verify:pack`, `bun audit --prod`, and advisory `bun audit` after tests.

- [ ] **Step 2: Gate `jsr-dry-run` so it does not block `0.1.0` CI**
      In `.github/workflows/ci.yml`, disable the `jsr-dry-run` job from failing PR/main CI for now (e.g., `if: false` or `workflow_dispatch`-only with a brief comment noting JSR is deferred past `0.1.0`).

- [ ] **Step 3: Validate YAML syntax**
      Run: `ruby -ryaml -e 'YAML.load_file(".github/workflows/ci.yml"); puts "OK"'`
      Expected: `OK`

### Task 2: Fix workflow step ordering, check `npm stage publish`, and defer JSR in `release.yml`

**Files:**

- Modify: `.github/workflows/release.yml`

- [ ] **Step 1: Reorder `Build packages` before `Run checks` and `Run tests` in the `verify` job**
      In `.github/workflows/release.yml`, move the `bun run build` step immediately after `Install dependencies`, ahead of `bun run check` and `bun run test`, keeping `bun run verify:pack` and `bun audit --prod` after tests.

- [ ] **Step 2: Check `npm stage publish` availability locally**
      Run: `npm --version && npm stage --help 2>&1 | head -n 5`
      If `npm stage` is not a valid subcommand (or exits non-zero), update `release.yml` so the `mode` input defaults to `publish` (or remove the `stage` branch and run `npm publish "$tgz" --access public`, gated by the `npm-publish` GitHub environment). If it _is_ valid, keep it and note the npm version required.

- [ ] **Step 3: Defer `publish-jsr` from `v*` tag pushes**
      In `.github/workflows/release.yml`, change `publish-jsr`'s `if:` condition from `${{ github.event_name == 'push' || inputs.publish_jsr == true }}` to `${{ github.event_name == 'workflow_dispatch' && inputs.publish_jsr == true }}` and change the `publish_jsr` input default to `false`.

- [ ] **Step 4: Validate YAML syntax**
      Run: `ruby -ryaml -e 'YAML.load_file(".github/workflows/release.yml"); puts "OK"'`
      Expected: `OK`

### Task 3: Run full sequential local release verification

**Files:**

- None (verification only)

- [ ] **Step 1: Run clean build, check, test, pack, audit, and bundle-size gate sequentially**
      Run: `bun run build && bun run check && bun run test && bun run verify:pack && bun audit --prod && bun run bench:size`
      Expected:
  - `build`: `8/8 successful`
  - `check`: `0 errors`, `10/10 successful`
  - `test`: `11 passed (11)`, `47 passed (47)`
  - `verify:pack`: `[PASS]` for all 8 packages
  - `audit --prod`: `No vulnerabilities found`
  - `bench:size`: completes with exit code 0

- [ ] **Step 2: Report git status and external user checklist**
      Run: `git status --short`
      Present the exact remaining manual steps for the user (verify npm package/scope names are free, create the `npm-publish` GitHub environment, configure npm Trusted Publishing / OIDC for all 8 packages, commit & push to `main`, confirm CI is green, then push tag `v0.1.0`). Do **not** push or tag.
