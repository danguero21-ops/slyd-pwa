import { HttpError } from "./errors.js";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

export interface RateLimitStore {
  hit(key: string, limit: number, windowMs: number, nowMs?: number): Promise<RateLimitResult>;
}

/**
 * In-memory sliding-window store suitable for unit tests, local dev, and single-instance limits.
 * NOTE: For multi-instance Vercel Serverless production traffic, inject an external atomic store
 * (e.g., Upstash Redis / Vercel KV) implementing RateLimitStore.
 */
export class InMemoryRateLimitStore implements RateLimitStore {
  private buckets = new Map<string, number[]>();

  async hit(key: string, limit: number, windowMs: number, nowMs = Date.now()): Promise<RateLimitResult> {
    const cutoff = nowMs - windowMs;
    const prev = this.buckets.get(key) || [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= limit) {
      const oldest = active[0] ?? nowMs;
      this.buckets.set(key, active);
      return {
        allowed: false,
        remaining: 0,
        resetAtMs: oldest + windowMs
      };
    }

    active.push(nowMs);
    this.buckets.set(key, active);

    // Opportunistic cleanup so memory does not grow unbounded in dev
    if (this.buckets.size > 5000) {
      for (const [k, timestamps] of this.buckets.entries()) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          this.buckets.delete(k);
        }
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, limit - active.length),
      resetAtMs: (active[0] ?? nowMs) + windowMs
    };
  }

  reset(): void {
    this.buckets.clear();
  }
}

let activeStore: RateLimitStore = new InMemoryRateLimitStore();

export function setRateLimitStore(store: RateLimitStore): void {
  activeStore = store;
}

export function getRateLimitStore(): RateLimitStore {
  return activeStore;
}

export function getClientIp(req: any): string {
  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return String(req.socket?.remoteAddress || req.ip || "unknown");
}

export interface RateLimitOptions {
  namespace: string;
  limit: number;
  windowMs: number;
  identifier?: string;
}

export async function enforceRateLimit(
  req: any,
  res: any,
  options: RateLimitOptions
): Promise<void> {
  const subject = options.identifier || getClientIp(req);
  const key = `${options.namespace}:${subject}`;
  const result = await activeStore.hit(key, options.limit, options.windowMs);

  res.setHeader("X-RateLimit-Limit", String(options.limit));
  res.setHeader("X-RateLimit-Remaining", String(result.remaining));

  if (!result.allowed) {
    const retryAfterSec = Math.max(1, Math.ceil((result.resetAtMs - Date.now()) / 1000));
    res.setHeader("Retry-After", String(retryAfterSec));
    throw new HttpError(429, "RATE_LIMITED", "Too many requests. Please try again later.");
  }
}
