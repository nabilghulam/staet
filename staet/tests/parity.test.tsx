// @vitest-environment happy-dom
import { shallowEqual } from "@staet/core";
import { act, render, screen } from "@testing-library/react";
import { createElement } from "react";
// @ts-expect-error -- @types/react-dom is not installed in this workspace
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { derive } from "../src/derive";
import { storeFamily } from "../src/family";
import { staet } from "../src/staet";
import { watch } from "../src/watch";

describe("staet parity features", () => {
  it("uses getInitialState for SSR getServerSnapshot (#21)", () => {
    const store = staet(() => ({ count: 0, nested: { name: "init" } }));
    store.set({ count: 99, nested: { name: "mutated" } });

    function View() {
      const root = store.use();
      const count = store.count.use();
      const name = store.use((s) => s.nested.name);
      return createElement("div", null, `${root.count}-${count}-${name}`);
    }

    // oxlint-disable-next-line typescript/no-unsafe-assignment, typescript/no-unsafe-call -- @types/react-dom is not installed in this workspace
    const html = renderToString(createElement(View));
    expect(html).toBe("<div>0-0-init</div>");
  });

  it("computed() respects <Provider> and memoizes per state (#22)", () => {
    const selector = vi.fn((s: { count: number }) => ({
      doubled: s.count * 2,
      tripled: s.count * 3,
    }));
    const store = staet(() => ({ count: 1 }), { provider: true }).computed(selector);

    function Counter({ id }: { id: string }) {
      const d = store.doubled.use();
      const t = store.tripled.use();
      return createElement("div", { "data-testid": id }, `${d}/${t}`);
    }

    selector.mockClear();
    render(
      createElement(
        "div",
        null,
        createElement(
          store.Provider,
          { initialValue: { count: 2 } },
          createElement(Counter, { id: "a" }),
        ),
        createElement(
          store.Provider,
          { initialValue: { count: 5 } },
          createElement(Counter, { id: "b" }),
        ),
      ),
    );

    expect(screen.getByTestId("a").textContent).toBe("4/6");
    expect(screen.getByTestId("b").textContent).toBe("10/15");
    // Only once per distinct (core, state), not twice per core for doubled + tripled
    expect(selector).toHaveBeenCalledTimes(2);
  });

  it("isolates Substores across sibling <Provider> trees (#23)", () => {
    const child = staet(() => ({ value: "root" }));
    const parent = staet(() => ({ child }), { provider: true });

    function Leaf({ id }: { id: string }) {
      const value = parent.child.value.use();
      return createElement("span", { "data-testid": id }, value);
    }

    render(
      createElement(
        "div",
        null,
        createElement(
          parent.Provider,
          { initialValue: { child: { value: "first" } } },
          createElement(Leaf, { id: "p1" }),
        ),
        createElement(
          parent.Provider,
          { initialValue: { child: { value: "second" } } },
          createElement(Leaf, { id: "p2" }),
        ),
      ),
    );

    expect(screen.getByTestId("p1").textContent).toBe("first");
    expect(screen.getByTestId("p2").textContent).toBe("second");
    expect(child.value.get()).toBe("root");
  });

  it("watch() auto-tracks reads, batches across stores, handles branches & cleanup (#26)", () => {
    const a = staet(() => ({ x: 1, unused: 0, useB: true }));
    const b = staet(() => ({ y: 10 }));
    const cleanup = vi.fn();
    const seen: Array<number> = [];

    const stop = watch((get) => {
      const stateA = get(a);
      const val = stateA.useB ? stateA.x + get(b).y : stateA.x;
      seen.push(val);
      return cleanup;
    });

    expect(seen).toEqual([11]);

    a.set({ unused: 999 });
    expect(seen).toEqual([11]); // unrelated field

    staet.batch(() => {
      a.set({ x: 2 });
      b.set({ y: 20 });
    });
    expect(seen).toEqual([11, 22]); // coalesced across batch
    expect(cleanup).toHaveBeenCalledTimes(1);

    a.set({ useB: false });
    expect(seen).toEqual([11, 22, 2]);

    b.set({ y: 999 });
    expect(seen).toEqual([11, 22, 2]); // unsubscribed from b

    stop();
    expect(cleanup).toHaveBeenCalledTimes(3);
    a.set({ x: 100 });
    expect(seen).toEqual([11, 22, 2]);
  });

  it("derive() computes across stores lazily with equalityFn and React .use() (#27)", () => {
    const first = staet(() => ({ v: "Ada" }));
    const last = staet(() => ({ v: "Lovelace", ignored: 0 }));
    const compute = vi.fn(
      (get: <T>(s: { get: () => T; subscribe: (l: () => void) => () => void }) => T) => ({
        full: `${get(first).v} ${get(last).v}`,
      }),
    );

    const full = derive(compute, { equalityFn: shallowEqual });
    expect(full.get()).toEqual({ full: "Ada Lovelace" });
    expect(compute).toHaveBeenCalledTimes(1);

    // Cached while cold and unchanged
    expect(full.get()).toEqual({ full: "Ada Lovelace" });
    expect(compute).toHaveBeenCalledTimes(1);

    const listener = vi.fn();
    const unsub = full.subscribe(listener);
    last.set({ ignored: 1 });
    expect(listener).not.toHaveBeenCalled();

    first.set({ v: "Grace" });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith({ full: "Grace Lovelace" }, { full: "Ada Lovelace" });
    unsub();

    function Name() {
      return createElement("div", { "data-testid": "derived" }, full.use().full);
    }
    render(createElement(Name));
    expect(screen.getByTestId("derived").textContent).toBe("Grace Lovelace");

    act(() => {
      last.set({ v: "Hopper" });
    });
    expect(screen.getByTestId("derived").textContent).toBe("Grace Hopper");
    full.destroy();
  });

  it("storeFamily() caches, supports keyOf, remove/clear with destroy(), and LRU maxSize (#28)", () => {
    const destroyed: Array<string> = [];
    const family = storeFamily((id: string) => ({ id, destroy: () => destroyed.push(id) }), {
      maxSize: 2,
    });

    const s1 = family("a");
    expect(family("a")).toBe(s1);
    family("b");
    expect(family.size()).toBe(2);
    expect(family.has("a")).toBe(true);

    // Touch "a" so "b" becomes LRU
    family("a");
    family("c");
    expect(family.has("b")).toBe(false);
    expect(destroyed).toEqual(["b"]);
    expect(family.keys()).toEqual(["a", "c"]);

    expect(family.remove("a")).toBe(true);
    expect(family.remove("missing")).toBe(false);
    expect(destroyed).toEqual(["b", "a"]);

    family.clear();
    expect(family.size()).toBe(0);
    expect(destroyed).toEqual(["b", "a", "c"]);

    const objFamily = storeFamily(
      (p: { org: string; id: number }) => ({ key: `${p.org}:${p.id}` }),
      { keyOf: (p) => `${p.org}:${p.id}` },
    );
    expect(objFamily({ org: "acme", id: 1 })).toBe(objFamily({ org: "acme", id: 1 }));
  });
});
