"use client";

import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { WalletConnectButton } from "@/components/WalletConnectButton";

export function AppHeader() {
  return (
    <header className="border-b bg-background/95">
      <div className="container flex min-h-16 items-center justify-between gap-4 py-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-md text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>Stealthpay</span>
        </Link>
        <div className="hidden md:block">
          <WalletConnectButton compact />
        </div>
      </div>
    </header>
  );
}
