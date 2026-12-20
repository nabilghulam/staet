import {
  createMapSetTraps,
  getDraftState,
  getDraftType,
  isPlainObject,
  isRawReturn,
  latest,
  markChanged,
  shallowCopy,
  trackAssigned,
} from "./helpers";
import {
  DRAFT_MAP,
  DRAFT_SET,
  DRAFT_STATE,
  RAW_RETURN,
  type DraftState,
  type RawReturnBox,
  type Recipe,
} from "./types";

function createDraftProxy(
  base: unknown,
  parent: DraftState | undefined,
  revokers: Array<() => void>,
): unknown {
  const type = getDraftType(base);
  if (type === -1) {
    return base;
  }
  const state: DraftState = {
    t: type,
    b: base,
    c: undefined,
    p: parent,
    m: false,
    f: false,
    d: undefined,
    a: undefined,
    x: undefined,
    r: () => {
      /* assigned below */
    },
  };

  const createChild = (value: unknown, owner: DraftState) =>
    createDraftProxy(value, owner, revokers);

  const handler: ProxyHandler<DraftState> =
    type === DRAFT_MAP || type === DRAFT_SET
      ? createMapSetTraps(createChild)
      : {
          get(s, prop, receiver) {
            if (prop === DRAFT_STATE) {
              return s;
            }
            const ex = s.d?.get(prop);
            if (ex) {
              return ex.x;
            }
            const target = latest(s);
            const v: unknown =
              typeof target === "object" && target !== null
                ? Reflect.get(target, prop, receiver)
                : undefined;
            if (getDraftState(v) || getDraftType(v) === -1) {
              return v;
            }
            const child = createChild(v, s);
            const cs = getDraftState(child);
            if (cs) {
              (s.d ??= new Map()).set(prop, cs);
            }
            return child;
          },
          set(s, prop, v) {
            const src = latest(s);
            if (
              typeof src === "object" &&
              src !== null &&
              Object.is(Reflect.get(src, prop), v) &&
              (v !== undefined || prop in src)
            ) {
              return true;
            }
            markChanged(s);
            trackAssigned(s, prop, v);
            if (typeof s.c === "object" && s.c !== null) {
              Reflect.set(s.c, prop, v);
            }
            return true;
          },
          deleteProperty(s, prop) {
            const src = latest(s);
            if (typeof src !== "object" || src === null || !(prop in src)) {
              return true;
            }
            markChanged(s);
            s.d?.delete(prop);
            s.a?.delete(prop);
            return typeof s.c === "object" && s.c !== null
              ? Reflect.deleteProperty(s.c, prop)
              : true;
          },
          has: (s, prop) => {
            const src = latest(s);
            return typeof src === "object" && src !== null && prop in src;
          },
          ownKeys: (s) => {
            const src = latest(s);
            return typeof src === "object" && src !== null ? Reflect.ownKeys(src) : [];
          },
          getOwnPropertyDescriptor(s, prop) {
            const src = latest(s);
            const desc =
              typeof src === "object" && src !== null
                ? Reflect.getOwnPropertyDescriptor(src, prop)
                : undefined;
            if (desc) {
              desc.configurable = true;
            }
            return desc;
          },
          getPrototypeOf: (s) => {
            const proto: unknown = Object.getPrototypeOf(s.b);
            return typeof proto === "object" ? proto : null;
          },
        };

  const { proxy, revoke } = Proxy.revocable(state, handler);
  state.x = proxy;
  state.r = revoke;
  revokers.push(revoke);
  return proxy;
}

function finalizeSet(set: Set<unknown>, seen: Set<unknown>): void {
  let ch = false;
  const out: Array<unknown> = [];
  for (const item of set) {
    const n = finalizeValue(item, seen);
    if (n !== item) {
      ch = true;
    }
    out.push(n);
  }
  if (ch) {
    set.clear();
    out.forEach((v) => set.add(v));
  }
}

function finalizeMapKeys(
  map: Map<unknown, unknown>,
  keys: Iterable<unknown>,
  seen: Set<unknown>,
): void {
  for (const k of keys) {
    if (map.has(k)) {
      const item = map.get(k);
      const n = finalizeValue(item, seen);
      if (n !== item) {
        map.set(k, n);
      }
    }
  }
}

function finalizeObj(
  obj: Record<PropertyKey, unknown>,
  keys: Iterable<PropertyKey>,
  seen: Set<unknown>,
): void {
  for (const k of keys) {
    if (k in obj) {
      const item = obj[k];
      const n = finalizeValue(item, seen);
      if (n !== item) {
        obj[k] = n;
      }
    }
  }
}

function finalizeValue(value: unknown, seen: Set<unknown>): unknown {
  if (isRawReturn(value)) {
    return value.value;
  }
  const s = getDraftState(value);
  if (s) {
    if (!s.m || s.f) {
      return s.m ? s.c : s.b;
    }
    s.f = true;
    const c = s.c;
    if (s.d) {
      for (const [k, cs] of s.d) {
        const fc = finalizeValue(cs.x, seen);
        if (s.t === DRAFT_MAP && c instanceof Map) {
          c.set(k, fc);
        } else if (
          typeof c === "object" &&
          c !== null &&
          (typeof k === "string" || typeof k === "number" || typeof k === "symbol")
        ) {
          Reflect.set(c, k, fc);
        }
      }
    }
    if (s.a) {
      if (s.t === DRAFT_MAP && c instanceof Map) {
        finalizeMapKeys(c, s.a, seen);
      } else if (s.t === DRAFT_SET && c instanceof Set) {
        finalizeSet(c, seen);
      } else if (typeof c === "object" && c !== null) {
        const keys: PropertyKey[] = [];
        for (const k of s.a) {
          if (typeof k === "string" || typeof k === "number" || typeof k === "symbol") {
            keys.push(k);
          }
        }
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- c is a plain object or array draft copy
        finalizeObj(c as Record<PropertyKey, unknown>, keys, seen);
      }
    }
    return c;
  }
  if (typeof value !== "object" || !value || seen.has(value)) {
    return value;
  }
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach((v, i) => {
      const n = finalizeValue(v, seen);
      if (n !== v) {
        value[i] = n;
      }
    });
  } else if (isPlainObject(value)) {
    finalizeObj(value, Reflect.ownKeys(value), seen);
  } else if (value instanceof Map) {
    finalizeMapKeys(value, value.keys(), seen);
  } else if (value instanceof Set) {
    finalizeSet(value, seen);
  }
  return value;
}

function snapshotDraft(value: unknown): unknown {
  const s = getDraftState(value);
  if (!s) {
    return value;
  }
  if (!s.m) {
    return s.b;
  }
  const copy = shallowCopy({ ...s, b: s.c });
  if (s.d) {
    for (const [k, cs] of s.d) {
      const snap = snapshotDraft(cs.x);
      if (s.t === DRAFT_MAP && copy instanceof Map) {
        copy.set(k, snap);
      } else if (
        typeof copy === "object" &&
        copy !== null &&
        (typeof k === "string" || typeof k === "number" || typeof k === "symbol")
      ) {
        Reflect.set(copy, k, snap);
      }
    }
  }
  return copy;
}

export function create<T>(base: T, recipe: Recipe<T>): T {
  if (getDraftType(base) === -1) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- primitive/non-draftable base passes directly to recipe
    const result = recipe(base as never);
    if (result === undefined) {
      return base;
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- recipe return value has type T
    return (isRawReturn(result) ? result.value : result) as T;
  }

  const revokers: Array<() => void> = [];
  const rootProxy = createDraftProxy(base, undefined, revokers);
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- generic Draft<T> proxy boundary
    const result = recipe(rootProxy as never);
    const seen = new Set<unknown>();
    if (result === undefined || result === rootProxy) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- finalized draft preserves type T
      return finalizeValue(rootProxy, seen) as T;
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- finalized recipe result preserves type T
    return finalizeValue(result, seen) as T;
  } finally {
    for (let i = revokers.length - 1; i >= 0; i -= 1) {
      revokers[i]?.();
    }
  }
}

export function rawReturn<T>(value: T): RawReturnBox<T> {
  return { [RAW_RETURN]: true, value };
}

export function isDraft(value: unknown): boolean {
  return getDraftState(value) !== undefined;
}

export function original<T>(value: T): T | undefined {
  const state = getDraftState(value);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- DraftState.b stores the original value of type T
  return state ? (state.b as T) : undefined;
}

export function current<T>(value: T): T {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- snapshotDraft preserves type T
  return snapshotDraft(value) as T;
}
