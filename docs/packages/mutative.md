# @staet/mutative

Minimal, zero-dependency copy-on-write immutable draft updater for plain objects, arrays, `Map`, and `Set`.

## Install

```bash
npm install @staet/mutative
# or
pnpm add @staet/mutative
# or
bun add @staet/mutative
```

## Quick Start

```ts
import { create, current, isDraft, original, rawReturn } from "@staet/mutative";

const base = {
  user: { name: "Ada", tags: new Set(["ts"]) },
  count: 0,
};

const next = create(base, (draft) => {
  draft.count += 1;
  draft.user.tags.add("react");
  console.log(isDraft(draft)); // true
  console.log(original(draft)?.count); // 0
  console.log(current(draft).count); // 1
});

console.log(base.count); // 0
console.log(next.count); // 1

// Replace a value directly without finalizing/wrapping it
const replaced = create(base, () => rawReturn({ ...base, count: 42 }));
```

## API Reference

| Export        | Signature                              | Description                                                                                                                                         |
| :------------ | :------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create`      | `<T>(base: T, recipe: Recipe<T>) => T` | Runs `recipe` against a revocable draft proxy and returns a structurally shared immutable result. Supports plain objects, arrays, `Map`, and `Set`. |
| `rawReturn`   | `<T>(value: T) => RawReturnBox<T>`     | Wraps a return value so `create` returns `value` verbatim without draft finalization.                                                               |
| `isDraft`     | `(value: unknown) => boolean`          | Returns `true` if `value` is an active draft proxy.                                                                                                 |
| `original`    | `<T>(value: T) => T \| undefined`      | Returns the unmodified base value behind a draft, or `undefined` if not a draft.                                                                    |
| `current`     | `<T>(value: T) => T`                   | Returns an immutable snapshot of a draft reflecting mutations made so far.                                                                          |
| `isRawReturn` | `(value: unknown) => boolean`          | Type guard checking whether a value was boxed by `rawReturn()`.                                                                                     |

Exported types: `Draft<T>`, `RawReturnBox<T>`, `Recipe<T>`.
