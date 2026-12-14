import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { adminAuth, adminDb, adminReady, normalizeEmail } from "@/lib/firebase-admin";

export const runtime = "nodejs";
const emailHash = (email: string) => createHash("sha256").update(email).digest("hex");

export async function POST(request: Request) {
  try {
    if (!adminReady || !adminAuth || !adminDb) return Response.json({ error: "Passwordless sign-in is not configured yet. Add Firebase Admin settings in Vercel." }, { status: 503 });
    const { email: rawEmail, code: rawCode } = await request.json();
    const email = normalizeEmail(rawEmail);
    const code = typeof rawCode === "string" ? rawCode.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) return Response.json({ error: "Enter the six-digit code sent to your email." }, { status: 400 });
    const secret = process.env.OTP_HMAC_SECRET;
    if (!secret) return Response.json({ error: "Email code verification is not configured." }, { status: 503 });
    const key = emailHash(email);
    const ref = adminDb.collection("emailOtps").doc(key);
    const verdict = await adminDb.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { ok: false, error: "No active code found. Request a new code." };
      const data = snap.data()!;
      if (data.expiresAt <= Date.now()) { tx.delete(ref); return { ok: false, error: "That code has expired. Request a new one." }; }
      if ((data.attempts || 0) >= 5) { tx.delete(ref); return { ok: false, error: "Too many attempts. Request a new code." }; }
      const submitted = createHmac("sha256", secret).update(`${email}:${code}`).digest("hex");
      const stored = String(data.codeHash || "");
      const matched = stored.length === submitted.length && timingSafeEqual(Buffer.from(stored), Buffer.from(submitted));
      if (!matched) {
        const attempts = (data.attempts || 0) + 1;
        if (attempts >= 5) tx.delete(ref); else tx.update(ref, { attempts });
        return { ok: false, error: attempts >= 5 ? "Too many attempts. Request a new code." : "That code does not match. Check it and try again." };
      }
      tx.delete(ref);
      return { ok: true };
    });
    if (!verdict.ok) return Response.json({ error: verdict.error }, { status: 400 });

    let user;
    try { user = await adminAuth.getUserByEmail(email); }
    catch { user = await adminAuth.createUser({ email, emailVerified: true }); }
    const token = await adminAuth.createCustomToken(user.uid, { authMethod: "email_code" });
    return Response.json({ token });
  } catch (error) {
    console.error("verify-code error", error);
    return Response.json({ error: "Could not verify the code right now." }, { status: 500 });
  }
}
