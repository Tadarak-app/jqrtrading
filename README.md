# JQR Trading

Mobile-first JQR Trading catalogue and in-store visit planner built with Next.js App Router, TypeScript, Tailwind CSS, Framer Motion and Firebase. The application source is maintained in this repository and deployed through Vercel; the JQR Trading Firebase project and its credentials remain owner-configured and are not provisioned by the app.

## Included

- Four-step, image-led “Why visit JQR Trading” intro with Back, Next and Skip.
- Passwordless six-digit email sign-in (custom Firebase token flow), Google sign-in, and guest browsing.
- Firebase user profiles and server-written `signInLogs`, with an email alert addressed to `czarzohaib@gmail.com` when Resend is configured. Restored sessions re-resolve their current role server-side without creating another sign-in log or alert.
- Super Admins fixed to `czarzohaib@gmail.com` and `info@jqrtrading.co.za`; admin role is granted only to active `adminAllowlist` emails. The allowlist starts empty.
- Catalogue, local cart, in-store visit requests emailed to `czarzohaib@gmail.com` through a server-side route (with an optional Firestore copy), one branch, account customisation, owner profile/photo placeholder, PWA manifest and service worker.
- All 73 catalogue-card records from the supplied PDF use stable `jqr-001` … `jqr-073` IDs. The UI groups repeated products so they are not duplicated in the storefront. Conflicting prices are shown as needing confirmation; missing descriptions display “Details to be confirmed by store admin.” The PDF repeats some cards and contains formatting/alt-text inconsistencies; source notes remain in the data.
- Brand logo upload slot for Super Admin. A standalone approved logo was not supplied, so the site uses a text-only placeholder until an owner uploads the final asset.

## Run locally

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

The app can be browsed as a guest without Firebase configuration. Email/Google sign-in and role resolution require Firebase plus Firebase Admin configuration. Visit-request email requires Resend; a Firestore copy is saved when Firebase Admin is configured.

## Firebase setup (owner-controlled)

1. Create/use a dedicated Firebase project for JQR Trading; do not reuse an unrelated project.
2. Register a Firebase Web app and copy its public web configuration into the `NEXT_PUBLIC_FIREBASE_*` variables in `.env.local` and the corresponding Vercel environment variables.
3. Enable Google Authentication. Passwordless six-digit email codes are implemented by the server API; they use a Firebase Admin service account and a mail provider, not Firebase’s password form.
4. Create a Firebase service-account credential and store its complete JSON as `FIREBASE_SERVICE_ACCOUNT_JSON` in a secret store / Vercel encrypted environment variable. Never commit this value.
5. Configure Resend with an API key and a verified sender (`RESEND_API_KEY`, `EMAIL_FROM`). Generate a random 32+ byte `OTP_HMAC_SECRET`. The sign-in alert recipient is fixed in code to `czarzohaib@gmail.com`.
6. Deploy `firestore.rules` and `storage.rules` to that Firebase project using the Firebase CLI. The app cannot safely operate admin privileges with open Firestore rules.
7. Add the production domain to Firebase Authentication’s authorized domains and Google’s OAuth redirect/authorized-origin settings.

Required server variables for email-code sign-in: `FIREBASE_SERVICE_ACCOUNT_JSON`, `RESEND_API_KEY`, `EMAIL_FROM`, `OTP_HMAC_SECRET`. Google sign-in and role resolution require `FIREBASE_SERVICE_ACCOUNT_JSON`. Visit-request email requires `RESEND_API_KEY` and `EMAIL_FROM`; Firestore persistence is optional and requires `FIREBASE_SERVICE_ACCOUNT_JSON`. Required client variables are listed in `.env.example`.

### Seed catalogue

A Super Admin or Admin can use **Admin → Seed/update source catalogue**, which writes 73 stable source-card IDs in idempotent batches. Alternatively, with `FIREBASE_SERVICE_ACCOUNT_JSON` available in the local shell, run `pnpm seed:catalog`. The initial stock status is “To be confirmed”; no stock level is invented.

## Security notes

- Never commit `.env.local`, service-account JSON, private keys or API tokens.
- The server hashes emailed codes, expires them after 10 minutes, allows at most five attempts and rate-limits requests. Set a strong `OTP_HMAC_SECRET`.
- Google/email sign-in profile writes and sign-in audit records happen through the server Admin SDK route. Restored sessions use a separate role reconciliation route that does not duplicate audit records or alert email. The owner may view profiles and sign-in logs as Super Admin.
- Firestore and Storage rules are included; deploy them before using admin operations.
- The account screen discloses profile/log storage and the alert recipient before sign-in.
- Visit requests are in-store only. The server emails submitted customer details, notes and captured item quantities/prices to `czarzohaib@gmail.com`; Firestore persistence is best-effort when Firebase Admin is configured. If email configuration or delivery fails, the form shows an actionable error. No delivery form, online payment, or order-tracking page is implemented.

## Product facts still needing store confirmation

The site preserves conflicting captured values rather than choosing one: Noyz Flat HDMI to HDMI Cable (R2 599 on Home; R133 on PC & Safety) and Sony SRS XB10 EXTRA BASS (R2 999 on Home; R899 under Audio & Headphones). Amazon Echo’s PDF price appears as `RR2 199` and is rendered as `R2 199` with a visible source note. Several source cards repeat the same product across pages; those are grouped on the storefront. The PDF does not provide detailed descriptions, so the app uses the stated placeholder. The owner biography and an approved standalone logo file are not supplied.

## Stack

- Next.js App Router + TypeScript
- Tailwind CSS 4, custom locked JQR palette and responsive CSS
- Framer Motion
- Firebase Auth, Firestore, Cloud Storage, Firebase Admin SDK
- Resend REST API for verification codes, sign-in alerts and in-store visit requests
