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
    type,
    base,
    copy: undefined,
    parent,
    modified: false,
    finalized: false,
    drafts: undefined,
    assigned: undefined,
    proxy: undefined,
    revoke: () => {
      /* assigned below */
    },
  };

  const createChild = (value: unknown, owner: DraftState) =>
    createDraftProxy(value, owner, revokers);

  const handler: ProxyHandler<DraftState> =
    type === DRAFT_MAP || type === DRAFT_SET
      ? createMapSetTraps(createChild)
      : {
          get(targetState, prop, receiver) {
            if (prop === DRAFT_STATE) {
              return targetState;
            }
            const existing = targetState.drafts?.get(prop);
            if (existing) {
              return existing.proxy;
            }
            const source = latest(targetState) as Record<PropertyKey, unknown>;
            const value = Reflect.get(source, prop, receiver);
            if (getDraftState(value) || getDraftType(value) === -1) {
              return value;
            }
            const child = createChild(value, targetState);
            const childState = getDraftState(child);
            if (childState) {
              targetState.drafts ??= new Map();
              targetState.drafts.set(prop, childState);
            }
            return child;
          },
          set(targetState, prop, value) {
            const source = latest(targetState) as Record<PropertyKey, unknown>;
            const prev = source[prop];
            if (Object.is(prev, value) && (value !== undefined || prop in source)) {
              return true;
            }
            markChanged(targetState);
            trackAssigned(targetState, prop, value);
            (targetState.copy as Record<PropertyKey, unknown>)[prop] = value;
            return true;
          },
          deleteProperty(targetState, prop) {
            const source = latest(targetState) as Record<PropertyKey, unknown>;
            if (!(prop in source)) {
              return true;
            }
            markChanged(targetState);
            targetState.drafts?.delete(prop);
            targetState.assigned?.delete(prop);
            return Reflect.deleteProperty(targetState.copy as object, prop);
          },
          has(targetState, prop) {
            return prop in (latest(targetState) as object);
          },
          ownKeys(targetState) {
            return Reflect.ownKeys(latest(targetState) as object);
          },
          getOwnPropertyDescriptor(targetState, prop) {
            const source = latest(targetState) as object;
            const desc = Reflect.getOwnPropertyDescriptor(source, prop);
            if (desc) {
              desc.configurable = true;
            }
            return desc;
          },
          getPrototypeOf(targetState) {
            return Object.getPrototypeOf(targetState.base) as object | null;
          },
        };

  const { proxy, revoke } = Proxy.revocable(state, handler);
  state.proxy = proxy;
  state.revoke = revoke;
  revokers.push(revoke);
  return proxy;
}

function finalizeSet(set: Set<unknown>, seen: Set<unknown>): void {
  let changed = false;
  const nextItems: Array<unknown> = [];
  for (const item of set) {
    const next = finalizeValue(item, seen);
    if (next !== item) {
      changed = true;
    }
    nextItems.push(next);
  }
  if (changed) {
    set.clear();
    for (const item of nextItems) {
      set.add(item);
    }
  }
}

function finalizeMapKeys(
  map: Map<unknown, unknown>,
  keys: Iterable<unknown>,
  seen: Set<unknown>,
): void {
  for (const key of keys) {
    if (map.has(key)) {
      const item = map.get(key);
      const next = finalizeValue(item, seen);
      if (next !== item) {
        map.set(key, next);
      }
    }
  }
}

function finalizeValue(value: unknown, seen: Set<unknown>): unknown {
  if (isRawReturn(value)) {
    return value.value;
  }
  const state = getDraftState(value);
  if (state) {
    if (!state.modified) {
      return state.base;
    }
    if (state.finalized) {
      return state.copy;
    }
    state.finalized = true;
    const copy = state.copy;
    if (state.drafts) {
      for (const [key, childState] of state.drafts) {
        const finalizedChild = finalizeValue(childState.proxy, seen);
        if (state.type === DRAFT_MAP) {
          (copy as Map<unknown, unknown>).set(key, finalizedChild);
        } else {
          (copy as Record<PropertyKey, unknown>)[key as PropertyKey] = finalizedChild;
        }
      }
    }
    if (state.assigned) {
      if (state.type === DRAFT_MAP) {
        finalizeMapKeys(copy as Map<unknown, unknown>, state.assigned, seen);
      } else if (state.type === DRAFT_SET) {
        finalizeSet(copy as Set<unknown>, seen);
      } else {
        const record = copy as Record<PropertyKey, unknown>;
        for (const key of state.assigned) {
          const prop = key as PropertyKey;
          if (prop in record) {
            const item = record[prop];
            const next = finalizeValue(item, seen);
            if (next !== item) {
              record[prop] = next;
            }
          }
        }
      }
    }
    return copy;
  }
  if (typeof value !== "object" || value === null || seen.has(value)) {
    return value;
  }
  if (Array.isArray(value)) {
    seen.add(value);
    for (let i = 0; i < value.length; i += 1) {
      const item = value[i];
      const next = finalizeValue(item, seen);
      if (next !== item) {
        value[i] = next;
      }
    }
    return value;
  }
  if (isPlainObject(value)) {
    seen.add(value);
    for (const key of Reflect.ownKeys(value)) {
      const prop = value[key];
      const next = finalizeValue(prop, seen);
      if (next !== prop) {
        value[key] = next;
      }
    }
  } else if (value instanceof Map) {
    seen.add(value);
    finalizeMapKeys(value, value.keys(), seen);
  } else if (value instanceof Set) {
    seen.add(value);
    finalizeSet(value, seen);
  }
  return value;
}

function snapshotDraft(value: unknown): unknown {
  const state = getDraftState(value);
  if (!state) {
    return value;
  }
  if (!state.modified) {
    return state.base;
  }
  const copy = shallowCopy({ ...state, base: state.copy });
  if (state.drafts) {
    for (const [key, childState] of state.drafts) {
      const snap = snapshotDraft(childState.proxy);
      if (state.type === DRAFT_MAP) {
        (copy as Map<unknown, unknown>).set(key, snap);
      } else {
        (copy as Record<PropertyKey, unknown>)[key as PropertyKey] = snap;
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
  return state ? (state.base as T) : undefined;
}

export function current<T>(value: T): T {
  return snapshotDraft(value) as T;
}
