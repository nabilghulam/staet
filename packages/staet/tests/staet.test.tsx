// @vitest-environment happy-dom
import { act, cleanup, render } from "@testing-library/react";
import { StrictMode, useContext } from "react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { staet } from "../src/index";

afterEach(() => {
  cleanup();
});

describe("staet (React)", () => {
  it("tracks nested reads on root and nested accessors without wasted renders", () => {
    const store = staet(() => ({
      user: { name: "Ada", prefs: { theme: "dark", fontSize: 14 } },
      count: 0,
    }));

    let themeRenders = 0;
    function ThemeBadge() {
      themeRenders += 1;
      const prefs = store.user.prefs.use();
      return <span data-testid="theme">{prefs.theme}</span>;
    }

    let countRenders = 0;
    function CountBadge() {
      countRenders += 1;
      const count = store.count.use();
      return <span data-testid="count">{count}</span>;
    }

    const { getByTestId } = render(
      <div>
        <ThemeBadge />
        <CountBadge />
      </div>,
    );
    expect(getByTestId("theme").textContent).toBe("dark");
    expect(getByTestId("count").textContent).toBe("0");
    expect(themeRenders).toBe(1);
    expect(countRenders).toBe(1);

    act(() => {
      store.user.set((draft) => {
        draft.prefs.fontSize = 18;
      });
    });
    expect(themeRenders).toBe(1);
    expect(countRenders).toBe(1);

    act(() => {
      store.user.prefs.theme.set("light");
    });
    expect(getByTestId("theme").textContent).toBe("light");
    expect(themeRenders).toBe(2);
    expect(countRenders).toBe(1);
  });

  it("supports selector mode, sidecar refs, computed, effects, and scoped Provider", () => {
    const store = staet<{
      count: number;
      el: ReturnType<typeof staet.ref<HTMLDivElement | null>>;
      inc: () => void;
    }>(
      ({ set, ref }) => ({
        count: 1,
        el: ref<HTMLDivElement | null>(null),
        inc: () =>
          set((draft) => {
            draft.count += 1;
          }),
      }),
      { provider: true },
    )
      .computed((s) => ({ doubled: s.count * 2 }))
      .effects((s) => ({
        useDoubled: () => s.use((state) => state.count * 2),
      }));

    function ScopedView({ testId }: { testId: string }) {
      const count = store.count.use();
      return <span data-testid={testId}>{count}</span>;
    }

    const { getByTestId } = render(
      <div>
        <store.Provider initialValue={{ count: 10 }}>
          <ScopedView testId="a" />
        </store.Provider>
        <store.Provider initialValue={{ count: 20 }}>
          <ScopedView testId="b" />
        </store.Provider>
      </div>,
    );

    expect(getByTestId("a").textContent).toBe("10");
    expect(getByTestId("b").textContent).toBe("20");
    expect(store.count.get()).toBe(1);
    expect(store.doubled.get()).toBe(2);
  });

  it("exposes full scoped StaetStore via store.useStore() and Context while keeping module actions root-bound", () => {
    const store = staet<{
      count: number;
      el: ReturnType<typeof staet.ref<string>>;
      inc: () => void;
    }>(
      ({ set, ref }) => ({
        count: 0,
        el: ref("root-ref"),
        inc: () =>
          set((draft) => {
            draft.count += 1;
          }),
      }),
      { provider: true },
    )
      .computed((s) => ({ doubled: s.count * 2 }))
      .effects((s) => ({
        useDoubled: () => s.use((state) => state.count * 2),
      }));

    let capturedA: typeof store | undefined;
    let contextA: unknown = null;
    let capturedRoot: typeof store | undefined;

    function RootProbe() {
      capturedRoot = store.useStore();
      return null;
    }

    function ScopedView({ testId }: { testId: string }) {
      const s = store.useStore();
      const fromCtx = useContext(store.Context);
      if (testId === "a") {
        capturedA = s;
        contextA = fromCtx;
      }
      const count = s.count.use();
      const doubled = s.doubled.use();
      const effectDoubled = s.effects.useDoubled();
      return (
        <span data-testid={testId}>
          {count}:{doubled}:{effectDoubled}
        </span>
      );
    }

    const { getByTestId } = render(
      <div>
        <RootProbe />
        <store.Provider initialValue={{ count: 10 }}>
          <ScopedView testId="a" />
        </store.Provider>
        <store.Provider initialValue={{ count: 20 }}>
          <ScopedView testId="b" />
        </store.Provider>
      </div>,
    );

    expect(capturedRoot).toBe(store);
    expect(capturedA).toBeDefined();
    expect(capturedA).not.toBe(store);
    expect(contextA).toBe(capturedA);
    expect(getByTestId("a").textContent).toBe("10:20:20");
    expect(getByTestId("b").textContent).toBe("20:40:40");

    // Scoped ref is isolated from root ref
    capturedA!.el.current = "scoped-a-ref";
    expect(store.el.current).toBe("root-ref");

    // Scoped action updates only scope A
    act(() => {
      capturedA!.inc();
    });
    expect(getByTestId("a").textContent).toBe("11:22:22");
    expect(getByTestId("b").textContent).toBe("20:40:40");
    expect(store.count.get()).toBe(0);

    // Module-level action stays bound to root
    act(() => {
      store.inc();
    });
    expect(store.count.get()).toBe(1);
    expect(getByTestId("a").textContent).toBe("11:22:22");
    expect(getByTestId("b").textContent).toBe("20:40:40");
  });

  it("survives StrictMode double-mount with reversible onMount without calling onDestroy", () => {
    const events: Array<string> = [];
    const store = staet<{ count: number }>(
      ({ onMount, onDestroy }) => {
        onMount(() => {
          events.push("mount");
          return () => {
            events.push("cleanup");
          };
        });
        onDestroy(() => {
          events.push("destroy");
        });
        return { count: 0 };
      },
      { provider: true },
    );

    render(
      <StrictMode>
        <store.Provider>
          <span />
        </store.Provider>
      </StrictMode>,
    );

    expect(events).toEqual(["mount", "cleanup", "mount"]);
    expect(events).not.toContain("destroy");
  });

  it("supports Activity-style unmount/remount without destroying substore sync", () => {
    const events: Array<string> = [];
    const child = staet(() => ({ label: "init" }));
    const parent = staet<{ child: typeof child }>(
      ({ onMount, onDestroy }) => {
        onMount(() => {
          events.push("mount");
          return () => {
            events.push("cleanup");
          };
        });
        onDestroy(() => {
          events.push("destroy");
        });
        return { child };
      },
      { provider: true },
    );

    let scoped: typeof parent | undefined;
    function Reader() {
      scoped = parent.useStore();
      return <span data-testid="label">{scoped.child.label.use()}</span>;
    }

    const { getByTestId } = render(
      <parent.Provider initialValue={{ child: { label: "v1" } }}>
        <Reader />
      </parent.Provider>,
    );

    expect(getByTestId("label").textContent).toBe("v1");
    expect(events).toEqual(["mount"]);

    // Simulate <Activity mode="hidden"> cleanup and mode="visible" remount on same store instance
    const unmount = scoped!.mount();
    unmount();
    expect(events).toEqual(["mount", "cleanup"]);

    scoped!.mount();
    expect(events).toEqual(["mount", "cleanup", "mount"]);
    expect(events).not.toContain("destroy");

    // Store updates still propagate after remount
    act(() => {
      scoped!.child.label.set("v2");
    });
    expect(getByTestId("label").textContent).toBe("v2");
  });
});
