import { definePlugin, type StorePlugin } from "@staet/core";

export interface DevtoolsOptions {
  name?: string;
  enabled?: boolean;
  anonymousActionType?: string;
}

interface ReduxDevToolsConnection {
  init: (state: unknown) => void;
  send: (action: string, state: unknown) => void;
  subscribe: (listener: (message: DevToolsMessage) => void) => () => void;
  unsubscribe?: () => void;
}

interface DevToolsMessage {
  type: string;
  payload?: { type?: string };
  state?: string;
}

interface ReduxDevToolsExtension {
  connect: (options: { name: string }) => ReduxDevToolsConnection;
}

function serializeForDevtools(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === "function") {
    return undefined;
  }
  if (typeof value !== "object" || value === null) {
    return value;
  }
  if (seen.has(value)) {
    return "[Circular]";
  }
  seen.add(value);
  if (value instanceof Map) {
    return Object.fromEntries(
      [...value.entries()].map(([k, v]) => [String(k), serializeForDevtools(v, seen)]),
    );
  }
  if (value instanceof Set) {
    return [...value].map((v) => serializeForDevtools(v, seen));
  }
  if (Array.isArray(value)) {
    return value.map((v) => serializeForDevtools(v, seen));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v !== "function") {
      out[k] = serializeForDevtools(v, seen);
    }
  }
  return out;
}

function isReduxDevToolsExtension(value: unknown): value is ReduxDevToolsExtension {
  return (
    typeof value === "object" &&
    value !== null &&
    "connect" in value &&
    typeof value.connect === "function"
  );
}

export function devtools<T extends object>(options?: DevtoolsOptions): StorePlugin<T> {
  return definePlugin<T>({
    name: "devtools",
    setup(ctx) {
      if (options?.enabled === false) {
        return;
      }
      const rawExt: unknown = Reflect.get(globalThis, "__REDUX_DEVTOOLS_EXTENSION__");
      if (!isReduxDevToolsExtension(rawExt)) {
        return;
      }
      const ext = rawExt;

      const baseName = options?.name ?? ctx.id;
      const connection = ext.connect({
        name: ctx.scopeKey ? `${baseName}:${ctx.scopeKey}` : baseName,
      });
      const fallbackAction = options?.anonymousActionType ?? "setState";
      let ignoringTimeTravel = false;

      connection.init(serializeForDevtools(ctx.core.getRawState()));

      ctx.onAfterSet((next, _prev, actionName) => {
        if (!ignoringTimeTravel) {
          connection.send(actionName ?? fallbackAction, serializeForDevtools(next));
        }
      });

      const unsub = connection.subscribe((message) => {
        if (message.type !== "DISPATCH" || !message.payload?.type) {
          return;
        }
        const dispatchType = message.payload.type;
        if (dispatchType === "RESET") {
          ignoringTimeTravel = true;
          try {
            ctx.core.reset();
            connection.init(serializeForDevtools(ctx.core.getRawState()));
          } finally {
            ignoringTimeTravel = false;
          }
        } else if (dispatchType === "COMMIT") {
          connection.init(serializeForDevtools(ctx.core.getRawState()));
        } else if (
          (dispatchType === "JUMP_TO_STATE" ||
            dispatchType === "JUMP_TO_ACTION" ||
            dispatchType === "ROLLBACK") &&
          typeof message.state === "string"
        ) {
          ignoringTimeTravel = true;
          try {
            const parsed: unknown = JSON.parse(message.state);
            if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
              ctx.core.setRaw({ ...ctx.core.getRawState(), ...parsed }, "devtools:jump");
            }
          } finally {
            ignoringTimeTravel = false;
          }
        }
      });

      ctx.onDestroy(() => {
        unsub?.();
        connection.unsubscribe?.();
      });
    },
  });
}
