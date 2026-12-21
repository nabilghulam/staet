/**
 * @module
 * Minimal copy-on-write immutable draft updater for plain objects, arrays, `Map`, and `Set`.
 */

export { create, current, isDraft, original, rawReturn } from "./draft";
export { isRawReturn } from "./helpers";
export type { Draft, RawReturnBox, Recipe } from "./types";
