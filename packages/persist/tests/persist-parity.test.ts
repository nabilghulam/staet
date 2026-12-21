import { createStore } from "@staet/core";
import { describe, expect, it, vi } from "vite-plus/test";
import { createMemoryStorage, extendedCodec, persist, type StandardSchemaV1 } from "../src";

describe("@staet/persist parity features", () => {
  it("extendedCodec round-trips Map, Set, Date, RegExp, BigInt, and undefined", () => {
    const input = {
      map: new Map<string, number>([
        ["a", 1],
        ["b", 2],
      ]),
      set: new Set(["x", "y"]),
      date: new Date("2026-01-02T03:04:05.678Z"),
      regex: /hello\s+world/gi,
      big: 9_007_199_254_740_993n,
      undef: undefined,
      arr: [1, undefined, 3],
      literalTag: { __staet_t: "custom", ok: true },
    };

    const raw = extendedCodec.serialize(input);
    const out: unknown = extendedCodec.deserialize(raw);
    expect(out).toEqual(input);
    expect(typeof out === "object" && out !== null && "undef" in out).toBe(true);
  });

  it("supports custom codec in persist KV options", () => {
    const storage = createMemoryStorage();
    const s1 = createStore(() => ({ tags: new Set<string>(["a"]) }), {
      plugins: [persist({ name: "codec-test", storage, codec: extendedCodec })],
    });
    s1.set({ tags: new Set(["a", "b"]) });

    const s2 = createStore(() => ({ tags: new Set<string>() }), {
      plugins: [persist({ name: "codec-test", storage, codec: extendedCodec })],
    });
    expect(s2.tags.get()).toBeInstanceOf(Set);
    expect([...s2.tags.get()]).toEqual(["a", "b"]);
  });

  it("validates hydrated state with Standard Schema and preserves storage unless clearOnError", async () => {
    const storage = createMemoryStorage();
    await storage.setItem(
      "schema-test",
      JSON.stringify({ state: { count: "not-a-number" }, version: 0 }),
    );

    const schema: StandardSchemaV1<unknown, Partial<{ count: number }>> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: (val) => {
          if (
            typeof val === "object" &&
            val !== null &&
            "count" in val &&
            typeof val.count === "number"
          ) {
            return { value: { count: val.count } };
          }
          return { issues: [{ message: "count must be a number" }] };
        },
      },
    };

    const onError = vi.fn();
    const s1Base = createStore(() => ({ count: 5 }), {
      plugins: [persist({ name: "schema-test", storage, schema, onError })],
    });
    if (!("persist" in s1Base)) {
      throw new Error("Expected persist extension");
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- plugin extension attached at runtime
    const s1 = s1Base as unknown as {
      count: { get: () => number };
      persist: { onHydrated: (cb: () => void) => void; hasHydrated: () => boolean };
    };

    await new Promise<void>((resolve) => {
      s1.persist.onHydrated(() => resolve());
    });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(s1.count.get()).toBe(5);
    expect(s1.persist.hasHydrated()).toBe(true);
    expect(storage.getItem("schema-test")).not.toBeNull();

    const s2Base = createStore(() => ({ count: 5 }), {
      plugins: [persist({ name: "schema-test", storage, schema, onError, clearOnError: true })],
    });
    if (!("persist" in s2Base)) {
      throw new Error("Expected persist extension");
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- plugin extension attached at runtime
    const s2 = s2Base as unknown as {
      persist: { onHydrated: (cb: () => void) => void };
    };

    await new Promise<void>((resolve) => {
      s2.persist.onHydrated(() => resolve());
    });

    expect(storage.getItem("schema-test")).toBeNull();
  });

  it("syncs across tabs via BroadcastChannel without echo loops and cleans up", async () => {
    const channels = new Map<string, Set<(e: MessageEvent) => void>>();
    const OriginalBC = globalThis.BroadcastChannel;

    class MockBroadcastChannel {
      readonly name: string;
      private readonly listeners = new Set<(e: MessageEvent) => void>();
      constructor(name: string) {
        this.name = name;
        if (!channels.has(name)) {
          channels.set(name, new Set());
        }
      }
      addEventListener(_type: string, fn: (e: MessageEvent) => void) {
        this.listeners.add(fn);
        channels.get(this.name)?.add(fn);
      }
      removeEventListener(_type: string, fn: (e: MessageEvent) => void) {
        this.listeners.delete(fn);
        channels.get(this.name)?.delete(fn);
      }
      postMessage(data: unknown) {
        for (const fn of channels.get(this.name) ?? []) {
          fn(new MessageEvent("message", { data }));
        }
      }
      close() {
        for (const fn of this.listeners) {
          channels.get(this.name)?.delete(fn);
        }
        this.listeners.clear();
      }
    }

    Reflect.set(globalThis, "BroadcastChannel", MockBroadcastChannel);
    try {
      const storage = createMemoryStorage();
      const writes = vi.spyOn(storage, "setItem");

      const tabA = createStore(() => ({ count: 0 }), {
        plugins: [persist({ name: "sync-test", storage, crossTab: true })],
      });
      const tabB = createStore(() => ({ count: 0 }), {
        plugins: [persist({ name: "sync-test", storage, crossTab: true })],
      });

      tabA.set({ count: 99 });
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });

      expect(tabB.count.get()).toBe(99);
      expect(writes).toHaveBeenCalledTimes(1); // no echo write from tabB

      tabA.destroy();
      tabB.destroy();
      expect(channels.get("staet:persist:sync-test")?.size ?? 0).toBe(0);
    } finally {
      Reflect.set(globalThis, "BroadcastChannel", OriginalBC);
    }
  });
});
