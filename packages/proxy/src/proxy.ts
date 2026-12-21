export const UNTRACKED_SYMBOL: unique symbol = Symbol.for("@staet/proxy/untracked");

export interface AffectedRecord {
  keys?: Set<PropertyKey>;
  has?: Set<PropertyKey>;
  ownKeys?: boolean;
}

export type AffectedMap = WeakMap<object, AffectedRecord>;
export type ProxyCache = WeakMap<object, WeakMap<AffectedMap, object>>;
export type CompareCache = WeakMap<object, WeakMap<object, boolean>>;

export function isTrackable(value: unknown): value is Record<PropertyKey, unknown> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (Array.isArray(value)) {
    return true;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

export function getUntracked<T>(obj: T): T | null {
  if (typeof obj !== "object" || obj === null) {
    return null;
  }
  const target: unknown = Reflect.get(obj, UNTRACKED_SYMBOL);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- UNTRACKED_SYMBOL stores the unwrapped target of type T
  return (target as T | undefined) ?? null;
}

function getRecord(affected: AffectedMap, target: object): AffectedRecord {
  let record = affected.get(target);
  if (!record) {
    record = {};
    affected.set(target, record);
  }
  return record;
}

export function createProxy<T>(obj: T, affected: AffectedMap, proxyCache?: ProxyCache): T {
  if (!isTrackable(obj)) {
    return obj;
  }
  const target = (getUntracked(obj) ?? obj) as Record<PropertyKey, unknown>;
  if (proxyCache) {
    const byAffected = proxyCache.get(target);
    const cached = byAffected?.get(affected);
    if (cached) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- proxyCache stores Proxy<T> keyed by target and affected map
      return cached as T;
    }
  }

  const proxy = new Proxy(target, {
    get(t, prop, receiver) {
      if (prop === UNTRACKED_SYMBOL) {
        return t;
      }
      const record = getRecord(affected, t);
      record.keys ??= new Set();
      record.keys.add(prop);
      const value = Reflect.get(t, prop, receiver);
      return isTrackable(value) ? createProxy(value, affected, proxyCache) : value;
    },
    has(t, prop) {
      const record = getRecord(affected, t);
      record.has ??= new Set();
      record.has.add(prop);
      return Reflect.has(t, prop);
    },
    ownKeys(t) {
      const record = getRecord(affected, t);
      record.ownKeys = true;
      return Reflect.ownKeys(t);
    },
  });

  if (proxyCache) {
    let byAffected = proxyCache.get(target);
    if (!byAffected) {
      byAffected = new WeakMap();
      proxyCache.set(target, byAffected);
    }
    byAffected.set(affected, proxy);
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Proxy wraps target of type T
  return proxy as T;
}
