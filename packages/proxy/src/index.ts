/**
 * @module
 * Minimal property-access tracking proxy and shallow-path change comparator.
 */

export { affectedToPathList, isChanged } from "./compare";
export {
  createProxy,
  getUntracked,
  isTrackable,
  type AffectedMap,
  type AffectedRecord,
  type CompareCache,
  type ProxyCache,
} from "./proxy";
