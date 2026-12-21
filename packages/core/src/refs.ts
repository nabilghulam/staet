import { REF_SYMBOL, type RefDescriptor, type SidecarRef } from "./types";

export function ref<T>(initialValue: T): RefDescriptor<T> {
  return {
    [REF_SYMBOL]: true,
    initialValue,
  };
}

export function isRefDescriptor(value: unknown): value is RefDescriptor<unknown> {
  return typeof value === "object" && value !== null && REF_SYMBOL in value;
}

export function createSidecarRef<T>(initialValue: T): SidecarRef<T> {
  const box: SidecarRef<T> = {
    current: initialValue,
    get: () => box.current,
    set: (value: T) => {
      box.current = value;
    },
  };
  return box;
}
