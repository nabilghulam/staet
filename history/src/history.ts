import { definePlugin, shallowEqual, type EqualityFn, type StorePlugin } from "@staet/core";

export interface HistoryOptions<T extends object, Snapshot = Partial<T>> {
  limit?: number;
  partialize?: (state: T) => Snapshot;
  equalityFn?: EqualityFn<Snapshot>;
}

export interface HistoryApi<Snapshot = unknown> {
  undo: (steps?: number) => void;
  redo: (steps?: number) => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  clear: () => void;
  pause: () => void;
  resume: () => void;
  isPaused: () => boolean;
  getPast: () => ReadonlyArray<Snapshot>;
  getFuture: () => ReadonlyArray<Snapshot>;
}

export interface HistoryExtension<Snapshot = unknown> {
  readonly history: HistoryApi<Snapshot>;
}

function stripFunctions<T extends object>(state: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(state)) {
    if (typeof value !== "function") {
      out[key] = value;
    }
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- filtered own entries of T form Partial<T>
  return out as Partial<T>;
}

function isInternalAction(actionName?: string): boolean {
  return (
    actionName !== undefined &&
    (actionName.startsWith("history:") || actionName.startsWith("persist:"))
  );
}

export function history<T extends object, Snapshot = Partial<T>>(
  options?: HistoryOptions<T, Snapshot>,
): StorePlugin<T, HistoryExtension<Snapshot>> {
  return definePlugin<T, HistoryExtension<Snapshot>>({
    name: "history",
    setup(ctx) {
      const limit = options?.limit ?? 100;
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- default Snapshot = Partial<T> matches stripFunctions
      const partialize = (options?.partialize ?? stripFunctions) as (state: T) => Snapshot;
      const equalityFn: EqualityFn<Snapshot> = options?.equalityFn ?? shallowEqual;

      const past: Array<Snapshot> = [];
      const future: Array<Snapshot> = [];
      let paused = false;
      let ignoring = false;
      let currentSnapshot = partialize(ctx.core.getRawState());

      const pushPast = (entry: Snapshot) => {
        if (limit <= 0) {
          return;
        }
        past.push(entry);
        if (past.length > limit) {
          past.splice(0, past.length - limit);
        }
      };

      const applySnapshot = (snapshot: Snapshot, action: "history:undo" | "history:redo") => {
        ignoring = true;
        try {
          const base = ctx.core.getRawState();
          const next =
            typeof snapshot === "object" && snapshot !== null
              ? Object.assign({}, base, snapshot)
              : base;
          ctx.core.setRaw(next, action);
          currentSnapshot = snapshot;
        } finally {
          ignoring = false;
        }
      };

      ctx.onAfterSet((next, _prev, actionName) => {
        if (ignoring) {
          return;
        }
        const nextSnapshot = partialize(next);
        if (paused || isInternalAction(actionName)) {
          currentSnapshot = nextSnapshot;
          return;
        }
        if (equalityFn(currentSnapshot, nextSnapshot)) {
          return;
        }
        pushPast(currentSnapshot);
        future.length = 0;
        currentSnapshot = nextSnapshot;
      });

      ctx.onDestroy(() => {
        past.length = 0;
        future.length = 0;
      });

      return {
        history: {
          undo: (steps = 1) => {
            const count = Math.min(Math.max(1, Math.floor(steps)), past.length);
            if (count === 0) {
              return;
            }
            let target = currentSnapshot;
            for (let i = 0; i < count; i += 1) {
              const popped = past.pop();
              if (popped === undefined) {
                break;
              }
              future.push(target);
              target = popped;
            }
            applySnapshot(target, "history:undo");
          },
          redo: (steps = 1) => {
            const count = Math.min(Math.max(1, Math.floor(steps)), future.length);
            if (count === 0) {
              return;
            }
            let target = currentSnapshot;
            for (let i = 0; i < count; i += 1) {
              const popped = future.pop();
              if (popped === undefined) {
                break;
              }
              past.push(target);
              target = popped;
            }
            applySnapshot(target, "history:redo");
          },
          canUndo: () => past.length > 0,
          canRedo: () => future.length > 0,
          clear: () => {
            past.length = 0;
            future.length = 0;
          },
          pause: () => {
            paused = true;
          },
          resume: () => {
            paused = false;
            currentSnapshot = partialize(ctx.core.getRawState());
          },
          isPaused: () => paused,
          getPast: () => past.slice(),
          getFuture: () => future.slice(),
        },
      };
    },
  });
}
