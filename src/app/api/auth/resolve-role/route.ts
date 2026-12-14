import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb, adminReady, normalizeEmail, SUPER_ADMINS, verifiedUser } from "@/lib/firebase-admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!adminReady || !adminAuth || !adminDb) return Response.json({ error: "Firebase role resolution is not configured. Add Firebase Admin settings in Vercel." }, { status: 503 });
    const decoded = await verifiedUser(request);
    const email = normalizeEmail(decoded.email);
    if (!email) return Response.json({ error: "A verified email address is required to resolve your JQR account role." }, { status: 400 });
    if (decoded.email_verified !== true) return Response.json({ error: "Firebase reports that this email is not verified. Verify your address and sign in again." }, { status: 403 });

    const userRef = adminDb.collection("users").doc(decoded.uid);
    const allowRef = adminDb.collection("adminAllowlist").doc(email);
    const result = await adminDb.runTransaction(async tx => {
      const [profileSnap, allowSnap] = await Promise.all([tx.get(userRef), tx.get(allowRef)]);
      const profile = profileSnap.data() || {};
      const isSuperAdmin = SUPER_ADMINS.some(address => normalizeEmail(address) === email);
      const role = isSuperAdmin ? "super_admin" : allowSnap.exists && allowSnap.data()?.active === true ? "admin" : "customer";
      const authMethod = decoded.authMethod === "email_code" || decoded.firebase?.sign_in_provider === "custom"
        ? "email_code"
        : decoded.firebase?.sign_in_provider === "google.com" ? "google" : String(profile.authMethod || "unknown");
      const displayName = typeof decoded.name === "string" && decoded.name ? decoded.name : String(profile.displayName || "");
      const profileNeedsUpdate = !profileSnap.exists || profile.email !== email || profile.role !== role || profile.authMethod !== authMethod || profile.displayName !== displayName;
      if (profileNeedsUpdate) {
        const patch: Record<string, unknown> = {
          uid: decoded.uid,
          email,
          displayName,
          authMethod,
          role,
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (!profileSnap.exists) patch.createdAt = FieldValue.serverTimestamp();
        if (typeof decoded.picture === "string" && decoded.picture) patch.photoURL = decoded.picture;
        tx.set(userRef, patch, { merge: true });
      }
      return { role, authMethod, displayName, photoURL: typeof profile.photoURL === "string" ? profile.photoURL : typeof decoded.picture === "string" ? decoded.picture : "", preferredPhone: typeof profile.preferredPhone === "string" ? profile.preferredPhone : "" };
    });

    const authUser = await adminAuth.getUser(decoded.uid);
    if (authUser.customClaims?.role !== result.role || authUser.customClaims?.authMethod !== result.authMethod) {
      await adminAuth.setCustomUserClaims(decoded.uid, { ...authUser.customClaims, role: result.role, authMethod: result.authMethod });
    }
    return Response.json({ email, ...result });
  } catch (error) {
    console.error("role resolution error", error);
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    const message = error instanceof Error ? error.message : "";
    if (/token|bearer|authentication/i.test(message) || code === "auth/id-token-expired" || code === "auth/argument-error") {
      return Response.json({ error: "Your Firebase sign-in session is invalid or expired. Sign out and sign in again." }, { status: 401 });
    }
    if (code === "auth/insufficient-permission" || code === "auth/invalid-credential") {
      return Response.json({ error: "Firebase Authentication denied the account lookup. Verify the Firebase Admin service-account permissions and project ID in Vercel." }, { status: 500 });
    }
    if (code === "auth/user-not-found") {
      return Response.json({ error: "Firebase could not find the account for this signed-in session. Sign out and sign in again to recreate your JQR profile." }, { status: 401 });
    }
    if (code === "permission-denied" || code === "7") {
      return Response.json({ error: "Firebase denied the server role check. Verify the Firebase Admin service-account permissions and project ID in Vercel." }, { status: 500 });
    }
    if (code === "unavailable" || code === "14") {
      return Response.json({ error: "Firebase is temporarily unavailable. Your current role could not be confirmed; refresh or sign in again." }, { status: 503 });
    }
    return Response.json({ error: "Your sign-in is active, but Firebase could not confirm your latest JQR role. Check the Firebase Admin configuration and try again." }, { status: 500 });
  }
}
