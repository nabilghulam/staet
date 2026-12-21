export function isThenable<T>(value: unknown): value is PromiseLike<T> {
  return (
    typeof value === "object" &&
    value !== null &&
    "then" in value &&
    typeof value.then === "function"
  );
}

export function stripFunctions<T extends object>(state: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(state)) {
    if (typeof value !== "function") {
      out[key] = value;
    }
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- filtered own entries of T form Partial<T>
  return out as Partial<T>;
}

const activeKeys = new Set<string>();

function isDevelopment(): boolean {
  const proc: unknown = Reflect.get(globalThis, "process");
  if (typeof proc !== "object" || proc === null) return false;
  const env: unknown = Reflect.get(proc, "env");
  if (typeof env !== "object" || env === null) return false;
  return Reflect.get(env, "NODE_ENV") !== "production";
}

export function trackKey(key: string): () => void {
  if (activeKeys.has(key) && isDevelopment()) {
    console.warn(`[@staet/persist] duplicate key "${key}"`);
  }
  activeKeys.add(key);
  return () => activeKeys.delete(key);
}

export interface StandardSchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>;
}

export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown,
    ) =>
      | { readonly value: Output; readonly issues?: undefined }
      | { readonly issues: ReadonlyArray<StandardSchemaIssue> }
      | Promise<
          | { readonly value: Output; readonly issues?: undefined }
          | { readonly issues: ReadonlyArray<StandardSchemaIssue> }
        >;
  };
}

export async function validateWithSchema<T>(
  schema: StandardSchemaV1<unknown, T>,
  value: unknown,
): Promise<{ ok: true; value: T } | { ok: false; error: Error }> {
  const result = await schema["~standard"].validate(value);
  if (result.issues && result.issues.length > 0) {
    const message = result.issues.map((i) => i.message).join("; ");
    const error = new Error(`Persist schema validation failed: ${message}`);
    (error as Error & { issues?: ReadonlyArray<StandardSchemaIssue> }).issues = result.issues;
    return { ok: false, error };
  }
  if ("issues" in result && result.issues) {
    return { ok: false, error: new Error("Schema validation failed") };
  }
  return { ok: true, value: result.value };
}

export interface CrossTabSync {
  broadcast: (raw: string) => void;
  destroy: () => void;
}

let senderSeq = 0;

export function createCrossTabSync(name: string, onRemote: (raw: string) => void): CrossTabSync {
  const senderId = `${Date.now()}-${++senderSeq}-${Math.random().toString(36).slice(2)}`;
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(`staet:persist:${name}`);
    channel.addEventListener("message", (event) => {
      if (event instanceof MessageEvent) {
        const data: unknown = event.data;
        if (
          typeof data === "object" &&
          data !== null &&
          "senderId" in data &&
          "raw" in data &&
          data.senderId !== senderId &&
          typeof data.raw === "string"
        ) {
          onRemote(data.raw);
        }
      }
    });
    return {
      broadcast: (raw) => {
        channel.postMessage({ senderId, raw });
      },
      destroy: () => {
        channel.close();
      },
    };
  }
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    const onStorage = (event: StorageEvent) => {
      if (event.key === name && typeof event.newValue === "string") {
        onRemote(event.newValue);
      }
    };
    window.addEventListener("storage", onStorage);
    return {
      broadcast: () => {
        /* localStorage.setItem triggers storage event in other tabs */
      },
      destroy: () => {
        window.removeEventListener("storage", onStorage);
      },
    };
  }
  return {
    broadcast: () => {
      /* noop */
    },
    destroy: () => {
      /* noop */
    },
  };
}
