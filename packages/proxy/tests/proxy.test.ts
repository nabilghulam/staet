import { describe, expect, it } from "vite-plus/test";
import {
  affectedToPathList,
  createProxy,
  getUntracked,
  isChanged,
  type AffectedMap,
} from "../src/index";

describe("@staet/proxy", () => {
  it("tracks nested property reads and ignores unrelated mutations", () => {
    const prev = {
      user: { name: "Ada", prefs: { theme: "dark", fontSize: 14 } },
      count: 0,
    };
    const affected: AffectedMap = new WeakMap();
    const proxy = createProxy(prev, affected);

    expect(proxy.user.prefs.theme).toBe("dark");
    expect(getUntracked(proxy)).toBe(prev);
    expect(getUntracked(prev)).toBeNull();

    const unrelatedNext = {
      user: { name: "Ada", prefs: { theme: "dark", fontSize: 16 } },
      count: 1,
    };
    expect(isChanged(prev, unrelatedNext, affected, new WeakMap())).toBe(false);

    const changedNext = {
      user: { name: "Ada", prefs: { theme: "light", fontSize: 14 } },
      count: 0,
    };
    expect(isChanged(prev, changedNext, affected, new WeakMap())).toBe(true);
    expect(affectedToPathList(prev, affected)).toEqual([["user", "prefs", "theme"]]);
  });

  it("tracks `in` checks and `Object.keys` enumeration", () => {
    const prev: Record<string, number> = { a: 1, b: 2 };
    const affected: AffectedMap = new WeakMap();
    const proxy = createProxy(prev, affected);

    expect("a" in proxy).toBe(true);
    expect(Object.keys(proxy)).toEqual(["a", "b"]);

    expect(isChanged(prev, { a: 99, b: 2 }, affected)).toBe(false);
    expect(isChanged(prev, { a: 1, b: 2, c: 3 }, affected)).toBe(true);
  });

  it("tracks array length and element reads", () => {
    const prev = { items: [{ id: 1 }, { id: 2 }] };
    const affected: AffectedMap = new WeakMap();
    const proxy = createProxy(prev, affected);

    expect(proxy.items.length).toBe(2);
    expect(proxy.items[0]?.id).toBe(1);

    expect(isChanged(prev, { items: [{ id: 1 }, { id: 999 }] }, affected)).toBe(false);
    expect(isChanged(prev, { items: [{ id: 1 }, { id: 2 }, { id: 3 }] }, affected)).toBe(true);
    expect(isChanged(prev, { items: [{ id: 10 }, { id: 2 }] }, affected)).toBe(true);
  });

  it("tracks underlying keys read through getters", () => {
    const prev = {
      first: "Ada",
      last: "Lovelace",
      other: 1,
      get fullName() {
        return `${this.first} ${this.last}`;
      },
    };
    const affected: AffectedMap = new WeakMap();
    const proxy = createProxy(prev, affected);

    expect(proxy.fullName).toBe("Ada Lovelace");
    expect(isChanged(prev, { ...prev, other: 2 }, affected)).toBe(false);
    expect(isChanged(prev, { ...prev, first: "Grace" }, affected)).toBe(true);
  });
});
