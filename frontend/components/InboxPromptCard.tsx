"use client";

import Link from "next/link";
import { ArrowRight, Inbox, Lock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { USDC_SYMBOL } from "@/lib/solana";

/**
 * Third dashboard card. Same visual weight as SetupCompleteCard and
 * CreatePagePromptCard — small step list + a primary button that navigates
 * to the dedicated /inbox route where claiming + withdrawing actually happens.
 */
export function InboxPromptCard({ disabled = false }: { disabled?: boolean }) {
  return (
    <Card className={`flex h-full flex-col ${disabled ? "opacity-60" : ""}`}>
      <CardHeader>
        <CardTitle>Incoming payments</CardTitle>
        <CardDescription>
          Claim received {USDC_SYMBOL} into your encrypted balance and withdraw on your schedule.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <ul className="space-y-1.5 rounded-md border bg-muted/30 p-3 text-sm">
          <li className="flex items-center gap-3">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted-foreground">
              <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span>Scan claimable UTXOs</span>
            <span className="ml-auto font-mono text-xs text-muted-foreground">free</span>
          </li>
          <li className="flex items-center gap-3">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted-foreground">
              <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span>Claim into encrypted balance</span>
            <span className="ml-auto font-mono text-xs text-muted-foreground">relayer pays</span>
          </li>
          <li className="flex items-center gap-3">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted-foreground">
              <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span>Withdraw to public wallet</span>
            <span className="ml-auto font-mono text-xs text-muted-foreground">~$0.002 SOL</span>
          </li>
        </ul>

        {disabled ? (
          <button
            type="button"
            disabled
            aria-disabled
            title="Complete wallet setup first"
            className="mt-auto inline-flex h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-md bg-muted px-4 text-sm font-medium text-muted-foreground"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            Set up wallet first
          </button>
        ) : (
          <Link
            href="/inbox"
            className="mt-auto inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Open inbox
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </CardContent>
    </Card>
  );
}
