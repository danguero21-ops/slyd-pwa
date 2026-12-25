const REDACT_KEYS = new Set([
  "authorization",
  "cookie",
  "password",
  "token",
  "idtoken",
  "secret",
  "apikey",
  "stripesecretkey",
  "stripewebhooksecret",
  "cardnumber",
  "cvc",
  "expiry",
  "selfieimage",
  "profileimage",
  "referenceselfieurl",
  "email"
]);

function redactString(value: string): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/\b(sk_live_|sk_test_|rk_live_|whsec_|AIza)[A-Za-z0-9_-]{12,}/g, "$1[REDACTED]")
    .replace(/data:image\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=]{20,}/g, "[REDACTED_BASE64_IMAGE]");
}

export function redactForLog(input: unknown, depth = 0): unknown {
  if (depth > 4) return "[MAX_DEPTH]";
  if (input === null || input === undefined) return input;
  if (typeof input === "string") return redactString(input);
  if (typeof input === "number" || typeof input === "boolean") return input;
  if (input instanceof Error) {
    return {
      name: input.name,
      message: redactString(input.message)
    };
  }
  if (Array.isArray(input)) {
    return input.slice(0, 20).map((item) => redactForLog(item, depth + 1));
  }
  if (typeof input === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      const normalized = k.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (REDACT_KEYS.has(normalized)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactForLog(v, depth + 1);
      }
    }
    return out;
  }
  return String(input);
}

type LogLevel = "info" | "warn" | "error";

function emit(level: LogLevel, event: string, meta: Record<string, unknown> = {}): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(redactForLog(meta) as Record<string, unknown>)
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) => emit("info", event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => emit("warn", event, meta),
  error: (event: string, meta?: Record<string, unknown>) => emit("error", event, meta)
};
