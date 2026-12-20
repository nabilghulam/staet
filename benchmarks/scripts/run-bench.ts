import { observable } from "@legendapp/state";
import { createStore as createStaetCore } from "@staet/core";
import { create as staetCreate } from "@staet/mutative";
import { createProxy as staetProxy, isChanged as staetIsChanged } from "@staet/proxy";
import { produce as immerProduce } from "immer";
import { atom, createStore as createJotaiStore } from "jotai";
// oxlint-disable-next-line eslint/no-restricted-imports -- benchmark compares against mutative directly
import { create as mutativeCreate } from "mutative";
import { createProxy as pcProxy, isChanged as pcIsChanged } from "proxy-compare";
import { proxy as valtioProxy, snapshot as valtioSnapshot } from "valtio";
import { createStore as createZustandStore } from "zustand/vanilla";

function measure(
  name: string,
  fn: () => void,
  iterations = 25_000,
): { name: string; opsSec: number } {
  for (let i = 0; i < 1000; i += 1) {
    fn();
  }
  const start = performance.now();
  for (let i = 0; i < iterations; i += 1) {
    fn();
  }
  const elapsedMs = performance.now() - start;
  const opsSec = Math.round((iterations / elapsedMs) * 1000);
  return { name, opsSec };
}

function printSuite(title: string, results: Array<{ name: string; opsSec: number }>): void {
  console.log(`\n### ${title}`);
  console.log("| Library | ops/sec |");
  console.log("| :--- | ---: |");
  for (const r of results) {
    console.log(`| ${r.name} | ${r.opsSec.toLocaleString("en-US")} |`);
  }
}

const baseState = {
  user: {
    name: "Ada",
    prefs: { theme: "dark", fontSize: 14, sidebar: { collapsed: false, width: 280 } },
  },
  items: Array.from({ length: 100 }, (_, i) => ({ id: i, value: `item-${i}` })),
  count: 0,
};

printSuite("Draft Update (nested object)", [
  measure("@staet/mutative", () => {
    staetCreate(baseState, (d) => {
      d.user.prefs.sidebar.width = 320;
      d.count += 1;
    });
  }),
  measure("mutative", () => {
    mutativeCreate(baseState, (d) => {
      d.user.prefs.sidebar.width = 320;
      d.count += 1;
    });
  }),
  measure("immer", () => {
    immerProduce(baseState, (d) => {
      d.user.prefs.sidebar.width = 320;
      d.count += 1;
    });
  }),
]);

const nextUnrelated = { ...baseState, count: 1 };
printSuite("Proxy Track + isChanged (unrelated update)", [
  measure("@staet/proxy", () => {
    const affected = new WeakMap();
    const p = staetProxy(baseState, affected);
    const _theme = p.user.prefs.theme;
    staetIsChanged(baseState, nextUnrelated, affected, new WeakMap());
  }),
  measure("proxy-compare", () => {
    const affected = new WeakMap();
    const p = pcProxy(baseState, affected);
    const _theme = p.user.prefs.theme;
    pcIsChanged(baseState, nextUnrelated, affected, new WeakMap());
  }),
]);

const staetMut = createStaetCore(() => ({ count: 0, text: "hello" }));
const staetRaw = createStaetCore(() => ({ count: 0, text: "hello" }), { mutative: false });
const zustand = createZustandStore<{ count: number; text: string }>(() => ({
  count: 0,
  text: "hello",
}));
const jotaiStore = createJotaiStore();
const countAtom = atom(0);
const valtioState = valtioProxy({ count: 0, text: "hello" });
const legendState = observable({ count: 0, text: "hello" });

for (let i = 0; i < 10; i += 1) {
  staetMut.subscribe(() => {
    /* noop */
  });
  staetRaw.subscribe(() => {
    /* noop */
  });
  zustand.subscribe(() => {
    /* noop */
  });
  jotaiStore.sub(countAtom, () => {
    /* noop */
  });
  legendState.count.onChange(() => {
    /* noop */
  });
}

let n = 0;
printSuite("Store Flat setState (10 subscribers)", [
  measure("staet (partial set)", () => {
    staetRaw.set({ count: ++n });
  }),
  measure("staet (field .set)", () => {
    staetRaw.count.set(++n);
  }),
  measure("staet (mutative: true)", () => {
    staetMut.set((d) => {
      d.count = ++n;
    });
  }),
  measure("zustand", () => {
    zustand.setState({ count: ++n });
  }),
  measure("jotai", () => {
    jotaiStore.set(countAtom, ++n);
  }),
  measure("valtio", () => {
    valtioState.count = ++n;
    void valtioSnapshot(valtioState);
  }),
  measure("legend-state", () => {
    legendState.count.set(++n);
  }),
]);
