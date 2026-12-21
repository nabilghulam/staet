# @staet/devtools

Framework-independent Redux DevTools Extension bridge plugin for `staet` and `@staet/core`.

## Install

```bash
npm install @staet/devtools
# or
pnpm add @staet/devtools
# or
bun add @staet/devtools
```

## Quick Start

```ts
import { staet } from "@staet/react";
import { devtools } from "@staet/devtools";

const counterStore = staet(
  ({ set }) => ({
    count: 0,
    inc: () =>
      set((draft) => {
        draft.count += 1;
      }, "counter/inc"),
  }),
  {
    id: "counter",
    plugins: [devtools({ name: "Counter" })],
  },
);
```

When `scopeKey` is set (for example via `<store.Provider scopeKey={docId}>`), the connection name is formatted as `${name}:${scopeKey}`.

## Behavior

- Connects to `globalThis.__REDUX_DEVTOOLS_EXTENSION__` if present (no-op otherwise).
- Serializes `Map` as plain objects, `Set` as arrays, strips functions, and replaces circular references with `"[Circular]"`.
- Supports DevTools dispatch commands: `RESET`, `COMMIT`, `JUMP_TO_STATE`, `JUMP_TO_ACTION`, and `ROLLBACK`.
- Cleans up subscriptions on `store.destroy()`.

## Options (`DevtoolsOptions`)

| Option                | Type      | Default      | Description                                                       |
| :-------------------- | :-------- | :----------- | :---------------------------------------------------------------- |
| `name`                | `string`  | `ctx.id`     | Base store name displayed in Redux DevTools.                      |
| `enabled`             | `boolean` | `true`       | Set to `false` to disable connecting without removing the plugin. |
| `anonymousActionType` | `string`  | `"setState"` | Action label used when `set()` is called without an `actionName`. |

Exported type: `DevtoolsOptions`.
