"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CreatePageForm } from "@/components/CreatePageForm";

export default function CreatePage() {
  return (
    <main className="container max-w-2xl py-6 md:py-8">
      <div className="mb-4">
        <Link
          href="/"
          className="inline-flex h-9 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to workspace
        </Link>
      </div>
      <CreatePageForm />
    </main>
  );
}
