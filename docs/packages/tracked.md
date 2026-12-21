# @staet/tracked

Minimal React 19 `useSyncExternalStore` hook that automatically tracks accessed properties via `@staet/proxy` so components only re-render when the properties they actually read change.

## Install

```bash
npm install @staet/tracked
# or
pnpm add @staet/tracked
# or
bun add @staet/tracked
```

> [!NOTE]
> Requires `react` (`^19.0.0`) as a peer dependency.

## Quick Start

```tsx
import { useTrackedStore } from "@staet/tracked";

function Profile({ store }: { store: MyStore }) {
  const state = useTrackedStore(store.subscribe, store.get);
  // Only re-renders when state.user.name changes
  return <h1>{state.user.name}</h1>;
}
```

## API Reference

| Export                  | Signature                                              | Description                                                                                                                                 |
| :---------------------- | :----------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------ |
| `useTrackedStore`       | `<T>(subscribe, getSnapshot, getServerSnapshot?) => T` | Subscribes to any external store via `useSyncExternalStore` and returns a tracking proxy that skips re-renders for unread property changes. |
| `createTrackedSelector` | `<State>(useSelector) => () => State`                  | Wraps an existing selector hook (e.g. from Zustand/Redux) to produce a tracked state hook.                                                  |
| `getUntracked`          | `<T>(obj: T) => T \| null`                             | Re-exported from `@staet/proxy` to unwrap a tracked snapshot when passing raw objects to non-tracked code.                                  |
