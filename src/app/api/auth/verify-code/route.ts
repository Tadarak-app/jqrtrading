import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { adminAuth, adminDb, adminReady, normalizeEmail } from "@/lib/firebase-admin";

export const runtime = "nodejs";
const emailHash = (email: string) => createHash("sha256").update(email).digest("hex");

function firebaseAuthMessage(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (code === "auth/user-not-found") return "No Firebase account exists for this address. Request a new code to create one.";
  if (code === "auth/email-already-exists") return "A Firebase account with this email was created at the same time. Please request a new code and try again.";
  if (code === "auth/invalid-email") return "Firebase rejected this email address. Check the address and try again.";
  if (code === "auth/operation-not-allowed") return "Email sign-in is disabled in Firebase Authentication. Enable the email provider and try again.";
  if (code === "auth/too-many-requests") return "Firebase temporarily limited account changes. Wait a while, then request a new code.";
  if (code === "auth/insufficient-permission" || code === "permission-denied") return "Firebase Admin cannot update this account. Check the service-account permissions in Vercel.";
  return "The code was accepted, but Firebase could not prepare this account. Check Firebase Admin configuration and try again.";
}

export async function POST(request: Request) {
  try {
    if (!adminReady || !adminAuth || !adminDb) return Response.json({ error: "Passwordless sign-in is not configured yet. Add Firebase Admin settings in Vercel." }, { status: 503 });
    const { email: rawEmail, code: rawCode } = await request.json();
    const email = normalizeEmail(rawEmail);
    const code = typeof rawCode === "string" ? rawCode.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) return Response.json({ error: "Enter the six-digit code sent to your email." }, { status: 400 });
    const secret = process.env.OTP_HMAC_SECRET;
    if (!secret) return Response.json({ error: "Email code verification is not configured. Add OTP_HMAC_SECRET in Vercel." }, { status: 503 });
    const key = emailHash(email);
    const ref = adminDb.collection("emailOtps").doc(key);
    const verdict = await adminDb.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { ok: false as const, error: "No active code found. Request a new code." };
      const data = snap.data()!;
      if (data.expiresAt <= Date.now()) { tx.delete(ref); return { ok: false as const, error: "That code has expired. Request a new one." }; }
      if ((data.attempts || 0) >= 5) { tx.delete(ref); return { ok: false as const, error: "Too many attempts. Request a new code." }; }
      const submitted = createHmac("sha256", secret).update(`${email}:${code}`).digest("hex");
      const stored = String(data.codeHash || "");
      const matched = stored.length === submitted.length && timingSafeEqual(Buffer.from(stored), Buffer.from(submitted));
      if (!matched) {
        const attempts = (data.attempts || 0) + 1;
        if (attempts >= 5) tx.delete(ref); else tx.update(ref, { attempts });
        return { ok: false as const, error: attempts >= 5 ? "Too many attempts. Request a new code." : "That code does not match. Check it and try again." };
      }
      tx.delete(ref);
      return { ok: true as const };
    });
    if (!verdict.ok) return Response.json({ error: verdict.error }, { status: 400 });

    let user;
    try {
      user = await adminAuth.getUserByEmail(email);
      if (!user.emailVerified) user = await adminAuth.updateUser(user.uid, { emailVerified: true });
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      if (code !== "auth/user-not-found") throw error;
      user = await adminAuth.createUser({ email, emailVerified: true });
    }
    const token = await adminAuth.createCustomToken(user.uid, { authMethod: "email_code" });
    return Response.json({ token });
  } catch (error) {
    console.error("verify-code error", error);
    return Response.json({ error: firebaseAuthMessage(error) }, { status: 500 });
  }
}
