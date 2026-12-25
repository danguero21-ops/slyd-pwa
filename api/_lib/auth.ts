import { getAdminAuth } from "./firebaseAdmin.js";
import { isEmailVerificationEnforced } from "./env.js";
import { HttpError } from "./errors.js";

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  role?: string;
  isAdmin: boolean;
  tokenClaims: Record<string, unknown>;
}

export type TokenVerifier = (idToken: string, checkRevoked?: boolean) => Promise<AuthenticatedUser>;

let customTokenVerifier: TokenVerifier | null = null;

/**
 * Allows unit tests to inject a deterministic token verifier without live Firebase Admin creds.
 */
export function setTokenVerifierForTests(verifier: TokenVerifier | null): void {
  customTokenVerifier = verifier;
}

function extractBearerToken(req: any): string {
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    throw new HttpError(401, "AUTH_REQUIRED", "Authentication bearer token is required");
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new HttpError(401, "AUTH_REQUIRED", "Authentication bearer token is empty");
  }
  return token;
}

async function defaultVerifyToken(idToken: string, checkRevoked = false): Promise<AuthenticatedUser> {
  const decoded = await getAdminAuth().verifyIdToken(idToken, checkRevoked);
  const role = typeof decoded.role === "string" ? decoded.role : undefined;
  return {
    uid: decoded.uid,
    email: typeof decoded.email === "string" ? decoded.email : undefined,
    emailVerified: decoded.email_verified === true,
    role,
    // Admin privilege strictly via Firebase Auth Custom Claims (DEC-018) — NEVER hardcoded emails
    isAdmin: role === "admin",
    tokenClaims: decoded
  };
}

export interface RequireAuthOptions {
  checkRevoked?: boolean;
  requireEmailVerified?: boolean;
}

export async function requireAuth(
  req: any,
  options: RequireAuthOptions = {}
): Promise<AuthenticatedUser> {
  const token = extractBearerToken(req);
  const verifier = customTokenVerifier || defaultVerifyToken;

  let user: AuthenticatedUser;
  try {
    user = await verifier(token, options.checkRevoked === true);
  } catch (err: any) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(401, "AUTH_INVALID", "Invalid or expired authentication token");
  }

  if (!user || !user.uid) {
    throw new HttpError(401, "AUTH_INVALID", "Invalid authentication token payload");
  }

  const mustVerifyEmail =
    options.requireEmailVerified !== undefined
      ? options.requireEmailVerified
      : isEmailVerificationEnforced();

  if (mustVerifyEmail && !user.emailVerified) {
    throw new HttpError(
      403,
      "EMAIL_NOT_VERIFIED",
      "Please verify your email address before continuing"
    );
  }

  return user;
}

export async function requireAdmin(req: any): Promise<AuthenticatedUser> {
  const user = await requireAuth(req, { checkRevoked: true, requireEmailVerified: true });
  if (!user.isAdmin) {
    throw new HttpError(403, "ADMIN_REQUIRED", "Administrator privileges are required");
  }
  return user;
}
