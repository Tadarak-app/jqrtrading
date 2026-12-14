import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb, adminReady, normalizeEmail, SUPER_ADMINS, verifiedUser } from "@/lib/firebase-admin";

export const runtime = "nodejs";
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export async function POST(request: Request) {
  try {
    const database = adminDb;
    const authAdmin = adminAuth;
    if (!adminReady || !authAdmin || !database) return Response.json({ error: "Firebase sign-in profile and role sync is not configured. Configure Firebase Admin to enable sign-in." }, { status: 503 });
    const decoded = await verifiedUser(request);
    const email = normalizeEmail(decoded.email);
    const uid = decoded.uid;
    if (!email) return Response.json({ error: "A verified email address is required to complete sign-in." }, { status: 400 });
    if (decoded.email_verified !== true) return Response.json({ error: "Verify your email address before JQR can resolve your account role." }, { status: 403 });
    const userRef = database.collection("users").doc(uid);
    const allowRef = database.collection("adminAllowlist").doc(email);
    const result = await database.runTransaction(async tx => {
      const [profile, allow] = await Promise.all([tx.get(userRef), tx.get(allowRef)]);
      const isSuper = SUPER_ADMINS.some(superAdminEmail => normalizeEmail(superAdminEmail) === email);
      const isAdmin = !isSuper && allow.exists && allow.data()?.active === true;
      const role = isSuper ? "super_admin" : isAdmin ? "admin" : "customer";
      const authMethod = decoded.authMethod === "email_code" || decoded.firebase?.sign_in_provider === "custom" ? "email_code" : decoded.firebase?.sign_in_provider === "google.com" ? "google" : "unknown";
      const createdAt = profile.exists ? profile.data()?.createdAt : FieldValue.serverTimestamp();
      const displayName = decoded.name || profile.data()?.displayName || "";
      tx.set(userRef, { uid, email, displayName, authMethod, role, createdAt, lastSignInAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      const logRef = database.collection("signInLogs").doc();
      tx.set(logRef, { uid, email, displayName, authMethod, eventType: profile.exists ? "returning_login" : "new_user", createdAt: FieldValue.serverTimestamp() });
      return { role, authMethod, eventType: profile.exists ? "returning_login" : "new_user", displayName };
    });
    try {
      await authAdmin.setCustomUserClaims(uid, { role: result.role, authMethod: result.authMethod });
    } catch (error) {
      console.error("auth sync custom claims error", error);
      return Response.json({ error: "Your JQR profile was saved, but account permissions could not be refreshed. Sign out and sign in again; contact support if this continues." }, { status: 500 });
    }

    let notificationSent = false;
    let notificationWarning: string | undefined;
    if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) {
      try {
        const stamp = new Date().toISOString();
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: process.env.EMAIL_FROM,
            to: ["czarzohaib@gmail.com"],
            subject: `JQR Trading ${result.eventType === "new_user" ? "new sign-up" : "sign-in"}: ${email}`,
            text: `JQR Trading sign-in alert\nEmail: ${email}\nName: ${result.displayName || "Not specified yet"}\nMethod: ${result.authMethod}\nEvent: ${result.eventType}\nTimestamp: ${stamp}\nRole: ${result.role}`,
            html: `<div style="font-family:Arial,sans-serif;color:#201E35"><h2>JQR Trading ${result.eventType === "new_user" ? "new sign-up" : "sign-in"}</h2><p><b>Email:</b> ${escapeHtml(email)}</p><p><b>Name:</b> ${escapeHtml(result.displayName || "Not specified yet")}</p><p><b>Method:</b> ${escapeHtml(result.authMethod)}</p><p><b>Event:</b> ${escapeHtml(result.eventType)}</p><p><b>Time (UTC):</b> ${stamp}</p><p><b>Role:</b> ${escapeHtml(result.role)}</p></div>`,
          }),
        });
        notificationSent = response.ok;
        if (!response.ok) { notificationWarning = "The sign-in was recorded, but the alert email could not be delivered."; console.error("Resend alert failure", await response.text()); }
      } catch (error) { notificationWarning = "The sign-in was recorded, but alert delivery failed."; console.error("Alert delivery error", error); }
    } else notificationWarning = "The sign-in was recorded; add RESEND_API_KEY and EMAIL_FROM to enable the email alert.";

    return Response.json({ role: result.role, authMethod: result.authMethod, notificationSent, notificationWarning });
  } catch (error) {
    console.error("auth sync error", error);
    const isTokenError = error instanceof Error && /token|bearer|authentication/i.test(error.message);
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    const message = isTokenError
      ? "Sign-in session could not be verified. Please sign in again."
      : code === "permission-denied" || code === "7"
        ? "Firebase denied the server request to save your JQR profile and role. Check the Firebase Admin service-account permissions."
        : code === "unavailable" || code === "14"
          ? "Firebase is temporarily unavailable. Your JQR profile and role were not confirmed; please try again."
          : "Your sign-in was verified, but JQR could not save your profile, role, or sign-in record. Please retry; if this continues, contact support.";
    return Response.json({ error: message }, { status: isTokenError ? 401 : 500 });
  }
}
