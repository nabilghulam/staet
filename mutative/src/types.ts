export const DRAFT_STATE: unique symbol = Symbol.for("@staet/mutative/state");
export const RAW_RETURN: unique symbol = Symbol.for("@staet/mutative/raw");

export const DRAFT_OBJECT = 0;
export const DRAFT_ARRAY = 1;
export const DRAFT_MAP = 2;
export const DRAFT_SET = 3;

export type DraftType =
  | typeof DRAFT_OBJECT
  | typeof DRAFT_ARRAY
  | typeof DRAFT_MAP
  | typeof DRAFT_SET;

export interface RawReturnBox<T> {
  readonly [RAW_RETURN]: true;
  readonly value: T;
}

export interface DraftState {
  type: DraftType;
  base: unknown;
  copy: unknown;
  parent: DraftState | undefined;
  modified: boolean;
  finalized: boolean;
  drafts: Map<unknown, DraftState> | undefined;
  assigned: Set<unknown> | undefined;
  proxy: unknown;
  revoke: () => void;
}

type Primitive = string | number | boolean | bigint | symbol | null | undefined;
type AtomicObject =
  | Date
  | RegExp
  | Error
  | Promise<unknown>
  | WeakMap<WeakKey, unknown>
  | WeakSet<WeakKey>
  | ArrayBuffer
  | DataView
  | ((...args: Array<never>) => unknown);

export type Draft<T> = T extends Primitive | AtomicObject
  ? T
  : T extends ReadonlyArray<unknown>
    ? number extends T["length"]
      ? Array<Draft<T[number]>>
      : { -readonly [K in keyof T]: Draft<T[K]> }
    : T extends ReadonlyMap<infer K, infer V>
      ? Map<Draft<K>, Draft<V>>
      : T extends ReadonlySet<infer U>
        ? Set<Draft<U>>
        : T extends object
          ? { -readonly [K in keyof T]: Draft<T[K]> }
          : T;

export type Recipe<T> = (draft: Draft<T>) => void | T | Draft<T> | RawReturnBox<T>;
