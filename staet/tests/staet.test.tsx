// @vitest-environment happy-dom
import { act, cleanup, render } from "@testing-library/react";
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
});
