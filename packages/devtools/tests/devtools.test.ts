import { createStore } from "@staet/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { devtools } from "../src/index";

describe("@staet/devtools", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__REDUX_DEVTOOLS_EXTENSION__;
  });

  it("connects, sends actions, supports time-travel, and cleans up on destroy", () => {
    const init = vi.fn();
    const send = vi.fn();
    const unsubscribe = vi.fn();
    let dispatchHandler: ((msg: unknown) => void) | undefined;

    (globalThis as Record<string, unknown>).__REDUX_DEVTOOLS_EXTENSION__ = {
      connect: () => ({
        init,
        send,
        subscribe: (fn: (msg: unknown) => void) => {
          dispatchHandler = fn;
          return unsubscribe;
        },
      }),
    };

    const store = createStore(() => ({ count: 0 }), {
      id: "counter",
      plugins: [devtools({ name: "counter" })],
    });

    expect(init).toHaveBeenCalledWith({ count: 0 });

    store.count.set(5);
    expect(send).toHaveBeenCalledWith("set:count", { count: 5 });

    dispatchHandler?.({
      type: "DISPATCH",
      payload: { type: "JUMP_TO_STATE" },
      state: JSON.stringify({ count: 2 }),
    });
    expect(store.count.get()).toBe(2);

    store.destroy();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("labels devtools instance with scopeKey when present", () => {
    const connect = vi.fn(() => ({
      init: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(() => vi.fn()),
    }));

    (globalThis as Record<string, unknown>).__REDUX_DEVTOOLS_EXTENSION__ = { connect };

    const store = createStore(() => ({ count: 0 }), {
      id: "counter",
      scopeKey: "pane-2",
      plugins: [devtools({ name: "counter" })],
    });

    expect(connect).toHaveBeenCalledWith({ name: "counter:pane-2" });
    store.destroy();
  });
});
