# Minimal In-House `@staet/{mutative,proxy,tracked}` Primitives

`@orchestratr/sustain` bundled `mutative` (40.2 KB), `proxy-compare` (10.1 KB), and `react-tracked` (1.57 KB) via a non-standard `inlinedDependencies` field while using only a tiny fraction of their APIs (2-arg `create`, `rawReturn`, `isDraft`, `createProxy`, `isChanged`, `getUntracked`, and `createTrackedSelector`). We decided to replace all three with purpose-built, publishable `@staet/mutative`, `@staet/proxy`, and `@staet/tracked` packages tailored strictly to what `staet` needs: plain objects, arrays, `Map`, and `Set` copy-on-write drafts without patches or auto-freeze; minimal property-access tracking; and a React 18+ `useSyncExternalStore`-native tracked hook without `useReducer` force-updates or per-render `useEffect` overhead.

## Considered Options

- **Keep upstream `mutative` + `proxy-compare` + `react-tracked` as peer/direct dependencies**: Rejected because upstream `mutative` carries patches, strict mode, auto-freeze, and currying bloat (~40 KB raw), `react-tracked` relies on `useReducer` + unconditional `useEffect` per render, and we want tight end-to-end control over bundle size (<= 6.5 KB gzip total for `staet`) and benchmark performance.
- **Keep upstream `mutative` only and replace `proxy-compare`/`react-tracked`**: Rejected because `mutative` alone accounted for 18.6% of the entire bundle and 78% of all bundled third-party code.

## Consequences

- We own copy-on-write and proxy-tracking edge cases (nested drafts, `Map`/`Set` iteration, getter `receiver` binding, React 18/19 StrictMode and Concurrent rendering), so each primitive package must carry thorough unit tests and head-to-head benchmarks against upstream `mutative`, `immer`, `proxy-compare`, and `react-tracked`.
- Features intentionally omitted from `@staet/mutative` (JSON patches, `enableAutoFreeze`, `strict`, `mark`, currying) are out of scope unless a future ADR revisits them.
