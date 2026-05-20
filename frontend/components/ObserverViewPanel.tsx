"use client";

import { ExternalLink } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { SOLANA_NETWORK, UMBRA_PROGRAM_ID, solscanAddressUrl, solscanTxUrl } from "@/lib/solana";
import { truncateAddress } from "@/lib/utils";

export function ObserverViewPanel({
  creatorAddress,
  txSignature
}: {
  creatorAddress?: string;
  txSignature?: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Observer view</CardTitle>
        <CardDescription>
          This is the privacy property the demo should make obvious.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md border bg-background p-4">
          <p className="text-sm font-medium">Public chain data</p>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            <li>Deposits land in the Umbra program, not directly in the merchant wallet.</li>
            <li>Claims are separate transactions, breaking the payer-to-recipient link.</li>
            <li>Encrypted balances hide the merchant&apos;s recipient-side payment stream.</li>
          </ul>
        </div>
        <div className="space-y-2 text-sm">
          <a
            href={solscanAddressUrl(UMBRA_PROGRAM_ID)}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-10 items-center justify-between gap-3 rounded-md border px-3 py-2 font-mono text-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Umbra program
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              {truncateAddress(UMBRA_PROGRAM_ID)}
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </span>
          </a>
          {creatorAddress ? (
            <a
              href={solscanAddressUrl(creatorAddress)}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-10 items-center justify-between gap-3 rounded-md border px-3 py-2 font-mono text-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Merchant wallet
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                {truncateAddress(creatorAddress)}
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </span>
            </a>
          ) : null}
          {txSignature ? (
            <a
              href={solscanTxUrl(txSignature)}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-10 items-center justify-between gap-3 rounded-md border px-3 py-2 font-mono text-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Last payment tx
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                {truncateAddress(txSignature)}
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </span>
            </a>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">Network: {SOLANA_NETWORK}</p>
      </CardContent>
    </Card>
  );
}
