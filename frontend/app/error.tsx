"use client";

import { useEffect } from "react";

export default function RouteError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[stealthpay:route-error]", error);
  }, [error]);

  return (
    <main className="container py-16">
      <div className="mx-auto max-w-xl space-y-4">
        <p className="text-sm font-medium text-muted-foreground">Stealthpay</p>
        <h1 className="text-2xl font-semibold tracking-tight">Something broke on this page.</h1>
        <p className="text-sm text-muted-foreground">
          The page failed to render. The exact error is in the browser console and the dev-server
          output. Most often this is a transient compile error from a fresh restart — try the
          reset below first.
        </p>
        <pre className="max-h-80 overflow-auto rounded-md border bg-muted/40 p-3 text-xs leading-relaxed">
          {error.message}
          {error.digest ? `\n\ndigest: ${error.digest}` : ""}
          {error.stack ? `\n\n${error.stack}` : ""}
        </pre>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex h-10 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Go home
          </a>
        </div>
      </div>
    </main>
  );
}
