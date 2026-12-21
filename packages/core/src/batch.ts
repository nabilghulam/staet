type FlushCallback = () => void;

let batchDepth = 0;
const pendingFlushes = new Set<FlushCallback>();

export function isBatching(): boolean {
  return batchDepth > 0;
}

export function scheduleFlush(callback: FlushCallback): void {
  if (batchDepth > 0) {
    pendingFlushes.add(callback);
  } else {
    callback();
  }
}

export function batch<R>(fn: () => R): R {
  batchDepth += 1;
  try {
    return fn();
  } finally {
    batchDepth -= 1;
    if (batchDepth === 0 && pendingFlushes.size > 0) {
      const callbacks = [...pendingFlushes];
      pendingFlushes.clear();
      for (const callback of callbacks) {
        callback();
      }
    }
  }
}
