import { describe, expect, it, vi } from "vite-plus/test";
import { createStore, shallowEqual } from "../src";

describe("@staet/core parity features", () => {
  it("supports subscribe selector overload and fireImmediately", () => {
    const store = createStore(() => ({ count: 0, text: "hi", pair: { a: 1, b: 2 } }));
    const listener = vi.fn();

    const unsub = store.subscribe((s) => s.count, listener, { fireImmediately: true });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith(0, 0);

    store.set({ text: "bye" });
    expect(listener).toHaveBeenCalledTimes(1);

    store.set({ count: 5 });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(5, 0);

    unsub();
    store.set({ count: 6 });
    expect(listener).toHaveBeenCalledTimes(2);

    const shallowListener = vi.fn();
    store.subscribe((s) => ({ a: s.pair.a }), shallowListener, { equalityFn: shallowEqual });
    store.set({ pair: { a: 1, b: 99 } });
    expect(shallowListener).not.toHaveBeenCalled();
    store.set({ pair: { a: 2, b: 99 } });
    expect(shallowListener).toHaveBeenCalledTimes(1);
  });

  it("isolates nested Substores when isolateSubstores is true and destroys them with parent", () => {
    const onDestroy = vi.fn();
    const leaf = createStore(() => ({ n: 1 }), {
      plugins: [
        {
          name: "track",
          setup: (ctx) => {
            ctx.onDestroy(onDestroy);
          },
        },
      ],
    });
    const mid = createStore(() => ({ leaf }));
    const makeParent = (isolate: boolean) =>
      createStore(() => ({ mid }), { isolateSubstores: isolate });

    const p1 = makeParent(true);
    const p2 = makeParent(true);

    p1.mid.leaf.set({ n: 10 });
    expect(p1.mid.leaf.n.get()).toBe(10);
    expect(p2.mid.leaf.n.get()).toBe(1);
    expect(leaf.n.get()).toBe(1);

    p1.destroy();
    expect(onDestroy).toHaveBeenCalledTimes(1);
    expect(p2.mid.leaf.n.get()).toBe(1);
    p2.destroy();
    expect(onDestroy).toHaveBeenCalledTimes(2);
  });

  it("does not leak revoked draft proxies when returning partial or nested updates", () => {
    const store = createStore(() => ({
      groups: { g1: { tabs: [{ id: "a" }] } } as Record<string, { tabs: Array<{ id: string }> }>,
      items: [{ id: 1 }],
    }));

    // Returning a partial object from set((draft) => ({ ... }))
    store.set((draft) => ({
      groups: { ...draft.groups, g2: { tabs: [...draft.groups.g1!.tabs, { id: "b" }] } },
    }));

    // Returning a spread array from field.set((prev) => [...prev, ...])
    store.items.set((prev) => [...prev, { id: 2 }]);

    const state = store.get();
    expect(Array.isArray(state.groups.g1!.tabs)).toBe(true);
    expect(Array.isArray(state.groups.g2!.tabs)).toBe(true);
    expect(Array.isArray(state.items)).toBe(true);
    expect(() => JSON.stringify(state)).not.toThrow();
  });
});
