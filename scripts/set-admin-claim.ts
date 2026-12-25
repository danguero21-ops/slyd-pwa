/**
 * Safe one-time CLI template to grant Firebase Auth Custom Claims (`role: 'admin'`).
 * DEC-018: NEVER run automatically. Daniel must explicitly specify the authorized UID/email
 * and target environment (staging first!).
 *
 * Usage (staging):
 *   $env:FIREBASE_SERVICE_ACCOUNT_JSON = '...'
 *   $env:FIREBASE_PROJECT_ID = 'slyd-staging'
 *   npx tsx scripts/set-admin-claim.ts --email admin@example.com --confirm
 */
import { getAdminAuth } from "../api/_lib/firebaseAdmin.js";

async function main() {
  const args = process.argv.slice(2);
  const emailIdx = args.indexOf("--email");
  const email = emailIdx >= 0 ? args[emailIdx + 1] : "";
  const confirmed = args.includes("--confirm");

  if (!email || !confirmed) {
    console.error("Usage: npx tsx scripts/set-admin-claim.ts --email <email> --confirm");
    process.exit(1);
  }

  const auth = getAdminAuth();
  const user = await auth.getUserByEmail(email);
  await auth.setCustomUserClaims(user.uid, {
    ...(user.customClaims || {}),
    role: "admin"
  });
  console.log(`Set Custom Claim role=admin on uid=${user.uid} (project=${process.env.FIREBASE_PROJECT_ID || "from-sa"})`);
  console.log("User must sign out and sign back in (or refresh ID token) to receive the new claim.");
}

main().catch((err) => {
  console.error("Failed to set admin claim:", err instanceof Error ? err.message : err);
  process.exit(1);
});
