"use client";

import { useEffect } from "react";

// Catches errors thrown in the root layout itself. Must include <html>/<body>.
export default function GlobalError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[stealthpay:global-error]", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          fontFamily: "ui-sans-serif, system-ui, -apple-system, sans-serif",
          padding: "3rem 1.5rem",
          maxWidth: 640,
          margin: "0 auto",
          color: "#111",
          background: "#fff"
        }}
      >
        <p style={{ fontSize: 14, color: "#666", margin: 0 }}>Stealthpay</p>
        <h1 style={{ fontSize: 24, marginTop: 8, marginBottom: 12 }}>Application failed to load.</h1>
        <p style={{ fontSize: 14, color: "#555", marginBottom: 16 }}>
          A fatal error occurred above any route boundary. Inspect the dev-server output and
          browser console.
        </p>
        <pre
          style={{
            background: "#f4f4f4",
            border: "1px solid #ddd",
            padding: 12,
            borderRadius: 6,
            maxHeight: 320,
            overflow: "auto",
            fontSize: 12,
            lineHeight: 1.6
          }}
        >
          {error.message}
          {error.digest ? `\n\ndigest: ${error.digest}` : ""}
          {error.stack ? `\n\n${error.stack}` : ""}
        </pre>
        <div style={{ marginTop: 16, display: "flex", gap: 12 }}>
          <button
            type="button"
            onClick={reset}
            style={{
              padding: "8px 16px",
              borderRadius: 6,
              border: "1px solid #111",
              background: "#111",
              color: "#fff",
              cursor: "pointer"
            }}
          >
            Try again
          </button>
          <a
            href="/"
            style={{
              padding: "8px 16px",
              borderRadius: 6,
              border: "1px solid #ccc",
              color: "#111",
              textDecoration: "none"
            }}
          >
            Go home
          </a>
        </div>
      </body>
    </html>
  );
}
