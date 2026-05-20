"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { ClaimableInbox } from "@/components/ClaimableInbox";
import { EncryptedBalanceCard } from "@/components/EncryptedBalanceCard";
import { useUmbraClient } from "@/components/UmbraProvider";
import { useWallet } from "@/components/WalletProvider";
import { WithdrawForm } from "@/components/WithdrawForm";
import { Callout } from "@/components/ui/Callout";
import {
  claimReceiverClaimableUtxos,
  queryEncryptedBalance,
  scanClaimableUtxos,
  withdrawEncryptedToPublic
} from "@/lib/umbra";
import { solscanTxUrl } from "@/lib/solana";
import type { IncomingPaymentView, TxResultView } from "@/lib/types";
import { formatUsdcFromBaseUnits, getErrorMessage, parseUsdcToBaseUnits } from "@/lib/utils";

function pickAmount(raw: any) {
  return raw?.amount ?? raw?.value ?? raw?.utxo?.amount ?? raw?.metadata?.amount ?? null;
}

function mapIncomingPayment(raw: any, index: number): IncomingPaymentView {
  const amount = pickAmount(raw);
  const fallbackId = (() => {
    try {
      return `${index}-${JSON.stringify(raw, (_key, value) =>
        typeof value === "bigint" ? value.toString() : value
      ).slice(0, 24)}`;
    } catch {
      return `payment-${index}`;
    }
  })();
  const id =
    raw?.utxo_id ?? raw?.id ?? raw?.commitment ?? raw?.utxo?.commitment ?? fallbackId;
  const timestamp = raw?.timestamp ?? raw?.createdAt ?? raw?.slotTime ?? null;

  return {
    id: String(id),
    amountLabel: amount == null ? "Private amount" : formatUsdcFromBaseUnits(amount),
    mint: raw?.mint,
    timestampLabel: timestamp ? new Date(Number(timestamp)).toLocaleString() : "Pending timestamp",
    raw
  };
}

function formatBalanceResult(raw: unknown) {
  if (typeof raw === "bigint" || typeof raw === "number" || typeof raw === "string") {
    try {
      return formatUsdcFromBaseUnits(raw);
    } catch {
      return String(raw);
    }
  }
  const balance = (raw as any)?.balance ?? (raw as any)?.amount ?? (raw as any)?.value;
  if (balance != null) {
    try {
      return formatUsdcFromBaseUnits(balance);
    } catch {
      return String(balance);
    }
  }
  return raw ? "Balance returned by SDK" : null;
}

export default function InboxPage() {
  const { address } = useWallet();
  const { ensureClient } = useUmbraClient();

  const [payments, setPayments] = useState<IncomingPaymentView[]>([]);
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimResult, setClaimResult] = useState<TxResultView | null>(null);

  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [balanceLabel, setBalanceLabel] = useState<string | null>(null);

  const [withdrawAmount, setWithdrawAmount] = useState("1");
  const [withdrawLoading, setWithdrawLoading] = useState(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [withdrawResult, setWithdrawResult] = useState<TxResultView | null>(null);

  const rawUtxos = useMemo(() => payments.map((payment) => payment.raw), [payments]);

  async function handleRefreshInbox() {
    setScanLoading(true);
    setScanError(null);
    setClaimError(null);
    try {
      const client = await ensureClient();
      const result = await scanClaimableUtxos(client);
      const received = [
        ...(Array.isArray(result?.received) ? result.received : []),
        ...(Array.isArray(result?.publicReceived) ? result.publicReceived : [])
      ];
      setPayments(received.map(mapIncomingPayment));
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      setScanLoading(false);
    }
  }

  async function handleClaimAll() {
    if (!rawUtxos.length) return;
    setClaiming(true);
    setClaimError(null);
    setClaimResult(null);
    try {
      const client = await ensureClient();
      const result = await claimReceiverClaimableUtxos(client, rawUtxos);
      setClaimResult(result);
      await handleRefreshInbox();
    } catch (error) {
      setClaimError(getErrorMessage(error));
    } finally {
      setClaiming(false);
    }
  }

  async function handleRefreshBalance() {
    setBalanceLoading(true);
    setBalanceError(null);
    try {
      const client = await ensureClient();
      const result = await queryEncryptedBalance(client);
      setBalanceLabel(formatBalanceResult(result));
    } catch (error) {
      setBalanceError(getErrorMessage(error));
    } finally {
      setBalanceLoading(false);
    }
  }

  async function handleWithdraw() {
    if (!address) return;
    setWithdrawLoading(true);
    setWithdrawError(null);
    setWithdrawResult(null);
    try {
      const amount = parseUsdcToBaseUnits(withdrawAmount);
      const client = await ensureClient();
      const result = await withdrawEncryptedToPublic(client, address, amount);
      setWithdrawResult(result);
    } catch (error) {
      setWithdrawError(getErrorMessage(error));
    } finally {
      setWithdrawLoading(false);
    }
  }

  return (
    <main className="container py-6 md:py-8">
      <div className="mb-4">
        <Link
          href="/"
          className="inline-flex h-9 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to workspace
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          {claimError ? (
            <Callout kind="error" title="Claim failed">
              {claimError}
            </Callout>
          ) : null}
          {claimResult?.primarySignature ? (
            <Callout kind="success" title="Claim submitted">
              <a href={solscanTxUrl(claimResult.primarySignature)} target="_blank" rel="noreferrer">
                View claim transaction <ExternalLink className="inline h-3 w-3" aria-hidden="true" />
              </a>
            </Callout>
          ) : null}

          <ClaimableInbox
            payments={payments}
            loading={scanLoading}
            error={scanError}
            claiming={claiming}
            onRefresh={handleRefreshInbox}
            onClaimAll={handleClaimAll}
          />
        </div>

        <div className="space-y-4">
          <EncryptedBalanceCard
            loading={balanceLoading}
            error={balanceError}
            value={balanceLabel}
            onRefresh={handleRefreshBalance}
          />
          <WithdrawForm
            amount={withdrawAmount}
            setAmount={setWithdrawAmount}
            loading={withdrawLoading}
            error={withdrawError}
            result={withdrawResult}
            disabled={!address}
            onWithdraw={handleWithdraw}
          />
        </div>
      </div>
    </main>
  );
}
