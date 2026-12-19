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
            const v = Reflect.get(latest(s) as Record<PropertyKey, unknown>, prop, receiver);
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
            const src = latest(s) as Record<PropertyKey, unknown>;
            if (Object.is(src[prop], v) && (v !== undefined || prop in src)) {
              return true;
            }
            markChanged(s);
            trackAssigned(s, prop, v);
            (s.c as Record<PropertyKey, unknown>)[prop] = v;
            return true;
          },
          deleteProperty(s, prop) {
            if (!(prop in (latest(s) as object))) {
              return true;
            }
            markChanged(s);
            s.d?.delete(prop);
            s.a?.delete(prop);
            return Reflect.deleteProperty(s.c as object, prop);
          },
          has: (s, prop) => prop in (latest(s) as object),
          ownKeys: (s) => Reflect.ownKeys(latest(s) as object),
          getOwnPropertyDescriptor(s, prop) {
            const desc = Reflect.getOwnPropertyDescriptor(latest(s) as object, prop);
            if (desc) {
              desc.configurable = true;
            }
            return desc;
          },
          getPrototypeOf: (s) => Object.getPrototypeOf(s.b) as object | null,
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
        if (s.t === DRAFT_MAP) {
          (c as Map<unknown, unknown>).set(k, fc);
        } else {
          (c as Record<PropertyKey, unknown>)[k as PropertyKey] = fc;
        }
      }
    }
    if (s.a) {
      if (s.t === DRAFT_MAP) {
        finalizeMapKeys(c as Map<unknown, unknown>, s.a, seen);
      } else if (s.t === DRAFT_SET) {
        finalizeSet(c as Set<unknown>, seen);
      } else {
        finalizeObj(c as Record<PropertyKey, unknown>, s.a as Iterable<PropertyKey>, seen);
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
      if (s.t === DRAFT_MAP) {
        (copy as Map<unknown, unknown>).set(k, snap);
      } else {
        (copy as Record<PropertyKey, unknown>)[k as PropertyKey] = snap;
      }
    }
  }
  return copy;
}

export function create<T>(base: T, recipe: Recipe<T>): T {
  if (getDraftType(base) === -1) {
    const result = recipe(base as never);
    if (result === undefined) {
      return base;
    }
    return (isRawReturn(result) ? result.value : result) as T;
  }

  const revokers: Array<() => void> = [];
  const rootProxy = createDraftProxy(base, undefined, revokers);
  try {
    const result = recipe(rootProxy as never);
    const seen = new Set<unknown>();
    if (result === undefined || result === rootProxy) {
      return finalizeValue(rootProxy, seen) as T;
    }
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
  return state ? (state.b as T) : undefined;
}

export function current<T>(value: T): T {
  return snapshotDraft(value) as T;
}
