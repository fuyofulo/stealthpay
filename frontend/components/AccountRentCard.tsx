"use client";

import { Lock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

const LOCKED_RENT_LAMPORTS = 3_022_216;
const SOL = LOCKED_RENT_LAMPORTS / 1_000_000_000;

/**
 * Shows the rent stuck in the wallet's Umbra EncryptedUserAccount PDA and
 * a disabled "Close" button.
 *
 * The Umbra program does not currently expose a close-encrypted-user-account
 * instruction (verified by probing 14 plausible discriminator names against
 * the live program and by inspecting every USER-related instruction in the
 * codama IDL bindings — see scripts/probe-close-account.mjs). The button is
 * here so the UI shows the truth and so we can flip it on the day Umbra
 * ships the instruction.
 */
export function AccountRentCard() {
  const tooltip =
    "Umbra's on-chain program does not currently expose a close-account instruction. " +
    "This button will activate when they ship it. The locked rent stays in your " +
    "EncryptedUserAccount PDA — no one else can touch it.";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <CardTitle>Account rent</CardTitle>
            <CardDescription>
              One-time SOL locked in your Umbra account PDA.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md border bg-muted/50 p-4">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Locked</p>
          <p className="mt-1 font-mono text-lg tabular-nums">
            ≈ {SOL.toFixed(6)} SOL{" "}
            <span className="text-sm font-normal text-muted-foreground">
              ({LOCKED_RENT_LAMPORTS.toLocaleString()} lamports)
            </span>
          </p>
        </div>

        <p className="text-xs leading-5 text-muted-foreground">
          Umbra&apos;s program doesn&apos;t yet expose a close-account instruction. When they ship
          it, this will activate and refund the rent back to your public wallet.
        </p>

        <Button
          type="button"
          variant="outline"
          disabled
          title={tooltip}
          aria-disabled
          className="w-full justify-center"
        >
          Close Umbra account (unavailable)
        </Button>
      </CardContent>
    </Card>
  );
}
