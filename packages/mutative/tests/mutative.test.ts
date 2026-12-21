import { describe, expect, it } from "vite-plus/test";
import { create, current, isDraft, original, rawReturn } from "../src/index";

describe("@staet/mutative", () => {
  it("mutates nested objects with structural sharing", () => {
    const base = {
      user: { name: "Ada", prefs: { theme: "dark", fontSize: 14 } },
      untouched: { list: [1, 2, 3] },
    };

    const next = create(base, (draft) => {
      draft.user.prefs.theme = "light";
    });

    expect(next).not.toBe(base);
    expect(next.user).not.toBe(base.user);
    expect(next.user.prefs).not.toBe(base.user.prefs);
    expect(next.user.prefs.theme).toBe("light");
    expect(next.user.prefs.fontSize).toBe(14);
    expect(base.user.prefs.theme).toBe("dark");
    expect(next.untouched).toBe(base.untouched);
  });

  it("returns the exact base reference on no-op recipes", () => {
    const base = { count: 1, nested: { a: "x" } };
    const next = create(base, (draft) => {
      const _a = draft.nested.a;
      draft.count = 1;
    });
    expect(next).toBe(base);
  });

  it("supports array mutations (push, splice, index assign)", () => {
    const base = { items: [{ id: 1 }, { id: 2 }] };
    const next = create(base, (draft) => {
      draft.items.push({ id: 3 });
      const first = draft.items[0];
      if (first) {
        first.id = 10;
      }
    });

    expect(next.items).toEqual([{ id: 10 }, { id: 2 }, { id: 3 }]);
    expect(next.items[1]).toBe(base.items[1]);
    expect(base.items).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it("supports Map and Set draft mutations", () => {
    const base = {
      tags: new Set(["a", "b"]),
      users: new Map([["1", { name: "Ada" }]]),
    };

    const next = create(base, (draft) => {
      draft.tags.add("c");
      draft.tags.delete("a");
      const user = draft.users.get("1");
      if (user) {
        user.name = "Grace";
      }
      draft.users.set("2", { name: "Linus" });
    });

    expect([...next.tags]).toEqual(["b", "c"]);
    expect([...base.tags]).toEqual(["a", "b"]);
    expect(next.users.get("1")).toEqual({ name: "Grace" });
    expect(next.users.get("2")).toEqual({ name: "Linus" });
    expect(base.users.get("1")).toEqual({ name: "Ada" });
    expect(base.users.has("2")).toBe(false);
  });

  it("supports rawReturn, replacement returns, delete, isDraft, current, and original", () => {
    const base = { a: 1, b: { c: 2 }, removable: "yes" as string | undefined };
    let seenDraft = false;
    let seenOriginal: unknown;
    let seenCurrent: unknown;

    const next = create(base, (draft) => {
      seenDraft = isDraft(draft) && isDraft(draft.b) && !isDraft(base);
      seenOriginal = original(draft);
      draft.b.c = 99;
      seenCurrent = current(draft);
      delete draft.removable;
    });

    expect(seenDraft).toBe(true);
    expect(seenOriginal).toBe(base);
    expect(seenCurrent).toEqual({ a: 1, b: { c: 99 }, removable: "yes" });
    expect("removable" in next).toBe(false);
    expect(base.removable).toBe("yes");

    const raw = { a: 42, b: { c: 0 }, removable: undefined };
    expect(create(base, () => rawReturn(raw))).toBe(raw);
  });

  it("leaves non-draftable values (Date, RegExp, functions) untouched", () => {
    const createdAt = new Date("2026-01-01T00:00:00Z");
    const fn = () => 1;
    const base = { createdAt, fn, count: 0 };

    const next = create(base, (draft) => {
      draft.count = 1;
    });

    expect(next.createdAt).toBe(createdAt);
    expect(next.fn).toBe(fn);
  });

  it("finalizes draft proxies nested inside newly assigned objects, arrays, Maps, and Sets", () => {
    const base = {
      groups: { g1: { tabs: [{ id: "t1" }], open: true } } as Record<
        string,
        { tabs: Array<{ id: string }>; open: boolean }
      >,
      items: [{ id: 1 }, { id: 2 }],
      map: new Map<string, { nested: number }>([["a", { nested: 1 }]]),
      set: new Set<{ id: number }>(),
    };

    const next = create(base, (draft) => {
      // Spread objects/arrays containing nested draft proxies
      draft.groups = {
        ...draft.groups,
        g2: { tabs: [...draft.groups.g1!.tabs, { id: "t2" }], open: false },
      };
      draft.items = [...draft.items, { id: 3 }];
      draft.map.set("b", draft.map.get("a")!);
      draft.map.set("c", { nested: draft.items[0]!.id });
      draft.set.add(draft.items[0]!);
    });

    // None of the finalized values may be revoked proxies
    expect(Array.isArray(next.groups.g1!.tabs)).toBe(true);
    expect(Array.isArray(next.groups.g2!.tabs)).toBe(true);
    expect(Array.isArray(next.items)).toBe(true);
    expect(isDraft(next.groups.g1)).toBe(false);
    expect(isDraft(next.groups.g2!.tabs[0])).toBe(false);
    expect(isDraft(next.items[0])).toBe(false);
    expect(isDraft(next.map.get("b"))).toBe(false);
    expect(next.groups.g2!.tabs).toEqual([{ id: "t1" }, { id: "t2" }]);
    expect(next.map.get("b")).toEqual({ nested: 1 });
    expect([...next.set]).toEqual([{ id: 1 }]);
    expect(() => JSON.stringify(next.groups)).not.toThrow();
  });
});
