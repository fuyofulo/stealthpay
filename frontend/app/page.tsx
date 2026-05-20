"use client";

import { useState } from "react";
import { ArrowRight, EyeOff, Loader2, QrCode, ShieldCheck, WalletCards } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { MerchantConsole, type WorkspaceRegistrationState } from "@/components/MerchantConsole";
import { useWallet } from "@/components/WalletProvider";
import { SOLANA_NETWORK, USDC_SYMBOL } from "@/lib/solana";

export default function HomePage() {
  const { address, connected, openModal, connecting } = useWallet();

  const [registration, setRegistration] = useState<WorkspaceRegistrationState>("unknown");

  // Not connected → hero
  if (!connected || !address) {
    return <Hero onConnect={openModal} connecting={connecting} />;
  }

  return (
    <main className="container py-6 md:py-8">
      <MerchantConsole
        registration={registration}
        onRegistrationComplete={() => setRegistration("ready")}
      />
    </main>
  );
}

function Hero({ onConnect, connecting }: { onConnect: () => void; connecting: boolean }) {
  return (
    <main>
      <section className="border-b border-border/60">
        <div className="container grid gap-10 py-16 md:grid-cols-[1.1fr_0.9fr] md:items-center md:py-24">
          <div className="max-w-2xl space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border bg-muted px-3 py-1 text-xs uppercase tracking-wide text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
              {SOLANA_NETWORK} · {USDC_SYMBOL}
            </div>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              Collect Solana payments without publishing your income.
            </h1>
            <p className="max-w-prose text-base leading-7 text-muted-foreground">
              Stealthpay turns Umbra Privacy into payment infrastructure for Solana merchants.
              Payers sign one transaction; your recipient identity and balance stay shielded
              behind Umbra&apos;s UTXO mixer and encrypted balances.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                onClick={onConnect}
                loading={connecting}
                leftIcon={<WalletCards className="h-4 w-4" aria-hidden="true" />}
                className="h-12 px-6 text-base"
              >
                Connect wallet
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
          <PreviewCard />
        </div>
      </section>
      <section className="container py-12">
        <div className="grid gap-4 md:grid-cols-3">
          {STEPS.map((step) => (
            <Card key={step.title}>
              <CardHeader>
                <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-md bg-muted text-foreground">
                  {step.icon}
                </div>
                <CardTitle>{step.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-6 text-muted-foreground">{step.description}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </main>
  );
}

function PreviewCard() {
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="space-y-5">
        <div className="flex items-center justify-between border-b pb-4">
          <div>
            <p className="text-sm font-medium">Alice — Solana dev</p>
            <p className="text-xs text-muted-foreground">Payment inbox</p>
          </div>
          <EyeOff className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        </div>
        <div className="grid gap-3">
          {[`25 ${USDC_SYMBOL}`, `50 ${USDC_SYMBOL}`, `25 ${USDC_SYMBOL}`].map((amount, index) => (
            <div
              key={`${amount}-${index}`}
              className="flex items-center justify-between rounded-md border bg-background p-3"
            >
              <div>
                <p className="font-mono text-sm tabular-nums">{amount}</p>
                <p className="text-xs text-muted-foreground">Receiver-claimable UTXO</p>
              </div>
              <span className="rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">
                private
              </span>
            </div>
          ))}
        </div>
        <div className="rounded-md bg-muted p-4 text-sm text-muted-foreground">
          Observers see deposits into Umbra, not a payment stream to Alice.
        </div>
      </div>
    </div>
  );
}

const STEPS = [
  {
    title: "Create a merchant",
    description: `Connect a wallet, register with Umbra once, then create API-backed payment links.`,
    icon: <WalletCards className="h-5 w-5" aria-hidden="true" />
  },
  {
    title: "Share the link",
    description: `Clients pay ${USDC_SYMBOL} into Umbra. Their wallet is the only public part of the transfer.`,
    icon: <QrCode className="h-5 w-5" aria-hidden="true" />
  },
  {
    title: "Claim privately",
    description:
      "Your console scans claimable UTXOs and sweeps them into encrypted balance, ready to withdraw on your schedule.",
    icon: <ShieldCheck className="h-5 w-5" aria-hidden="true" />
  }
];
