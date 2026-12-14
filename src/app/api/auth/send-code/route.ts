import { createHash, createHmac, randomInt } from "node:crypto";
import { adminDb, adminReady, normalizeEmail } from "@/lib/firebase-admin";

export const runtime = "nodejs";
const emailHash = (email: string) => createHash("sha256").update(email).digest("hex");
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export async function POST(request: Request) {
  try {
    if (!adminReady || !adminDb) return Response.json({ error: "Passwordless sign-in is not configured yet. Add Firebase Admin and email-provider settings in Vercel." }, { status: 503 });
    const { email: rawEmail } = await request.json();
    const email = normalizeEmail(rawEmail);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
    const { RESEND_API_KEY, EMAIL_FROM, OTP_HMAC_SECRET } = process.env;
    if (!RESEND_API_KEY || !EMAIL_FROM || !OTP_HMAC_SECRET) return Response.json({ error: "Email verification is not configured. Add RESEND_API_KEY, EMAIL_FROM, and OTP_HMAC_SECRET in Vercel." }, { status: 503 });

    const hash = emailHash(email);
    const now = Date.now();
    const rateRef = adminDb.collection("emailCodeRateLimits").doc(hash);
    const allowed = await adminDb.runTransaction(async tx => {
      const snap = await tx.get(rateRef);
      const times: number[] = (snap.exists ? snap.data()?.times : []) || [];
      const recent = times.filter(t => now - t < 60 * 60 * 1000);
      if (recent.length >= 5 || recent.some(t => now - t < 60 * 1000)) return false;
      tx.set(rateRef, { times: [...recent, now], updatedAt: now }, { merge: true });
      return true;
    });
    if (!allowed) return Response.json({ error: "Please wait a minute before requesting another code. A maximum of five codes per hour is allowed." }, { status: 429 });

    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const codeHash = createHmac("sha256", OTP_HMAC_SECRET).update(`${email}:${code}`).digest("hex");
    await adminDb.collection("emailOtps").doc(hash).set({ email, codeHash, expiresAt: now + 10 * 60 * 1000, attempts: 0, createdAt: now });
    const safeEmail = escapeHtml(email);
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: EMAIL_FROM,
        to: [email],
        subject: "Your JQR Trading sign-in code",
        text: `Your JQR Trading verification code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
        html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#201E35"><p>Sign in to JQR Trading</p><p style="font-size:32px;font-weight:700;letter-spacing:8px">${code}</p><p>This code expires in 10 minutes and was requested for ${safeEmail}.</p><p>If you did not request this, you can ignore this email.</p></div>`,
      }),
    });
    if (!result.ok) {
      await adminDb.collection("emailOtps").doc(hash).delete();
      console.error("Resend delivery failure", await result.text());
      return Response.json({ error: "We could not send the email code. Check the configured sender and try again." }, { status: 502 });
    }
    return Response.json({ ok: true, expiresInSeconds: 600 });
  } catch (error) {
    console.error("send-code error", error);
    return Response.json({ error: "Could not send a verification code right now." }, { status: 500 });
  }
}
