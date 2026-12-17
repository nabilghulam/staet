import { getUntracked } from "@staet/proxy";
import type { StoreCore, Unsubscribe, ValueUpdater } from "./types";

export function readPath(root: unknown, path: ReadonlyArray<string>): unknown {
  let current = root;
  for (let i = 0; i < path.length; i += 1) {
    if (typeof current !== "object" || current === null) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[path[i] as string];
  }
  return current;
}

function writePathImmutable(
  root: Record<string, unknown>,
  path: ReadonlyArray<string>,
  value: unknown,
): Record<string, unknown> {
  if (path.length === 0) {
    return value as Record<string, unknown>;
  }
  const key = path[0] as string;
  if (path.length === 1) {
    return { ...root, [key]: value };
  }
  const child = root[key];
  const nextChild = writePathImmutable(
    typeof child === "object" && child !== null ? (child as Record<string, unknown>) : {},
    path.slice(1),
    value,
  );
  return { ...root, [key]: nextChild };
}

function unwrap<T>(value: T): T {
  return typeof value === "object" && value !== null ? (getUntracked(value) ?? value) : value;
}

export function setPathValue<T extends object, Mutative extends boolean>(
  core: StoreCore<T, Mutative>,
  path: ReadonlyArray<string>,
  updater: ValueUpdater<unknown, Mutative>,
  actionName = `set:${path.join(".")}`,
): void {
  if (typeof updater === "function") {
    if (core.mutative) {
      core.set(
        ((draft: Record<string, unknown>) => {
          let parent: Record<string, unknown> = draft;
          for (let i = 0; i < path.length - 1; i += 1) {
            const next = parent[path[i] as string];
            if (typeof next !== "object" || next === null) {
              return;
            }
            parent = next as Record<string, unknown>;
          }
          const leafKey = path.at(-1) as string;
          const currentLeaf = parent[leafKey];
          const result = (updater as (v: unknown) => unknown)(currentLeaf);
          if (result !== undefined && result !== currentLeaf) {
            parent[leafKey] = unwrap(result);
          }
        }) as never,
        actionName,
      );
      return;
    }

    const currentLeaf = readPath(core.getRawState(), path);
    const nextLeaf = (updater as (v: unknown) => unknown)(currentLeaf);
    if (!Object.is(nextLeaf, currentLeaf)) {
      core.setRaw(
        writePathImmutable(
          core.getRawState() as Record<string, unknown>,
          path,
          unwrap(nextLeaf),
        ) as T,
        actionName,
      );
    }
    return;
  }

  const raw = core.getRawState() as Record<string, unknown>;
  const clean = unwrap(updater);
  if (path.length === 1) {
    const key = path[0] as string;
    if (!Object.is(raw[key], clean)) {
      core.setRaw({ ...raw, [key]: clean } as T, actionName);
    }
    return;
  }
  if (!Object.is(readPath(raw, path), clean)) {
    core.setRaw(writePathImmutable(raw, path, clean) as T, actionName);
  }
}

export interface AccessorHooks {
  use?: (
    core: StoreCore<Record<string, unknown>, boolean>,
    path: ReadonlyArray<string>,
    selector?: (value: unknown) => unknown,
    equalityFn?: (a: unknown, b: unknown) => boolean,
  ) => unknown;
}

export function createAccessorNode(
  core: StoreCore<Record<string, unknown>, boolean>,
  path: ReadonlyArray<string>,
  extra?: AccessorHooks,
): Record<PropertyKey, unknown> {
  const childCache = new Map<string, Record<PropertyKey, unknown>>();
  const actionName = `set:${path.join(".")}`;

  const base: Record<PropertyKey, unknown> = {
    get: () => readPath(core.get(), path),
    set: (updater: ValueUpdater<unknown, boolean>) =>
      setPathValue(core, path, updater, actionName),
    subscribe: (listener: (value: unknown, prev: unknown) => void): Unsubscribe => {
      let prev = readPath(core.get(), path);
      return core.subscribe((nextState) => {
        const next = readPath(nextState, path);
        if (!Object.is(prev, next)) {
          const previous = prev;
          prev = next;
          listener(next, previous);
        }
      });
    },
  };

  if (extra?.use) {
    const useHook = extra.use;
    base.use = (
      selector?: (value: unknown) => unknown,
      equalityFn?: (a: unknown, b: unknown) => boolean,
    ) => useHook(core, path, selector, equalityFn);
  }

  return new Proxy(base, {
    get(target, prop, receiver) {
      if (prop in target || typeof prop === "symbol") {
        return Reflect.get(target, prop, receiver);
      }
      const value = readPath(core.get(), [...path, prop]);
      if (typeof value === "function") {
        return value;
      }
      let child = childCache.get(prop);
      if (!child) {
        child = createAccessorNode(core, [...path, prop], extra);
        childCache.set(prop, child);
      }
      return child;
    },
  });
}
