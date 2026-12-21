export interface PersistCodec {
  serialize: (value: unknown) => string;
  deserialize: (raw: string) => unknown;
}

export const jsonCodec: PersistCodec = {
  serialize: (value) => JSON.stringify(value),
  deserialize: (raw) => JSON.parse(raw) as unknown,
};

const TAG = "__staet_t";

function encodeValue(value: unknown): unknown {
  if (value === undefined) {
    return { [TAG]: "U" };
  }
  if (typeof value === "bigint") {
    return { [TAG]: "B", v: value.toString() };
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value instanceof Date) {
    return { [TAG]: "D", v: value.toISOString() };
  }
  if (value instanceof RegExp) {
    return { [TAG]: "R", s: value.source, f: value.flags };
  }
  if (value instanceof Map) {
    return {
      [TAG]: "M",
      v: [...value.entries()].map(([k, v]) => [encodeValue(k), encodeValue(v)]),
    };
  }
  if (value instanceof Set) {
    return { [TAG]: "S", v: [...value].map(encodeValue) };
  }
  if (Array.isArray(value)) {
    return value.map(encodeValue);
  }
  const out: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(value)) {
    out[key] = encodeValue(entryValue);
  }
  if (Object.hasOwn(value, TAG)) {
    return { [TAG]: "E", v: out };
  }
  return out;
}

function decodeTaggedValue(tag: string, value: object): { handled: boolean; result: unknown } {
  const v: unknown = Reflect.get(value, "v");
  if (tag === "U") {
    return { handled: true, result: undefined };
  }
  if (tag === "B" && typeof v === "string") {
    return { handled: true, result: BigInt(v) };
  }
  if (tag === "D" && typeof v === "string") {
    return { handled: true, result: new Date(v) };
  }
  if (tag === "R") {
    const s: unknown = Reflect.get(value, "s");
    const f: unknown = Reflect.get(value, "f");
    if (typeof s === "string" && typeof f === "string") {
      return { handled: true, result: new RegExp(s, f) };
    }
  }
  if (tag === "M" && Array.isArray(v)) {
    return {
      handled: true,
      result: new Map(
        v
          .filter((entry): entry is [unknown, unknown] => Array.isArray(entry) && entry.length >= 2)
          .map(([k, item]) => [decodeValue(k), decodeValue(item)]),
      ),
    };
  }
  if (tag === "S" && Array.isArray(v)) {
    return { handled: true, result: new Set(v.map(decodeValue)) };
  }
  if (tag === "E" && typeof v === "object" && v !== null) {
    return { handled: true, result: v };
  }
  return { handled: false, result: undefined };
}

function decodeValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(decodeValue);
  }
  const tag: unknown = Reflect.get(value, TAG);
  if (typeof tag === "string") {
    const decoded = decodeTaggedValue(tag, value);
    if (decoded.handled) {
      return decoded.result;
    }
  }
  const out: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(value)) {
    out[key] = decodeValue(entryValue);
  }
  return out;
}

export const extendedCodec: PersistCodec = {
  serialize: (value) => JSON.stringify(encodeValue(value)),
  deserialize: (raw) => decodeValue(JSON.parse(raw)),
};
