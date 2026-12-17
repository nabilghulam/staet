const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function sanitizeHydrated<T>(value: T): T {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeHydrated(item)) as unknown as T;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }
  const clean: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    if (!UNSAFE_KEYS.has(key)) {
      clean[key] = sanitizeHydrated((value as Record<string, unknown>)[key]);
    }
  }
  return clean as T;
}
