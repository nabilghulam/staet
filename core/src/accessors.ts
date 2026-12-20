import { getUntracked } from "@staet/proxy";
import type { StoreCore, Unsubscribe, ValueUpdater } from "./types";

export function readPath(root: unknown, path: ReadonlyArray<string>): unknown {
  let current = root;
  for (const segment of path) {
    if (typeof current !== "object" || current === null) {
      return undefined;
    }
    current = Reflect.get(current, segment);
  }
  return current;
}

function writePathImmutable(
  root: Record<string, unknown>,
  path: ReadonlyArray<string>,
  value: unknown,
): Record<string, unknown> {
  const key = path[0];
  if (key === undefined) {
    return typeof value === "object" && value !== null ? { ...value } : {};
  }
  if (path.length === 1) {
    return { ...root, [key]: value };
  }
  const child = root[key];
  const nextChild = writePathImmutable(
    typeof child === "object" && child !== null ? { ...child } : {},
    path.slice(1),
    value,
  );
  return { ...root, [key]: nextChild };
}

export function unwrap<T>(value: T): T {
  return typeof value === "object" && value !== null ? (getUntracked(value) ?? value) : value;
}

export function setPathValue<T extends object, Mutative extends boolean>(
  core: StoreCore<T, Mutative>,
  path: ReadonlyArray<string>,
  updater: ValueUpdater<unknown, Mutative>,
  actionName = `set:${path.join(".")}`,
): void {
  if (typeof updater === "function") {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- ValueUpdater function branch
    const updateFn = updater as (v: unknown) => unknown;
    if (core.mutative) {
      core.set(
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- mutative draft updater boundary
        ((draft: Record<string, unknown>) => {
          let p: object = draft;
          for (let i = 0; i < path.length - 1; i += 1) {
            const seg = path[i];
            if (seg === undefined) {
              return;
            }
            const n: unknown = Reflect.get(p, seg);
            if (typeof n !== "object" || n === null) {
              return;
            }
            p = n;
          }
          const k = path.at(-1);
          if (k === undefined) {
            return;
          }
          const cur: unknown = Reflect.get(p, k);
          const res = updateFn(cur);
          if (res !== undefined && res !== cur) {
            Reflect.set(p, k, unwrap(res));
          }
        }) as never,
        actionName,
      );
      return;
    }
    const raw: Record<string, unknown> = Object.fromEntries(Object.entries(core.getRawState()));
    const cur = readPath(raw, path);
    const next = updateFn(cur);
    if (!Object.is(next, cur)) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- writePathImmutable preserves T shape
      core.setRaw(writePathImmutable(raw, path, unwrap(next)) as T, actionName);
    }
    return;
  }
  const raw: Record<string, unknown> = Object.fromEntries(Object.entries(core.getRawState()));
  const clean = unwrap(updater);
  if (!Object.is(readPath(raw, path), clean)) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- writePathImmutable preserves T shape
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
  computed?: (
    getCore: () => StoreCore<Record<string, unknown>, boolean>,
    read: (
      c: StoreCore<Record<string, unknown>, boolean>,
      s: Record<string, unknown>,
    ) => Record<string, unknown>,
    key: string,
  ) => () => unknown;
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
    set: (updater: ValueUpdater<unknown, boolean>) => setPathValue(core, path, updater, actionName),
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
