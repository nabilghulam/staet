import { describe, expect, it, vi } from "vite-plus/test";
import { batch, createStore, definePlugin, ref } from "../src/index";

describe("@staet/core", () => {
  it("supports flat & nested accessors, draft mutations, and mutative: false", () => {
    const store = createStore<{
      count: number;
      user: { name: string; prefs: { theme: string; fontSize: number } };
      inc: () => void;
    }>(({ set }) => ({
      count: 0,
      user: { name: "Ada", prefs: { theme: "dark", fontSize: 14 } },
      inc: () =>
        set((draft) => {
          draft.count += 1;
        }),
    }));

    expect(store.count.get()).toBe(0);
    expect(store.user.prefs.theme.get()).toBe("dark");

    store.inc();
    expect(store.count.get()).toBe(1);

    store.user.set((draft) => {
      draft.prefs.theme = "light";
      draft.prefs.fontSize = 16;
    });
    expect(store.user.prefs.theme.get()).toBe("light");
    expect(store.user.prefs.fontSize.get()).toBe(16);

    store.user.prefs.theme.set("system");
    expect(store.user.prefs.theme.get()).toBe("system");

    const rawStore = createStore(() => ({ user: { name: "Ada" } }), { mutative: false });
    rawStore.user.set((prev) => ({ ...prev, name: "Grace" }));
    expect(rawStore.user.name.get()).toBe("Grace");
  });

  it("coalesces subscriber notifications inside batch()", () => {
    const store = createStore(() => ({ a: 0, b: 0 }));
    const listener = vi.fn();
    store.subscribe(listener);

    batch(() => {
      store.a.set(1);
      store.b.set(2);
      store.a.set(3);
    });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get()).toEqual({ a: 3, b: 2 });
  });

  it("wires bidirectional Substore sync cleanly", () => {
    const git = createStore<{ branch: string; setBranch: (branch: string) => void }>(({ set }) => ({
      branch: "main",
      setBranch: (branch: string) => set({ branch }),
    }));
    const workspace = createStore(() => ({
      name: "orchestratr",
      git,
    }));

    expect(workspace.git.branch.get()).toBe("main");

    git.setBranch("feat/staet");
    expect(workspace.git.branch.get()).toBe("feat/staet");

    workspace.git.branch.set("release/0.1");
    expect(git.branch.get()).toBe("release/0.1");
  });

  it("keeps sidecar refs outside reactive state", () => {
    const listener = vi.fn();
    const store = createStore<{ count: number; el: ReturnType<typeof ref<string | null>> }>(
      ({ ref: createRef }) => ({
        count: 0,
        el: createRef<string | null>(null),
      }),
    );
    store.subscribe(listener);

    expect(store.el.current).toBeNull();
    store.el.current = "div-node";
    expect(store.el.get()).toBe("div-node");
    expect(store.get().el).toBe(store.el);
    expect(listener).not.toHaveBeenCalled();

    store.count.set(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.el.current).toBe("div-node");

    const standaloneRef = ref(42);
    expect(standaloneRef.initialValue).toBe(42);
  });

  it("supports .computed(), .effects(), and typed plugins", () => {
    const log: Array<string> = [];
    const auditPlugin = definePlugin<{ count: number }, { auditLog: Array<string> }>({
      name: "audit",
      setup(ctx) {
        ctx.onAfterSet((next, prev, action) => {
          log.push(`${action ?? "set"}:${prev.count}->${next.count}`);
        });
        return { auditLog: log };
      },
    });

    const store = createStore(() => ({ count: 2 }), {
      plugins: [auditPlugin],
    })
      .computed((s) => ({ doubled: s.count * 2 }))
      .effects((s) => ({
        bump: () => s.count.set((c) => c + 1),
      }));

    expect(store.count.get()).toBe(2);
    store.effects.bump();
    expect(store.count.get()).toBe(3);
    expect(log).toEqual(["set:count:2->3"]);
  });
});
