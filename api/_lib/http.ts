import crypto from "crypto";
import { applyCors, isOriginAllowed } from "./cors.js";
import { HttpError, sendJsonError } from "./errors.js";
import { logger } from "./logger.js";

export type HttpMethod = "GET" | "POST" | "DELETE" | "OPTIONS";

export interface HandlerContext {
  requestId: string;
}

export function createApiHandler(
  allowedMethods: HttpMethod[],
  handler: (req: any, res: any, ctx: HandlerContext) => Promise<void> | void
) {
  return async function apiRouteHandler(req: any, res: any): Promise<void> {
    const requestId =
      (typeof req.headers?.["x-request-id"] === "string" && req.headers["x-request-id"].slice(0, 64)) ||
      crypto.randomUUID();
    res.setHeader("X-Request-Id", requestId);

    try {
      if (!isOriginAllowed(req)) {
        if (req.method === "OPTIONS") {
          res.status(403).json({ error: "Origin not allowed", code: "CORS_FORBIDDEN", requestId });
          return;
        }
        throw new HttpError(403, "CORS_FORBIDDEN", "Origin is not allowed");
      }

      const proceed = applyCors(req, res);
      if (!proceed) return;

      const method = String(req.method || "").toUpperCase() as HttpMethod;
      if (!allowedMethods.includes(method)) {
        res.setHeader("Allow", allowedMethods.join(", "));
        throw new HttpError(405, "METHOD_NOT_ALLOWED", "Method not allowed");
      }

      await handler(req, res, { requestId });
    } catch (err) {
      if (!(err instanceof HttpError) || err.statusCode >= 500) {
        logger.error("api.handler_error", {
          requestId,
          method: req.method,
          path: req.url,
          error: err
        });
      }
      if (!res.headersSent) {
        sendJsonError(res, err, requestId);
      }
    }
  };
}

export async function readRawBody(req: any): Promise<Buffer> {
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody;
  if (typeof req.rawBody === "string") return Buffer.from(req.rawBody, "utf8");
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string") return Buffer.from(req.body, "utf8");

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer | string) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
