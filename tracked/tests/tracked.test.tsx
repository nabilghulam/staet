// @vitest-environment happy-dom
import { act, cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { useTrackedStore } from "../src/index";

afterEach(() => {
  cleanup();
});

function createMiniStore<T>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set: (next: T) => {
      state = next;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

describe("@staet/tracked", () => {
  it("skips re-renders on unrelated updates and re-renders on tracked nested updates", () => {
    const store = createMiniStore({
      user: { name: "Ada", prefs: { theme: "dark", fontSize: 14 } },
      count: 0,
    });

    let renders = 0;
    function ThemeView() {
      renders += 1;
      const state = useTrackedStore(store.subscribe, store.get);
      return <span data-testid="theme">{state.user.prefs.theme}</span>;
    }

    const { getByTestId } = render(<ThemeView />);
    expect(getByTestId("theme").textContent).toBe("dark");
    expect(renders).toBe(1);

    act(() => {
      store.set({
        user: { name: "Ada", prefs: { theme: "dark", fontSize: 16 } },
        count: 1,
      });
    });
    expect(renders).toBe(1);

    act(() => {
      store.set({
        user: { name: "Ada", prefs: { theme: "light", fontSize: 16 } },
        count: 1,
      });
    });
    expect(getByTestId("theme").textContent).toBe("light");
    expect(renders).toBe(2);
  });

  it("handles StrictMode and dynamic conditional branches cleanly", () => {
    const store = createMiniStore({ mode: "a" as "a" | "b", a: 1, b: 10 });
    let renders = 0;

    function BranchView() {
      renders += 1;
      const state = useTrackedStore(store.subscribe, store.get);
      return <span data-testid="val">{state.mode === "a" ? state.a : state.b}</span>;
    }

    const { getByTestId } = render(
      <StrictMode>
        <BranchView />
      </StrictMode>,
    );
    expect(getByTestId("val").textContent).toBe("1");
    const afterMount = renders;

    act(() => {
      store.set({ mode: "a", a: 1, b: 20 });
    });
    expect(renders).toBe(afterMount);

    act(() => {
      store.set({ mode: "b", a: 1, b: 20 });
    });
    expect(getByTestId("val").textContent).toBe("20");
    const afterSwitch = renders;

    act(() => {
      store.set({ mode: "b", a: 999, b: 20 });
    });
    expect(renders).toBe(afterSwitch);
  });
});
