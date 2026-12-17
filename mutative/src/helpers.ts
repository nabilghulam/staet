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

export function latest(state: DraftState): unknown {
  return state.modified ? state.copy : state.base;
}

export function shallowCopy(state: DraftState): unknown {
  const { base, type } = state;
  if (type === DRAFT_ARRAY) {
    return (base as Array<unknown>).slice();
  }
  if (type === DRAFT_OBJECT) {
    const proto = Object.getPrototypeOf(base) as object | null;
    const copy = proto === null ? Object.create(null) : {};
    return Object.assign(copy, base);
  }
  if (type === DRAFT_MAP) {
    return new Map(base as Map<unknown, unknown>);
  }
  return new Set(base as Set<unknown>);
}

export function markChanged(state: DraftState): void {
  if (!state.modified) {
    state.modified = true;
    state.copy = shallowCopy(state);
    if (state.parent) {
      markChanged(state.parent);
    }
  }
}

export function trackAssigned(state: DraftState, key: unknown, value: unknown): void {
  const valueDraft = getDraftState(value);
  if (valueDraft) {
    state.drafts ??= new Map();
    state.drafts.set(key, valueDraft);
    state.assigned?.delete(key);
    return;
  }
  state.drafts?.delete(key);
  if (typeof value === "object" && value !== null) {
    state.assigned ??= new Set();
    state.assigned.add(key);
  } else {
    state.assigned?.delete(key);
  }
}
export function createMapSetTraps(
  createChild: (value: unknown, parent: DraftState) => unknown,
): ProxyHandler<DraftState> {
  return {
    get(state, prop) {
      if (prop === DRAFT_STATE) {
        return state;
      }
      const target = latest(state) as Map<unknown, unknown> | Set<unknown>;
      if (prop === "size") {
        return target.size;
      }
      if (state.type === DRAFT_MAP) {
        return getMapMethod(state, prop, createChild);
      }
      return getSetMethod(state, prop);
    },
  };
}

function getMapMethod(
  state: DraftState,
  prop: PropertyKey,
  createChild: (value: unknown, parent: DraftState) => unknown,
): unknown {
  const map = latest(state) as Map<unknown, unknown>;
  if (prop === "get") {
    return (key: unknown) => {
      const existing = state.drafts?.get(key);
      if (existing) {
        return existing.proxy;
      }
      const value = map.get(key);
      if (getDraftState(value) || getDraftType(value) === -1) {
        return value;
      }
      const child = createChild(value, state);
      const childState = getDraftState(child);
      if (childState) {
        state.drafts ??= new Map();
        state.drafts.set(key, childState);
      }
      return child;
    };
  }
  if (prop === "set") {
    return (key: unknown, value: unknown) => {
      const currentMap = latest(state) as Map<unknown, unknown>;
      if (!currentMap.has(key) || !Object.is(currentMap.get(key), value)) {
        markChanged(state);
        trackAssigned(state, key, value);
        (state.copy as Map<unknown, unknown>).set(key, value);
      }
      return state.proxy;
    };
  }
  if (prop === "delete") {
    return (key: unknown) => {
      if (!(latest(state) as Map<unknown, unknown>).has(key)) {
        return false;
      }
      markChanged(state);
      state.drafts?.delete(key);
      state.assigned?.delete(key);
      return (state.copy as Map<unknown, unknown>).delete(key);
    };
  }
  if (prop === "clear") {
    return () => {
      if ((latest(state) as Map<unknown, unknown>).size > 0) {
        markChanged(state);
        state.drafts?.clear();
        state.assigned?.clear();
        (state.copy as Map<unknown, unknown>).clear();
      }
    };
  }
  const value = Reflect.get(map, prop, map) as unknown;
  return typeof value === "function" ? value.bind(map) : value;
}

function getSetMethod(state: DraftState, prop: PropertyKey): unknown {
  const set = latest(state) as Set<unknown>;
  if (prop === "add") {
    return (value: unknown) => {
      if (!(latest(state) as Set<unknown>).has(value)) {
        markChanged(state);
        if (typeof value === "object" && value !== null) {
          state.assigned ??= new Set();
          state.assigned.add(value);
        }
        (state.copy as Set<unknown>).add(value);
      }
      return state.proxy;
    };
  }
  if (prop === "delete") {
    return (value: unknown) => {
      if (!(latest(state) as Set<unknown>).has(value)) {
        return false;
      }
      markChanged(state);
      return (state.copy as Set<unknown>).delete(value);
    };
  }
  if (prop === "clear") {
    return () => {
      if ((latest(state) as Set<unknown>).size > 0) {
        markChanged(state);
        (state.copy as Set<unknown>).clear();
      }
    };
  }
  const value = Reflect.get(set, prop, set) as unknown;
  return typeof value === "function" ? value.bind(set) : value;
}
