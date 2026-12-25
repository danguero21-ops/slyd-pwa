export class HttpError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function isHttpError(err: unknown): err is HttpError {
  return err instanceof HttpError;
}

export function sendJsonError(res: any, err: unknown, requestId?: string): void {
  if (isHttpError(err)) {
    const payload: Record<string, unknown> = {
      error: err.message,
      code: err.code
    };
    if (requestId) payload.requestId = requestId;
    if (err.statusCode < 500 && err.details !== undefined) {
      payload.details = err.details;
    }
    res.status(err.statusCode).json(payload);
    return;
  }

  const payload: Record<string, unknown> = {
    error: "Internal server error",
    code: "INTERNAL_ERROR"
  };
  if (requestId) payload.requestId = requestId;
  res.status(500).json(payload);
}
