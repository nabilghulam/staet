export interface Destroyable {
  destroy?: () => void;
}

export interface StoreFamilyOptions<Param, Key extends PropertyKey = PropertyKey> {
  keyOf?: (param: Param) => Key;
  maxSize?: number;
}

export interface StoreFamily<Param, Store, Key extends PropertyKey = PropertyKey> {
  (param: Param): Store;
  has: (param: Param) => boolean;
  remove: (param: Param) => boolean;
  clear: () => void;
  keys: () => Array<Key>;
  size: () => number;
}

function destroyStore(store: unknown): void {
  if (
    store !== null &&
    typeof store === "object" &&
    "destroy" in store &&
    typeof store.destroy === "function"
  ) {
    // oxlint-disable-next-line typescript/no-unsafe-call -- checked typeof store.destroy === "function"
    store.destroy();
  }
}

export function storeFamily<
  Param,
  Store,
  Key extends PropertyKey = Param extends PropertyKey ? Param : PropertyKey,
>(
  factory: (param: Param) => Store,
  options?: StoreFamilyOptions<Param, Key>,
): StoreFamily<Param, Store, Key> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- default Key = Param when Param extends PropertyKey
  const keyOf = options?.keyOf ?? ((param: Param) => param as unknown as Key);
  const maxSize = options?.maxSize;
  const cache = new Map<Key, Store>();

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- StoreFamily attaches methods to callable
  const family = ((param: Param): Store => {
    const key = keyOf(param);
    const existing = cache.get(key);
    if (existing !== undefined) {
      if (maxSize !== undefined) {
        cache.delete(key);
        cache.set(key, existing);
      }
      return existing;
    }
    const created = factory(param);
    if (maxSize !== undefined && maxSize <= 0) {
      return created;
    }
    cache.set(key, created);
    if (maxSize !== undefined && cache.size > maxSize) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) {
        const oldest = cache.get(oldestKey);
        cache.delete(oldestKey);
        destroyStore(oldest);
      }
    }
    return created;
  }) as StoreFamily<Param, Store, Key>;

  family.has = (param: Param) => cache.has(keyOf(param));

  family.remove = (param: Param) => {
    const key = keyOf(param);
    const existing = cache.get(key);
    if (existing === undefined) {
      return false;
    }
    cache.delete(key);
    destroyStore(existing);
    return true;
  };

  family.clear = () => {
    for (const store of cache.values()) {
      destroyStore(store);
    }
    cache.clear();
  };

  family.keys = () => [...cache.keys()];
  family.size = () => cache.size;

  return family;
}
