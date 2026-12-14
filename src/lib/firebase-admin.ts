import "server-only";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

function initAdmin() {
  if (getApps().length) return getApps()[0];
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const serviceAccount = JSON.parse(raw);
    return initializeApp({ credential: cert(serviceAccount), projectId: serviceAccount.project_id });
  } catch (error) {
    console.error("Firebase Admin initialization failed. Check FIREBASE_SERVICE_ACCOUNT_JSON.", error);
    return null;
  }
}
const adminApp = initAdmin();
export const adminAuth = adminApp ? getAuth(adminApp) : null;
export const adminDb = adminApp ? getFirestore(adminApp) : null;
export const adminReady = Boolean(adminApp && adminAuth && adminDb);
export const SUPER_ADMINS = ["czarzohaib@gmail.com", "info@jqrtrading.co.za"] as const;
export function normalizeEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}
export async function verifiedUser(request: Request) {
  if (!adminAuth) throw new Error("Firebase Admin is not configured.");
  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ")) throw new Error("Missing bearer token.");
  return adminAuth.verifyIdToken(header.slice(7));
}
