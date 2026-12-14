import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb, adminReady, verifiedUser } from "@/lib/firebase-admin";

export const runtime = "nodejs";
const RECIPIENT = "czarzohaib@gmail.com";
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
const cleanText = (value: unknown, maxLength: number) => typeof value === "string" ? value.trim().slice(0, maxLength) : "";

type SubmittedItem = { name: string; quantity: number; priceLabel: string; priceLabels: string[] };

function configuredEmailError(persisted: boolean) {
  return `Visit request ${persisted ? "was saved in Firestore, but email could not be sent" : "could not be sent"}. Configure RESEND_API_KEY and a verified EMAIL_FROM sender in Vercel${persisted ? "; the shop can review the saved request" : " and then submit again"}.`;
}

export async function POST(request: Request) {
  try {
    let payload: Record<string, unknown>;
    try { payload = await request.json(); }
    catch { return Response.json({ error: "The visit request was not valid JSON. Please review the form and try again." }, { status: 400 }); }

    const contactName = cleanText(payload.contactName, 120);
    const contactPhone = cleanText(payload.contactPhone, 80);
    const visitDate = cleanText(payload.visitDate, 10);
    const visitTime = cleanText(payload.visitTime, 5);
    const notes = cleanText(payload.notes, 2000);
    const parsedVisitDate = new Date(`${visitDate}T00:00:00Z`);
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(visitDate) && !Number.isNaN(parsedVisitDate.getTime()) && parsedVisitDate.toISOString().slice(0, 10) === visitDate;
    const validTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(visitTime);
    if (!contactName || !contactPhone || !validDate || !validTime) {
      return Response.json({ error: "Enter your name, phone number, a valid visit date and a valid preferred time." }, { status: 400 });
    }
    if (!Array.isArray(payload.items) || payload.items.length < 1 || payload.items.length > 30) {
      return Response.json({ error: "Select at least one item (up to 30) before sending the visit request." }, { status: 400 });
    }
    const items: SubmittedItem[] = [];
    for (const rawItem of payload.items) {
      if (!rawItem || typeof rawItem !== "object") return Response.json({ error: "One of the selected items is invalid. Refresh the catalogue and try again." }, { status: 400 });
      const item = rawItem as Record<string, unknown>;
      const name = cleanText(item.name, 200);
      const quantity = item.quantity;
      const priceLabel = cleanText(item.priceLabel, 500);
      const priceLabels = Array.isArray(item.priceLabels) ? item.priceLabels.slice(0, 20).map(label => cleanText(label, 200)).filter(Boolean) : [];
      if (!name || !Number.isInteger(quantity) || Number(quantity) < 1 || Number(quantity) > 100 || (!priceLabel && priceLabels.length === 0)) {
        return Response.json({ error: "A selected item is missing its name, quantity or captured price. Refresh the catalogue and try again." }, { status: 400 });
      }
      items.push({ name, quantity: Number(quantity), priceLabel: priceLabel || priceLabels.join(" / "), priceLabels });
    }

    let uid = "guest";
    const authorization = request.headers.get("authorization");
    if (authorization?.startsWith("Bearer ") && adminAuth) {
      try { uid = (await verifiedUser(request)).uid; }
      catch { console.warn("visit request received without a verifiable Firebase session; continuing as guest"); }
    }

    const entry = {
      uid,
      items,
      contactName,
      contactPhone,
      preferredVisitAt: `${visitDate} ${visitTime}`,
      notes,
      status: "visit_requested",
      createdAt: new Date().toISOString(),
    };
    let persisted = false;
    let persistenceWarning = "";
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      if (!adminReady || !adminDb) {
        persistenceWarning = "Firebase Admin is configured but not ready; the request was not saved to Firestore. Check FIREBASE_SERVICE_ACCOUNT_JSON and its project ID.";
      } else {
        try {
          await adminDb.collection("reservations").add({ ...entry, createdAt: FieldValue.serverTimestamp() });
          persisted = true;
        } catch (error) {
          console.error("visit request Firestore persistence failed", error);
          persistenceWarning = "The email can still be sent, but Firestore did not save a copy. Check Firebase Admin permissions and the project ID.";
        }
      }
    }

    const { RESEND_API_KEY, EMAIL_FROM } = process.env;
    if (!RESEND_API_KEY || !EMAIL_FROM) {
      const message = configuredEmailError(persisted);
      return Response.json({ error: message, persisted, ...(persistenceWarning ? { warning: persistenceWarning } : {}) }, { status: 503 });
    }

    const itemText = items.map(item => `- ${item.quantity} × ${item.name} | Captured price: ${item.priceLabels.length ? item.priceLabels.join(" / ") : item.priceLabel}`).join("\n");
    const safeItems = items.map(item => `<li><strong>${item.quantity} × ${escapeHtml(item.name)}</strong><br>Captured price: ${escapeHtml(item.priceLabels.length ? item.priceLabels.join(" / ") : item.priceLabel)}</li>`).join("");
    const safeNotes = notes ? escapeHtml(notes).replace(/\n/g, "<br>") : "Not provided";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: EMAIL_FROM,
        to: [RECIPIENT],
        subject: "JQR Trading in-store visit request",
        text: `JQR Trading in-store visit request\n\nCustomer: ${contactName}\nPhone: ${contactPhone}\nPreferred visit: ${visitDate} ${visitTime}\nNotes: ${notes || "Not provided"}\n\nSelected items:\n${itemText}\n\nRequest source: ${uid === "guest" ? "Guest" : `Firebase user ${uid}`}`,
        html: `<div style="font-family:Arial,sans-serif;color:#201E35;max-width:680px;margin:auto"><h2>In-store visit request</h2><p><strong>Customer:</strong> ${escapeHtml(contactName)}<br><strong>Phone:</strong> ${escapeHtml(contactPhone)}<br><strong>Preferred visit:</strong> ${escapeHtml(visitDate)} at ${escapeHtml(visitTime)}<br><strong>Notes:</strong> ${safeNotes}</p><h3>Selected items</h3><ul>${safeItems}</ul><p><strong>Request source:</strong> ${uid === "guest" ? "Guest" : `Firebase user ${escapeHtml(uid)}`}</p></div>`,
      }),
    });
    if (!response.ok) {
      console.error("visit request Resend failure", await response.text());
      const message = persisted
        ? "Your request was saved in Firestore, but the email could not be delivered. The shop can review the saved request; check RESEND_API_KEY and EMAIL_FROM before sending another."
        : "The visit request email could not be delivered. Check RESEND_API_KEY and the verified EMAIL_FROM sender in Vercel, then try again.";
      return Response.json({ error: message, persisted, ...(persistenceWarning ? { warning: persistenceWarning } : {}) }, { status: 502 });
    }

    return Response.json({ ok: true, persisted, message: "Your visit request was sent to JQR Trading.", ...(persistenceWarning ? { warning: persistenceWarning } : {}) });
  } catch (error) {
    console.error("visit request error", error);
    return Response.json({ error: "The visit request could not be processed. Please check your connection and try again." }, { status: 500 });
  }
}
