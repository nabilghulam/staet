export interface StateStorage {
  getItem: (name: string) => string | null | Promise<string | null>;
  setItem: (name: string, value: string) => void | Promise<void>;
  removeItem: (name: string) => void | Promise<void>;
}

export type StorageSource = StateStorage | (() => StateStorage | Promise<StateStorage>);

export function createMemoryStorage(): StateStorage {
  const map = new Map<string, string>();
  return {
    getItem: (name) => map.get(name) ?? null,
    setItem: (name, value) => {
      map.set(name, value);
    },
    removeItem: (name) => {
      map.delete(name);
    },
  };
}

export function createLocalStorage(): StateStorage {
  const fallback = createMemoryStorage();
  return {
    getItem: (name) =>
      globalThis.localStorage !== undefined
        ? globalThis.localStorage.getItem(name)
        : fallback.getItem(name),
    setItem: (name, value) => {
      if (globalThis.localStorage !== undefined) {
        globalThis.localStorage.setItem(name, value);
      } else {
        void fallback.setItem(name, value);
      }
    },
    removeItem: (name) => {
      if (globalThis.localStorage !== undefined) {
        globalThis.localStorage.removeItem(name);
      } else {
        void fallback.removeItem(name);
      }
    },
  };
}

export function createSessionStorage(): StateStorage {
  const fallback = createMemoryStorage();
  return {
    getItem: (name) =>
      globalThis.sessionStorage !== undefined
        ? globalThis.sessionStorage.getItem(name)
        : fallback.getItem(name),
    setItem: (name, value) => {
      if (globalThis.sessionStorage !== undefined) {
        globalThis.sessionStorage.setItem(name, value);
      } else {
        void fallback.setItem(name, value);
      }
    },
    removeItem: (name) => {
      if (globalThis.sessionStorage !== undefined) {
        globalThis.sessionStorage.removeItem(name);
      } else {
        void fallback.removeItem(name);
      }
    },
  };
}

export function createJSONStorage(getStorage: () => StateStorage): StorageSource {
  return getStorage;
}
