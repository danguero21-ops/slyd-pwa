import { z } from "zod";
import { HttpError } from "./errors.js";

export const planIdSchema = z.enum(["weekly", "monthly", "quarterly", "annual"]);

export const createCheckoutSessionSchema = z.object({
  planId: planIdSchema.default("monthly")
});

export const verifySessionQuerySchema = z.object({
  session_id: z.string().trim().min(5).max(200)
});

export const shieldVerifySchema = z.object({
  profileImage: z.string().min(50).max(5_000_000),
  selfieImage: z.string().min(50).max(5_000_000),
  challengeId: z.string().max(64).optional(),
  biometricConsentAccepted: z.literal(true, {
    message: "Explicit biometric processing consent is required"
  })
});

export const icebreakersSchema = z.object({
  profileName: z.string().trim().max(80).optional().default("there"),
  profileBio: z.string().trim().max(500).optional().default(""),
  interests: z.array(z.string().trim().max(40)).max(20).optional().default([])
});

export const placesSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(160),
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180)
});

export const accountDeleteSchema = z.object({
  confirmation: z.literal("DELETE MY ACCOUNT"),
  reason: z.string().trim().max(300).optional()
});

export const adminChatInspectSchema = z.object({
  chatId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  reportId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  reason: z.string().trim().min(10).max(500)
});

export const shieldAiResponseSchema = z.object({
  verified: z.boolean(),
  confidence: z.number().finite().min(0).max(1),
  reason: z.string().min(1).max(300)
});

export function parseWithZod<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      result.error.issues.map((i) => i.message).join("; ") || "Invalid request payload"
    );
  }
  return result.data;
}
