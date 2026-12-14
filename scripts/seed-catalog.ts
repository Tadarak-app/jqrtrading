import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { catalogue } from "../src/data/catalogue";

const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (!raw) throw new Error("Set FIREBASE_SERVICE_ACCOUNT_JSON to the Firebase service-account JSON before running this script.");
const serviceAccount = JSON.parse(raw);
const app = getApps()[0] || initializeApp({ credential: cert(serviceAccount), projectId: serviceAccount.project_id });
const db = getFirestore(app);

async function main() {
  for (let start = 0; start < catalogue.length; start += 450) {
    const batch = db.batch();
    catalogue.slice(start, start + 450).forEach((product, offset) => {
      batch.set(db.collection("products").doc(product.id), {
        ...product,
        seedOrder: start + offset,
        stock: "To be confirmed",
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    });
    await batch.commit();
  }
  await db.collection("siteSettings").doc("catalogue").set({ seeded: true, count: catalogue.length, seededAt: FieldValue.serverTimestamp() }, { merge: true });
  console.log(`Seeded ${catalogue.length} catalogue source listings. Stable IDs make reruns idempotent.`);
  process.exit(0);
}
main().catch(error => { console.error(error); process.exit(1); });
