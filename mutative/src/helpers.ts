import {
  DRAFT_ARRAY,
  DRAFT_MAP,
  DRAFT_OBJECT,
  DRAFT_SET,
  DRAFT_STATE,
  RAW_RETURN,
  type DraftState,
  type DraftType,
  type RawReturnBox,
} from "./types";

export function isPlainObject(value: unknown): value is Record<PropertyKey, unknown> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

export function getDraftType(value: unknown): DraftType | -1 {
  if (typeof value !== "object" || value === null) {
    return -1;
  }
  if (Array.isArray(value)) {
    return DRAFT_ARRAY;
  }
  if (isPlainObject(value)) {
    return DRAFT_OBJECT;
  }
  if (value instanceof Map) {
    return DRAFT_MAP;
  }
  if (value instanceof Set) {
    return DRAFT_SET;
  }
  return -1;
}

export function getDraftState(value: unknown): DraftState | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  return (value as Record<symbol, DraftState | undefined>)[DRAFT_STATE];
}

export function isRawReturn(value: unknown): value is RawReturnBox<unknown> {
  return typeof value === "object" && value !== null && RAW_RETURN in value;
}

export function latest(s: DraftState): unknown {
  return s.m ? s.c : s.b;
}

export function shallowCopy(s: DraftState): unknown {
  const { b, t } = s;
  if (t === DRAFT_ARRAY) {
    return (b as Array<unknown>).slice();
  }
  if (t === DRAFT_OBJECT) {
    const copy = Object.getPrototypeOf(b) === null ? Object.create(null) : {};
    return Object.assign(copy, b);
  }
  return t === DRAFT_MAP ? new Map(b as Map<unknown, unknown>) : new Set(b as Set<unknown>);
}

export function markChanged(s: DraftState): void {
  if (!s.m) {
    s.m = true;
    s.c = shallowCopy(s);
    if (s.p) {
      markChanged(s.p);
    }
  }
}

export function trackAssigned(s: DraftState, k: unknown, v: unknown): void {
  const vd = getDraftState(v);
  if (vd) {
    (s.d ??= new Map()).set(k, vd);
    s.a?.delete(k);
    return;
  }
  s.d?.delete(k);
  if (typeof v === "object" && v !== null) {
    (s.a ??= new Set()).add(k);
  } else {
    s.a?.delete(k);
  }
}

export function createMapSetTraps(
  createChild: (value: unknown, parent: DraftState) => unknown,
): ProxyHandler<DraftState> {
  return {
    get(s, prop) {
      if (prop === DRAFT_STATE) {
        return s;
      }
      const target = latest(s) as Map<unknown, unknown> | Set<unknown>;
      if (prop === "size") {
        return target.size;
      }
      return s.t === DRAFT_MAP ? getMapMethod(s, prop, createChild) : getSetMethod(s, prop);
    },
  };
}

function getMapMethod(
  s: DraftState,
  prop: PropertyKey,
  createChild: (value: unknown, parent: DraftState) => unknown,
): unknown {
  const map = latest(s) as Map<unknown, unknown>;
  if (prop === "get") {
    return (k: unknown) => {
      const ex = s.d?.get(k);
      if (ex) {
        return ex.x;
      }
      const v = map.get(k);
      if (getDraftState(v) || getDraftType(v) === -1) {
        return v;
      }
      const child = createChild(v, s);
      const cs = getDraftState(child);
      if (cs) {
        (s.d ??= new Map()).set(k, cs);
      }
      return child;
    };
  }
  if (prop === "set") {
    return (k: unknown, v: unknown) => {
      const cm = latest(s) as Map<unknown, unknown>;
      if (!cm.has(k) || !Object.is(cm.get(k), v)) {
        markChanged(s);
        trackAssigned(s, k, v);
        (s.c as Map<unknown, unknown>).set(k, v);
      }
      return s.x;
    };
  }
  if (prop === "delete") {
    return (k: unknown) => {
      if (!(latest(s) as Map<unknown, unknown>).has(k)) {
        return false;
      }
      markChanged(s);
      s.d?.delete(k);
      s.a?.delete(k);
      return (s.c as Map<unknown, unknown>).delete(k);
    };
  }
  if (prop === "clear") {
    return () => {
      if ((latest(s) as Map<unknown, unknown>).size > 0) {
        markChanged(s);
        s.d?.clear();
        s.a?.clear();
        (s.c as Map<unknown, unknown>).clear();
      }
    };
  }
  const v = Reflect.get(map, prop, map) as unknown;
  return typeof v === "function" ? v.bind(map) : v;
}

function getSetMethod(s: DraftState, prop: PropertyKey): unknown {
  const set = latest(s) as Set<unknown>;
  if (prop === "add") {
    return (v: unknown) => {
      if (!(latest(s) as Set<unknown>).has(v)) {
        markChanged(s);
        if (typeof v === "object" && v !== null) {
          (s.a ??= new Set()).add(v);
        }
        (s.c as Set<unknown>).add(v);
      }
      return s.x;
    };
  }
  if (prop === "delete") {
    return (v: unknown) => {
      if (!(latest(s) as Set<unknown>).has(v)) {
        return false;
      }
      markChanged(s);
      return (s.c as Set<unknown>).delete(v);
    };
  }
  if (prop === "clear") {
    return () => {
      if ((latest(s) as Set<unknown>).size > 0) {
        markChanged(s);
        (s.c as Set<unknown>).clear();
      }
    };
  }
  const v = Reflect.get(set, prop, set) as unknown;
  return typeof v === "function" ? v.bind(set) : v;
}
