"use client";

import { Copy, ExternalLink, LogOut, Wallet } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SOLANA_NETWORK, solscanAddressUrl } from "@/lib/solana";
import { copyToClipboard, truncateAddress } from "@/lib/utils";
import { useWallet } from "@/components/WalletProvider";

export function WalletConnectButton({ compact = false }: { compact?: boolean }) {
  const { wallet, address, connecting, walletName, openModal, disconnect } = useWallet();

  if (address && wallet) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex h-10 items-center gap-2 rounded-md border bg-background px-3 text-sm">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
          {walletName ? (
            <span className="text-xs text-muted-foreground">{walletName}</span>
          ) : null}
          <span className="font-mono tabular-nums">{truncateAddress(address)}</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            {SOLANA_NETWORK}
          </span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Copy wallet address"
          onClick={() => void copyToClipboard(address)}
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
        </Button>
        {!compact ? (
          <a
            className="inline-flex h-10 min-w-10 items-center justify-center rounded-md border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            href={solscanAddressUrl(address)}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">View wallet on Solscan</span>
          </a>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
          onClick={() => void disconnect()}
        >
          Disconnect
        </Button>
      </div>
    );
  }

  return (
    <Button
      type="button"
      loading={connecting}
      leftIcon={<Wallet className="h-4 w-4" aria-hidden="true" />}
      onClick={openModal}
    >
      Connect wallet
    </Button>
  );
}
