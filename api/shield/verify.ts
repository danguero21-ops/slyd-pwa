import { GoogleGenAI } from "@google/genai";
import { requireAuth } from "../_lib/auth.js";
import { getShieldMinConfidence, requireEnv } from "../_lib/env.js";
import { HttpError } from "../_lib/errors.js";
import { getAdminDb } from "../_lib/firebaseAdmin.js";
import { createApiHandler } from "../_lib/http.js";
import { logger } from "../_lib/logger.js";
import { enforceRateLimit } from "../_lib/rateLimit.js";
import { parseWithZod, shieldAiResponseSchema, shieldVerifySchema } from "../_lib/schemas.js";

export interface ShieldComparisonResult {
  verified: boolean;
  confidence: number;
  reason: string;
}

export type ShieldComparator = (
  profileImageBase64: string,
  selfieImageBase64: string
) => Promise<string>;

export type ShieldPersistence = (
  uid: string,
  record: {
    verified: boolean;
    confidence: number;
    reason: string;
    challengeId?: string;
    checkedAt: number;
    provider: "gemini_interim_comparison";
  }
) => Promise<void>;

function extractCleanImageData(raw: string, fieldName: string): { mimeType: string; data: string } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "/logo.png" || trimmed.startsWith("http://") || trimmed.startsWith("/")) {
    throw new HttpError(400, "INVALID_REFERENCE_IMAGE", `${fieldName} must be a valid captured image`);
  }

  const dataUrlMatch = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(trimmed);
  if (!dataUrlMatch) {
    throw new HttpError(400, "INVALID_IMAGE_FORMAT", `${fieldName} must be a base64 JPEG, PNG, or WebP image`);
  }

  const mimeType = dataUrlMatch[1].toLowerCase() === "image/jpg" ? "image/jpeg" : dataUrlMatch[1].toLowerCase();
  const data = dataUrlMatch[2];
  if (data.length < 100) {
    throw new HttpError(400, "INVALID_IMAGE_DATA", `${fieldName} appears empty or corrupted`);
  }

  return { mimeType, data };
}

/**
 * Strictly parses AI comparison response. FAIL-CLOSED:
 * - Invalid JSON -> rejected
 * - Missing/wrong types -> rejected
 * - verified !== true -> rejected (even if confidence is 0.99!)
 * - confidence < threshold -> rejected
 * - Never matches substrings like raw.includes("verified") (which matched "not verified"!)
 */
export function evaluateShieldComparisonStrict(
  rawText: string,
  minConfidence = getShieldMinConfidence()
): ShieldComparisonResult {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return {
      verified: false,
      confidence: 0,
      reason: "Verification response was empty. Please retake your photo in clear lighting."
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return {
      verified: false,
      confidence: 0,
      reason: "Verification could not be reliably evaluated. Please try again."
    };
  }

  const validated = shieldAiResponseSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      verified: false,
      confidence: 0,
      reason: "Verification response was malformed. Please try again."
    };
  }

  const { verified, confidence, reason } = validated.data;
  if (verified !== true || confidence < minConfidence) {
    return {
      verified: false,
      confidence,
      reason:
        reason ||
        "We could not confirm a match. Please retry in bright, even lighting with your face clearly visible."
    };
  }

  return {
    verified: true,
    confidence,
    reason
  };
}

let testComparator: ShieldComparator | null = null;
let testPersistence: ShieldPersistence | null = null;

export function setShieldTestHooks(hooks: {
  comparator?: ShieldComparator | null;
  persistence?: ShieldPersistence | null;
}): void {
  if (hooks.comparator !== undefined) testComparator = hooks.comparator;
  if (hooks.persistence !== undefined) testPersistence = hooks.persistence;
}

async function defaultGeminiComparator(
  profileData: { mimeType: string; data: string },
  selfieData: { mimeType: string; data: string }
): Promise<string> {
  const apiKey = requireEnv("GEMINI_API_KEY");
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: {
      parts: [
        { inlineData: { data: profileData.data, mimeType: profileData.mimeType } },
        { inlineData: { data: selfieData.data, mimeType: selfieData.mimeType } },
        {
          text: `Compare the first image (profile reference photo) with the second image (verification selfie).
Determine whether they depict the same human adult face. Reject images of screens, cartoons, animals, obscured faces, or clearly different individuals.
Reply strictly with JSON:
{"verified": boolean, "confidence": number between 0 and 1, "reason": "short 1 sentence explanation"}`
        }
      ]
    },
    config: { responseMimeType: "application/json", temperature: 0.1 }
  });
  return response.text || "";
}

async function defaultPersistVerification(
  uid: string,
  record: {
    verified: boolean;
    confidence: number;
    reason: string;
    challengeId?: string;
    checkedAt: number;
    provider: "gemini_interim_comparison";
  }
): Promise<void> {
  const db = getAdminDb();
  const batch = db.batch();

  const verificationRef = db.collection("users_verification").doc(uid);
  const publicRef = db.collection("users_public").doc(uid);

  batch.set(
    verificationRef,
    {
      status: record.verified ? "verified" : "failed",
      confidence: record.confidence,
      lastReason: record.reason,
      lastChallengeId: record.challengeId || null,
      lastAttemptAt: record.checkedAt,
      ...(record.verified ? { lastVerifiedAt: record.checkedAt } : {}),
      provider: record.provider,
      policyConsentAt: record.checkedAt,
      livenessGuarantee: false
    },
    { merge: true }
  );

  // Only flip public boolean badge on strict pass; server-only write (clients forbidden in rules)
  if (record.verified) {
    batch.set(
      publicRef,
      {
        isVerified: true,
        isShieldVerified: true,
        shieldVerifiedAt: record.checkedAt
      },
      { merge: true }
    );
  }

  await batch.commit();
}

export default createApiHandler(["POST"], async (req, res, { requestId }) => {
  const user = await requireAuth(req, { requireEmailVerified: false });
  await enforceRateLimit(req, res, {
    namespace: "shield_verify",
    identifier: user.uid,
    limit: 5,
    windowMs: 10 * 60_000
  });

  const payload = parseWithZod(shieldVerifySchema, req.body || {});
  const profileImg = extractCleanImageData(payload.profileImage, "Reference photo");
  const selfieImg = extractCleanImageData(payload.selfieImage, "Verification selfie");

  const checkedAt = Date.now();
  let rawOutput: string;
  try {
    rawOutput = testComparator
      ? await testComparator(payload.profileImage, payload.selfieImage)
      : await defaultGeminiComparator(profileImg, selfieImg);
  } catch (err) {
    logger.error("shield.provider_error", { requestId, uid: user.uid, error: err });
    // FAIL CLOSED: provider outage NEVER approves an account
    res.status(503).json({
      verified: false,
      confidence: 0,
      reason: "Verification service is temporarily unavailable. Please retry in a moment.",
      code: "VERIFICATION_UNAVAILABLE",
      livenessGuarantee: false
    });
    return;
  }

  const evaluation = evaluateShieldComparisonStrict(rawOutput, getShieldMinConfidence());

  try {
    const persist = testPersistence || defaultPersistVerification;
    await persist(user.uid, {
      verified: evaluation.verified,
      confidence: evaluation.confidence,
      reason: evaluation.reason,
      challengeId: payload.challengeId,
      checkedAt,
      provider: "gemini_interim_comparison"
    });
  } catch (err) {
    logger.error("shield.persist_failed", { requestId, uid: user.uid, error: err });
    throw new HttpError(503, "VERIFICATION_PERSIST_FAILED", "Could not record verification result. Please retry.");
  }

  res.status(200).json({
    verified: evaluation.verified,
    confidence: evaluation.confidence,
    reason: evaluation.reason,
    provider: "gemini_interim_comparison",
    // DEC-004: Honest disclosure — image comparison is NOT definitive liveness detection
    livenessGuarantee: false
  });
});
