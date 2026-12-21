import { isTrackable, type AffectedMap, type CompareCache } from "./proxy";

function ownKeysChanged(prev: object, next: object): boolean {
  const prevKeys = Reflect.ownKeys(prev);
  const nextKeys = Reflect.ownKeys(next);
  if (prevKeys.length !== nextKeys.length) {
    return true;
  }
  for (let i = 0; i < prevKeys.length; i += 1) {
    if (prevKeys[i] !== nextKeys[i]) {
      return true;
    }
  }
  return false;
}

export function isChanged(
  prevObj: unknown,
  nextObj: unknown,
  affected: AffectedMap,
  cache?: CompareCache,
): boolean {
  if (Object.is(prevObj, nextObj)) {
    return false;
  }
  if (!isTrackable(prevObj) || !isTrackable(nextObj)) {
    return true;
  }
  const cached = cache?.get(prevObj)?.get(nextObj);
  if (cached !== undefined) {
    return cached;
  }

  const record = affected.get(prevObj);
  if (!record) {
    return true;
  }

  const writeCache = (result: boolean): boolean => {
    if (cache) {
      let byNext = cache.get(prevObj);
      if (!byNext) {
        byNext = new WeakMap();
        cache.set(prevObj, byNext);
      }
      byNext.set(nextObj, result);
    }
    return result;
  };

  if (record.ownKeys && ownKeysChanged(prevObj, nextObj)) {
    return writeCache(true);
  }
  if (record.has) {
    for (const key of record.has) {
      if (key in prevObj !== key in nextObj) {
        return writeCache(true);
      }
    }
  }
  if (record.keys) {
    for (const key of record.keys) {
      if (isChanged(prevObj[key], nextObj[key], affected, cache)) {
        return writeCache(true);
      }
    }
  }
  return writeCache(false);
}

export function affectedToPathList(obj: unknown, affected: AffectedMap): Array<Array<PropertyKey>> {
  const list: Array<Array<PropertyKey>> = [];
  const seen = new WeakSet<object>();

  const walk = (current: unknown, path: Array<PropertyKey>): void => {
    if (!isTrackable(current) || seen.has(current)) {
      return;
    }
    const record = affected.get(current);
    if (!record) {
      if (path.length > 0) {
        list.push(path);
      }
      return;
    }
    seen.add(current);
    if (record.ownKeys) {
      list.push([...path, ":ownKeys"]);
    }
    if (record.has) {
      for (const key of record.has) {
        list.push([...path, key]);
      }
    }
    if (record.keys) {
      for (const key of record.keys) {
        const child = current[key];
        if (isTrackable(child) && affected.has(child)) {
          walk(child, [...path, key]);
        } else {
          list.push([...path, key]);
        }
      }
    }
  };

  walk(obj, []);
  return list;
}
