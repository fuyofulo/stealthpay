"use client";

import Link from "next/link";
import { ArrowRight, Lock, Plus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { USDC_SYMBOL } from "@/lib/solana";

/**
 * Visual twin of CreatorRegistrationCard / SetupCompleteCard. Same card
 * dimensions so the three side-by-side boxes feel balanced. The actual form
 * lives in the merchant console.
 *
 * When `disabled`, the button becomes a static element instead of a link, the
 * card dims slightly, and the label flips to indicate the gate.
 */
export function CreatePagePromptCard({ disabled = false }: { disabled?: boolean }) {
  return (
    <Card className={`flex h-full flex-col ${disabled ? "opacity-60" : ""}`}>
      <CardHeader>
        <CardTitle>Create a payment link</CardTitle>
        <CardDescription>
          A single shareable URL. Payers send {USDC_SYMBOL} into Umbra; Stealthpay tracks status.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <ul className="space-y-1.5 rounded-md border bg-muted/30 p-3 text-sm">
          <li className="flex items-center gap-3">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted-foreground">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span>Set amount and labels</span>
            <span className="ml-auto font-mono text-xs text-muted-foreground">no chain cost</span>
          </li>
          <li className="flex items-center gap-3">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted-foreground">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span>Create API record</span>
            <span className="ml-auto font-mono text-xs text-muted-foreground">instant</span>
          </li>
          <li className="flex items-center gap-3">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted-foreground">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span>Get share link</span>
            <span className="ml-auto font-mono text-xs text-muted-foreground">instant</span>
          </li>
        </ul>

        {disabled ? (
          <button
            type="button"
            disabled
            aria-disabled
            title="Create a merchant account first"
            className="mt-auto inline-flex h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-md bg-muted px-4 text-sm font-medium text-muted-foreground"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            Set up merchant account first
          </button>
        ) : (
          <Link
            href="#create-payment-link"
            className="mt-auto inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Create a payment link
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </CardContent>
    </Card>
  );
}
