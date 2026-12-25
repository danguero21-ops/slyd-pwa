import { cert, getApps, initializeApp, applicationDefault, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage, type Storage } from "firebase-admin/storage";
import { assertNotProductionInNonProdMode, getServerEnv } from "./env.js";
import { HttpError } from "./errors.js";

let cachedApp: App | null = null;
let cachedDb: Firestore | null = null;

export function getFirebaseAdminApp(): App {
  if (cachedApp) return cachedApp;
  const existing = getApps()[0];
  if (existing) {
    cachedApp = existing;
    return cachedApp;
  }

  const env = getServerEnv();
  const rawServiceAccount = (env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();

  if (rawServiceAccount) {
    let parsed: Record<string, any>;
    try {
      parsed = JSON.parse(rawServiceAccount);
    } catch {
      throw new HttpError(503, "FIREBASE_CONFIG_INVALID", "FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON");
    }
    const projectId = env.FIREBASE_PROJECT_ID || parsed.project_id;
    assertNotProductionInNonProdMode(projectId);

    cachedApp = initializeApp({
      credential: cert(parsed as any),
      projectId,
      storageBucket: env.FIREBASE_STORAGE_BUCKET || undefined
    });
    return cachedApp;
  }

  // Fallback to Application Default Credentials (for GCP/Cloud Run or Firebase Emulator env vars)
  const isEmulator = Boolean(
    process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST
  );
  if (!isEmulator && !env.FIREBASE_PROJECT_ID) {
    throw new HttpError(
      503,
      "FIREBASE_NOT_CONFIGURED",
      "Firebase Admin credentials are not configured"
    );
  }

  assertNotProductionInNonProdMode(env.FIREBASE_PROJECT_ID);

  cachedApp = initializeApp({
    credential: isEmulator ? undefined : applicationDefault(),
    projectId: env.FIREBASE_PROJECT_ID,
    storageBucket: env.FIREBASE_STORAGE_BUCKET || undefined
  });
  return cachedApp;
}

export function getAdminAuth(): Auth {
  return getAuth(getFirebaseAdminApp());
}

export function getAdminDb(): Firestore {
  if (cachedDb) return cachedDb;
  const env = getServerEnv();
  const app = getFirebaseAdminApp();
  const dbId = (env.FIREBASE_FIRESTORE_DATABASE_ID || "").trim();
  cachedDb = dbId && dbId !== "(default)" ? getFirestore(app, dbId) : getFirestore(app);
  return cachedDb;
}

export function getAdminStorage(): Storage {
  return getStorage(getFirebaseAdminApp());
}
