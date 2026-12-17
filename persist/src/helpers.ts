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
  return { ok: true, value: (result as { value: T }).value };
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
    const onMessage = (event: MessageEvent<{ senderId?: string; raw?: string }>) => {
      if (event.data && event.data.senderId !== senderId && typeof event.data.raw === "string") {
        onRemote(event.data.raw);
      }
    };
    channel.addEventListener("message", onMessage as EventListener);
    return {
      broadcast: (raw) => {
        channel.postMessage({ senderId, raw });
      },
      destroy: () => {
        channel.removeEventListener("message", onMessage as EventListener);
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
