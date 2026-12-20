import { createStore, shallowEqual } from "@staet/core";
import { describe, expect, it, vi } from "vite-plus/test";
import { history, type HistoryExtension } from "../src";

describe("@staet/history", () => {
  it("supports undo, redo, multi-step, and preserves actions", () => {
    const store = createStore<{ count: number; label: string; inc: () => void }>(
      ({ set }) => ({
        count: 0,
        label: "a",
        inc: () =>
          set((d) => {
            d.count += 1;
          }),
      }),
      { plugins: [history()] },
    ) as unknown as {
      count: { get: () => number };
      inc: () => void;
    } & HistoryExtension<{ count: number; label: string; inc: () => void }>;

    expect(store.history.canUndo()).toBe(false);
    expect(store.history.canRedo()).toBe(false);

    store.inc();
    store.inc();
    store.inc();
    expect(store.count.get()).toBe(3);
    expect(store.history.canUndo()).toBe(true);
    expect(store.history.getPast()).toHaveLength(3);

    store.history.undo();
    expect(store.count.get()).toBe(2);
    expect(store.history.canRedo()).toBe(true);

    store.history.undo(2);
    expect(store.count.get()).toBe(0);
    expect(store.history.canUndo()).toBe(false);

    store.history.redo(2);
    expect(store.count.get()).toBe(2);

    // Actions remain intact after undo/redo
    store.inc();
    expect(store.count.get()).toBe(3);
    expect(store.history.canRedo()).toBe(false);
  });

  it("enforces limit, partialize, equalityFn, pause/resume, and clear", () => {
    const baseStore = createStore(() => ({ count: 0, ephemeral: "x" }), {
      plugins: [
        history({
          limit: 2,
          partialize: (s) => ({ count: s.count }),
          equalityFn: shallowEqual,
        }),
      ],
    });
    const store = baseStore as typeof baseStore &
      HistoryExtension<{ count: number; ephemeral: string }>;

    store.set({ count: 1 });
    store.set({ ephemeral: "y" }); // ignored by partialize + shallowEqual
    expect(store.history.getPast()).toHaveLength(1);

    store.set({ count: 2 });
    store.set({ count: 3 });
    expect(store.history.getPast()).toHaveLength(2); // capped at limit

    store.history.pause();
    expect(store.history.isPaused()).toBe(true);
    store.set({ count: 10 });
    store.set({ count: 20 });
    expect(store.history.getPast()).toHaveLength(2);

    store.history.resume();
    expect(store.history.isPaused()).toBe(false);
    store.set({ count: 21 });
    store.history.undo();
    expect(store.count.get()).toBe(20);

    store.history.clear();
    expect(store.history.canUndo()).toBe(false);
    expect(store.history.canRedo()).toBe(false);
  });

  it("ignores persist:hydrate internal actions", () => {
    const onAfter = vi.fn();
    const baseStore = createStore(() => ({ count: 0 }), {
      plugins: [
        history(),
        {
          name: "hydrator",
          setup: (ctx) => {
            onAfter();
            ctx.core.setRaw({ count: 42 }, "persist:hydrate");
          },
        },
      ],
    });
    const store = baseStore as typeof baseStore & HistoryExtension<{ count: number }>;

    expect(onAfter).toHaveBeenCalledTimes(1);
    expect(store.count.get()).toBe(42);
    expect(store.history.canUndo()).toBe(false);
  });
});
