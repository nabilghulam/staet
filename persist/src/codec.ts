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
  const record = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(record)) {
    out[key] = encodeValue(record[key]);
  }
  if (Object.hasOwn(record, TAG)) {
    return { [TAG]: "E", v: out };
  }
  return out;
}

function decodeValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(decodeValue);
  }
  const record = value as Record<string, unknown>;
  const tag = record[TAG];
  if (typeof tag === "string") {
    if (tag === "U") {
      return undefined;
    }
    if (tag === "B" && typeof record.v === "string") {
      return BigInt(record.v);
    }
    if (tag === "D" && typeof record.v === "string") {
      return new Date(record.v);
    }
    if (tag === "R" && typeof record.s === "string" && typeof record.f === "string") {
      return new RegExp(record.s, record.f);
    }
    if (tag === "M" && Array.isArray(record.v)) {
      return new Map(
        (record.v as Array<[unknown, unknown]>).map(([k, v]) => [decodeValue(k), decodeValue(v)]),
      );
    }
    if (tag === "S" && Array.isArray(record.v)) {
      return new Set(record.v.map(decodeValue));
    }
    if (tag === "E" && typeof record.v === "object" && record.v !== null) {
      return record.v;
    }
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(record)) {
    out[key] = decodeValue(record[key]);
  }
  return out;
}

export const extendedCodec: PersistCodec = {
  serialize: (value) => JSON.stringify(encodeValue(value)),
  deserialize: (raw) => decodeValue(JSON.parse(raw)),
};
