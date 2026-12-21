# @staet/proxy

Minimal, zero-dependency property-access tracking proxy and shallow-path change comparator.

## Install

```bash
npm install @staet/proxy
# or
pnpm add @staet/proxy
# or
bun add @staet/proxy
```

## Quick Start

```ts
import { affectedToPathList, createProxy, isChanged } from "@staet/proxy";

const prev = { user: { name: "Ada", role: "admin" }, count: 0 };
const affected = new WeakMap();
const proxyCache = new WeakMap();

const tracked = createProxy(prev, affected, proxyCache);
console.log(tracked.user.name); // records user.name only

const unrelated = { ...prev, count: 1 };
isChanged(prev, unrelated, affected); // false

const relevant = { ...prev, user: { ...prev.user, name: "Grace" } };
isChanged(prev, relevant, affected); // true

affectedToPathList(prev, affected); // [["user", "name"]]
```

## API Reference

| Export               | Signature                                                                    | Description                                                                                                  |
| :------------------- | :--------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| `createProxy`        | `<T>(obj: T, affected: AffectedMap, cache?: ProxyCache) => T`                | Wraps `obj` in a read-tracking proxy that records accessed keys, `in` checks, and `ownKeys` into `affected`. |
| `isChanged`          | `(prevObj, nextObj, affected: AffectedMap, cache?: CompareCache) => boolean` | Returns `true` only if any property path recorded in `affected` changed between `prevObj` and `nextObj`.     |
| `getUntracked`       | `<T>(obj: T) => T \| null`                                                   | Unwraps a tracking proxy to its underlying object (or returns `null` if not proxied).                        |
| `isTrackable`        | `(value: unknown) => value is object`                                        | Returns `true` if `value` is eligible for property-access tracking.                                          |
| `affectedToPathList` | `(obj: unknown, affected: AffectedMap) => Array<Array<PropertyKey>>`         | Converts an `AffectedMap` into a list of accessed property paths (useful for debugging/tests).               |

Exported types: `AffectedMap`, `AffectedRecord`, `CompareCache`, `ProxyCache`.
