const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function sanitizeHydrated<T>(value: T): T {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    const sanitizedArray: unknown[] = value.map((item: unknown) => sanitizeHydrated(item));
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- recursive array sanitization preserves T
    return sanitizedArray as T;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }
  const clean: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(value)) {
    if (!UNSAFE_KEYS.has(key)) {
      clean[key] = sanitizeHydrated(entryValue);
    }
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- sanitized record preserves T
  return clean as T;
}
