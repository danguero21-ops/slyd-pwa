import { authFetch } from "../src/lib/authFetch";

export interface GeminiResult {
  text: string;
}

export interface VerificationResult {
  verified: boolean;
  confidence: number;
  reason: string;
  livenessGuarantee?: boolean;
}

/**
 * DEC-011: Simulated AI impersonation of real users is disabled.
 */
export const getGeminiResponse = async (): Promise<GeminiResult> => {
  throw new Error("Simulated AI user chat is disabled.");
};

/**
 * Request clearly labeled AI icebreakers proxied via authenticated backend route.
 */
export const getIcebreakers = async (
  profileName: string,
  profileBio: string,
  interests: string[]
): Promise<string[]> => {
  try {
    const res = await authFetch("/api/ai/icebreakers", {
      method: "POST",
      body: JSON.stringify({
        profileName,
        profileBio,
        interests
      })
    });

    if (!res.ok) {
      throw new Error(`Server returned ${res.status}`);
    }

    const data = await res.json();
    return Array.isArray(data.icebreakers) ? data.icebreakers : [];
  } catch (error) {
    console.error("Proxied Icebreaker Error:", error);
    return [];
  }
};

/**
 * Request server-side face comparison via authenticated, fail-closed Shield endpoint.
 * Note (DEC-004): Interim comparison is NOT definitive liveness detection.
 */
export const verifyIdentity = async (
  profileImageBase64: string,
  selfieImageBase64: string,
  options: { biometricConsentAccepted: boolean; challengeId?: string }
): Promise<VerificationResult> => {
  if (!options.biometricConsentAccepted) {
    return {
      verified: false,
      confidence: 0,
      reason: "Please accept the verification photo processing notice to continue.",
      livenessGuarantee: false
    };
  }

  try {
    const res = await authFetch("/api/shield/verify", {
      method: "POST",
      body: JSON.stringify({
        profileImage: profileImageBase64,
        selfieImage: selfieImageBase64,
        challengeId: options.challengeId,
        biometricConsentAccepted: true
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        verified: false,
        confidence: 0,
        reason: data.error || data.reason || `Verification failed (${res.status}). Please retry.`,
        livenessGuarantee: false
      };
    }

    return {
      verified: data.verified === true,
      confidence: typeof data.confidence === "number" ? data.confidence : 0,
      reason: typeof data.reason === "string" ? data.reason : "Verification could not be confirmed.",
      livenessGuarantee: false
    };
  } catch (error) {
    console.error("Proxied Verification Error:", error);
    return {
      verified: false,
      confidence: 0,
      reason: "Verification service temporarily unavailable. Please try again.",
      livenessGuarantee: false
    };
  }
};
