# @staet/history

Framework-independent snapshot-based undo/redo history plugin for `staet` and `@staet/core`.

## Install

```bash
npm install @staet/history
# or
pnpm add @staet/history
# or
bun add @staet/history
```

## Quick Start

```ts
import { staet } from "@staet/react";
import { history } from "@staet/history";

const editorStore = staet(() => ({ text: "", cursor: 0 }), {
  plugins: [
    history({
      limit: 100,
      partialize: (s) => ({ text: s.text }),
    }),
  ],
});

editorStore.text.set("hello");
editorStore.text.set("hello world");

editorStore.history?.canUndo(); // true
editorStore.history?.undo(); // text is "hello"
editorStore.history?.redo(); // text is "hello world"
```

Internal actions prefixed with `history:` or `persist:` are automatically ignored when recording snapshots.

## Options (`HistoryOptions<T, Snapshot>`)

| Option       | Type                     | Default          | Description                                                             |
| :----------- | :----------------------- | :--------------- | :---------------------------------------------------------------------- |
| `limit`      | `number`                 | `100`            | Maximum number of past snapshots retained (drops oldest when exceeded). |
| `partialize` | `(state: T) => Snapshot` | strips functions | Extracts the tracked snapshot from state.                               |
| `equalityFn` | `EqualityFn<Snapshot>`   | `shallowEqual`   | Skips recording a snapshot when equal to the current snapshot.          |

## Store Handle (`store.history`)

| Method      | Signature                       | Description                                              |
| :---------- | :------------------------------ | :------------------------------------------------------- |
| `undo`      | `(steps?: number) => void`      | Steps backward `steps` entries (default `1`).            |
| `redo`      | `(steps?: number) => void`      | Steps forward `steps` entries (default `1`).             |
| `canUndo`   | `() => boolean`                 | Returns `true` if `past` is non-empty.                   |
| `canRedo`   | `() => boolean`                 | Returns `true` if `future` is non-empty.                 |
| `clear`     | `() => void`                    | Empties both `past` and `future` stacks.                 |
| `pause`     | `() => void`                    | Pauses recording state changes into history.             |
| `resume`    | `() => void`                    | Resumes recording and re-baselines the current snapshot. |
| `isPaused`  | `() => boolean`                 | Returns `true` while recording is paused.                |
| `getPast`   | `() => ReadonlyArray<Snapshot>` | Returns a shallow copy of the past stack.                |
| `getFuture` | `() => ReadonlyArray<Snapshot>` | Returns a shallow copy of the future stack.              |

Exported types: `HistoryOptions`, `HistoryApi`, `HistoryExtension`.
