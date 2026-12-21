import { createStore } from "@staet/core";
import { describe, expect, it, vi } from "vite-plus/test";
import { createMemoryStorage, persist, sanitizeHydrated } from "../src/index";

describe("@staet/persist", () => {
  it("hydrates synchronously from key-value storage and persists updates", () => {
    const storage = createMemoryStorage();
    void storage.setItem("prefs", JSON.stringify({ state: { theme: "light" }, version: 0 }));

    const store = createStore(() => ({ theme: "dark", count: 0 }), {
      plugins: [
        persist({
          name: "prefs",
          storage,
          partialize: (s) => ({ theme: s.theme }),
        }),
      ],
    });

    expect(store.theme.get()).toBe("light");
    expect(store.count.get()).toBe(0);

    store.theme.set("system");
    const saved = storage.getItem("prefs");
    expect(saved).toBe(JSON.stringify({ state: { theme: "system" }, version: 0 }));
  });

  it("supports typed async Drizzle-style { get, set, remove } without echo loops", async () => {
    const dbSet = vi.fn(async () => {
      /* noop */
    });
    const dbRemove = vi.fn(async () => {
      /* noop */
    });
    const dbGet = vi.fn(async () => ({ theme: "ocean" }));

    const store = createStore<{ theme: string; draft: string }>(
      () => ({ theme: "dark", draft: "" }),
      {
        plugins: [
          persist<{ theme: string; draft: string }>({
            partialize: (s) => ({ theme: s.theme }),
            get: dbGet,
            set: dbSet,
            remove: dbRemove,
          }),
        ],
      },
    );

    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
    expect(store.theme.get()).toBe("ocean");
    // Hydration MUST NOT echo back to dbSet!
    expect(dbSet).not.toHaveBeenCalled();

    store.theme.set("forest");
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
    expect(dbSet).toHaveBeenCalledTimes(1);
    expect(dbSet).toHaveBeenCalledWith({ theme: "forest" }, { theme: "dark" });
  });

  it("supports imperative ({ hydrate, subscribe }) custom sync without echo loops", () => {
    const pushed: Array<unknown> = [];
    let triggerRemote: ((partial: { count: number }) => void) | undefined;

    const store = createStore(() => ({ count: 0 }), {
      plugins: [
        persist(({ hydrate, subscribe }) => {
          triggerRemote = hydrate;
          return subscribe((next) => {
            pushed.push(next.count);
          });
        }),
      ],
    });

    triggerRemote?.({ count: 42 });
    expect(store.count.get()).toBe(42);
    expect(pushed).toEqual([]);

    store.count.set(43);
    expect(pushed).toEqual([43]);
  });

  it("sanitizes prototype-pollution keys from hydrated payloads", () => {
    const parsed: unknown = JSON.parse('{"__proto__":{"polluted":true},"safe":"ok"}');
    if (typeof parsed !== "object" || parsed === null) {
      throw new Error("Expected object");
    }
    const clean = sanitizeHydrated(parsed);
    expect(clean).toEqual({ safe: "ok" });
    expect(Reflect.get({}, "polluted")).toBeUndefined();
  });

  it("namespaces storage keys with scopeKey and warns in dev on duplicate active keys", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {
      /* suppress test output */
    });
    const storage = createMemoryStorage();

    const storeA = createStore(() => ({ count: 1 }), {
      scopeKey: "tab-a",
      plugins: [persist({ name: "counter", storage })],
    });
    const storeB = createStore(() => ({ count: 2 }), {
      scopeKey: "tab-b",
      plugins: [persist({ name: "counter", storage })],
    });

    const unmountA = storeA.mount();
    const unmountB = storeB.mount();

    storeA.count.set(10);
    storeB.count.set(20);
    expect(storage.getItem("counter:tab-a")).toBe(
      JSON.stringify({ state: { count: 10 }, version: 0 }),
    );
    expect(storage.getItem("counter:tab-b")).toBe(
      JSON.stringify({ state: { count: 20 }, version: 0 }),
    );
    expect(warnSpy).not.toHaveBeenCalled();

    // StrictMode unmount + remount of same scope does NOT warn
    unmountA();
    storeA.mount();
    expect(warnSpy).not.toHaveBeenCalled();

    // Duplicate active key warns
    const storeDup = createStore(() => ({ count: 3 }), {
      scopeKey: "tab-b",
      plugins: [persist({ name: "counter", storage })],
    });
    const unmountDup = storeDup.mount();
    expect(warnSpy).toHaveBeenCalledTimes(1);

    unmountDup();
    unmountB();
    storeA.destroy();
    storeB.destroy();
    storeDup.destroy();
    warnSpy.mockRestore();
  });
});
