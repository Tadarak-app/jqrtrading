"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="error-page"><div className="brand-placeholder">JQR</div><h1>Something didn’t load.</h1><p>Please try again. Your cart may still be saved on this device.</p><button className="button primary" onClick={reset}>Try again</button></main>;
}
