import { getAllowedOrigins } from "./env.js";

export function applyCors(req: any, res: any): boolean {
  const originHeader = typeof req.headers?.origin === "string" ? req.headers.origin.trim().replace(/\/+$/, "") : "";
  const allowedOrigins = getAllowedOrigins();

  res.setHeader("Vary", "Origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cache-Control", "no-store");

  if (originHeader) {
    if (!allowedOrigins.includes(originHeader)) {
      if (req.method === "OPTIONS") {
        res.status(403).json({ error: "Origin not allowed", code: "CORS_FORBIDDEN" });
        return false;
      }
      return false;
    }
    res.setHeader("Access-Control-Allow-Origin", originHeader);
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
    res.setHeader("Access-Control-Max-Age", "600");
  }

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return false;
  }

  return true;
}

export function isOriginAllowed(req: any): boolean {
  const originHeader = typeof req.headers?.origin === "string" ? req.headers.origin.trim().replace(/\/+$/, "") : "";
  if (!originHeader) return true; // Same-origin / non-browser request (still requires auth token)
  return getAllowedOrigins().includes(originHeader);
}
