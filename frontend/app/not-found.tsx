import Link from "next/link";

export default function NotFound() {
  return (
    <main className="container flex min-h-[60vh] items-center py-12">
      <div className="max-w-lg space-y-4">
        <p className="text-sm font-medium text-muted-foreground">404</p>
        <h1 className="text-3xl font-semibold tracking-normal">Payment link not found</h1>
        <p className="leading-7 text-muted-foreground">
          This link may have expired, been cancelled, or not exist on this server.
        </p>
        <Link
          href="/"
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          Back to console
        </Link>
      </div>
    </main>
  );
}
