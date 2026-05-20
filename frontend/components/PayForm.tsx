"use client";

import { useMemo, useState } from "react";
import { Copy, ExternalLink, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { ObserverViewPanel } from "@/components/ObserverViewPanel";
import { PayerRegistrationCard } from "@/components/PayerRegistrationCard";
import { useUmbraClient } from "@/components/UmbraProvider";
import { WalletConnectButton } from "@/components/WalletConnectButton";
import { useWallet } from "@/components/WalletProvider";
import { SOLANA_NETWORK, SOLANA_RPC_URL, USDC_MINT, USDC_SYMBOL, solscanTxUrl } from "@/lib/solana";
import { createReceiverClaimablePayment } from "@/lib/umbra";
import type { CreatorPage, TxResultView } from "@/lib/types";
import {
  copyToClipboard,
  formatUsdcAmount,
  formatUsdcFromBaseUnits,
  getErrorMessage,
  normalizeAmountInput,
  parseUsdcToBaseUnits,
  toDebugValue,
  truncateAddress
} from "@/lib/utils";

type PaymentLog = {
  at: string;
  event: string;
  data?: unknown;
};

type PaymentSessionView = {
  id: string;
  reference_pubkey: string;
  amount: string;
  expires_at: string;
  status: string;
};

type PaymentRequestView = {
  protocol?: {
    destination_address?: string;
    mint?: string;
    amount?: string;
    optional_data_hex?: string;
    reference_pubkey?: string;
  };
};

export function PayForm({
  page,
  linkIdHex,
  fixedAmountBaseUnits
}: {
  page: CreatorPage;
  linkIdHex?: string;
  fixedAmountBaseUnits?: string | null;
}) {
  const { wallet, account, address } = useWallet();
  const { ensureClient } = useUmbraClient();
  const fixedAmountInput = fixedAmountBaseUnits
    ? formatUsdcFromBaseUnits(fixedAmountBaseUnits).replace(` ${USDC_SYMBOL}`, "")
    : null;
  const defaultAmount = fixedAmountInput ?? String(page.suggested_amounts[0] ?? 5);
  const [amount, setAmount] = useState(defaultAmount);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TxResultView | null>(null);
  const [activeSession, setActiveSession] = useState<PaymentSessionView | null>(null);
  const [paymentLogs, setPaymentLogs] = useState<PaymentLog[]>([]);
  const [payerSetupReady, setPayerSetupReady] = useState(false);

  const amountLabel = useMemo(() => {
    const parsed = Number(amount);
    return Number.isFinite(parsed) && parsed > 0
      ? `${formatUsdcAmount(parsed)} ${USDC_SYMBOL}`
      : `0 ${USDC_SYMBOL}`;
  }, [amount]);
  const paymentDebugText = useMemo(() => JSON.stringify(paymentLogs, null, 2), [paymentLogs]);

  function appendPaymentLog(event: string, data?: unknown) {
    const entry = {
      at: new Date().toISOString(),
      event,
      data: data === undefined ? undefined : toDebugValue(data)
    };

    console.info(`[stealthpay:pay] ${event}`, data ?? "");
    setPaymentLogs((current) => [...current, entry]);
  }

  async function handlePay() {
    if (!wallet || !account || !address) {
      setError("Connect a payer wallet before sending.");
      return;
    }
    if (!payerSetupReady) {
      setError("Set up the payer wallet with Umbra before sending a private payment.");
      return;
    }

    setPaying(true);
    setError(null);
    setResult(null);
    setActiveSession(null);
    setPaymentLogs([]);

    try {
      const baseUnits = parseUsdcToBaseUnits(amount);
      appendPaymentLog("payment:start", {
        payerAddress: address,
        creatorAddress: page.owner_pubkey,
        sameWallet: address === page.owner_pubkey,
        amount,
        baseUnits: `${baseUnits.toString()}n`,
        mint: USDC_MINT,
        network: SOLANA_NETWORK,
        linkIdHex: linkIdHex ?? null
      });
      const { paymentSession, paymentRequest } = await createPaymentSession(page.slug, baseUnits);
      setActiveSession(paymentSession);
      appendPaymentLog("payment-session:created", {
        id: paymentSession.id,
        referencePubkey: paymentSession.reference_pubkey,
        amount: paymentSession.amount,
        expiresAt: paymentSession.expires_at,
        status: paymentSession.status,
        paymentRequest
      });
      const protocol = paymentRequest.protocol ?? {};
      const optionalData = protocol.optional_data_hex
        ? bytesFromHex(protocol.optional_data_hex)
        : undefined;
      const destinationAddress = protocol.destination_address ?? page.owner_pubkey;
      const requestAmount = protocol.amount ? BigInt(protocol.amount) : baseUnits;
      const requestMint = protocol.mint ?? USDC_MINT;
      appendPaymentLog("payment-session:umbra-request", {
        id: paymentSession.id,
        referencePubkey: protocol.reference_pubkey ?? paymentSession.reference_pubkey,
        destinationAddress,
        amount: `${requestAmount.toString()}n`,
        mint: requestMint,
        optionalDataHex: protocol.optional_data_hex ?? null
      });
      if (requestMint !== USDC_MINT) {
        throw new Error(`Unsupported payment mint ${requestMint}. Expected ${USDC_MINT}.`);
      }
      const tokenAccounts = await getPayerUsdcTokenAccounts(address);
      appendPaymentLog("payer:usdc-token-accounts", tokenAccounts);
      // Provider handles caching + master-seed signature on first use.
      const client = await ensureClient();
      appendPaymentLog("umbra:client-ready");
      const txResult = await createReceiverClaimablePayment(
        client,
        destinationAddress,
        requestAmount,
        appendPaymentLog,
        optionalData,
        protocol.reference_pubkey ?? paymentSession.reference_pubkey
      );
      setResult(txResult);
      appendPaymentLog("payment-session:attempt:submit", {
        id: paymentSession.id,
        payerWallet: address,
        signatures: txResult.signatures,
        amount: requestAmount.toString()
      });
      const attemptSession = await submitPaymentAttempt(paymentSession.id, {
        payer_wallet: address,
        signatures: txResult.signatures,
        amount: requestAmount.toString()
      });
      setActiveSession(attemptSession);
      appendPaymentLog("payment-session:attempt:accepted", attemptSession);
    } catch (payError) {
      appendPaymentLog("payment:error", payError);
      setError(getErrorMessage(payError));
    } finally {
      setPaying(false);
    }
  }

  if (result) {
    return (
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader>
            <CardTitle>Payment submitted</CardTitle>
            <CardDescription>
              Stealthpay is waiting for indexer confirmation on the Umbra deposit.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <Callout kind="success" title={`Sent ${amountLabel}`}>
              Payment was submitted through Umbra for {page.display_name}. Confirmation will update after the indexer matches the session reference.
            </Callout>
            {activeSession ? (
              <div className="rounded-lg border bg-muted/50 p-4">
                <p className="text-sm font-medium">Session</p>
                <dl className="mt-3 grid gap-2 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted-foreground">Session ID</dt>
                    <dd className="font-mono">{truncateAddress(activeSession.id)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted-foreground">Reference</dt>
                    <dd className="font-mono">{truncateAddress(activeSession.reference_pubkey)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted-foreground">Status</dt>
                    <dd>{activeSession.status}</dd>
                  </div>
                </dl>
              </div>
            ) : null}
            {error ? (
              <Callout kind="error" title="Payment report failed">
                The Umbra transaction was submitted, but Stealthpay could not record the attempt callback: {error}
              </Callout>
            ) : null}
            {result.primarySignature ? (
              <a
                href={solscanTxUrl(result.primarySignature)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                View transaction
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            ) : (
              <Callout title="Transaction submitted">
                Umbra returned a result, but no signature was found in the SDK response.
              </Callout>
            )}
            <Button type="button" variant="secondary" onClick={() => setResult(null)}>
              Send another
            </Button>
          </CardContent>
        </Card>
        <ObserverViewPanel
          creatorAddress={page.owner_pubkey}
          txSignature={result.primarySignature}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="grid gap-6">
        <PayerRegistrationCard onReadyChange={setPayerSetupReady} />
        <Card>
          <CardHeader>
            <CardTitle>Send a private payment</CardTitle>
            <CardDescription>
              Umbra may ask for a consent signature and protocol transactions. Stealthpay will track the payment with a fresh session reference.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <WalletConnectButton />
            {!payerSetupReady ? (
              <Callout title="Finish payer setup first">
                This wallet needs to complete the same Umbra registration flow before it can send a private payment.
              </Callout>
            ) : null}
            <div className="space-y-3">
              <Label htmlFor="amount">Amount</Label>
              {!fixedAmountBaseUnits ? (
                <div className="grid grid-cols-3 gap-2">
                  {page.suggested_amounts.map((suggested) => (
                    <Button
                      key={suggested}
                      type="button"
                      variant={amount === String(suggested) ? "primary" : "outline"}
                      onClick={() => setAmount(String(suggested))}
                    >
                      {formatUsdcAmount(suggested)}
                    </Button>
                  ))}
                </div>
              ) : null}
              <div className="relative">
                <Input
                  id="amount"
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(normalizeAmountInput(event.target.value))}
                  disabled={Boolean(fixedAmountBaseUnits)}
                  aria-describedby="amount-hint"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                  {USDC_SYMBOL}
                </span>
              </div>
              <p id="amount-hint" className="text-xs text-muted-foreground">
                {USDC_SYMBOL} mint: <span className="font-mono">{truncateAddress(USDC_MINT)}</span>
              </p>
            </div>
            <div className="rounded-lg border bg-muted/50 p-4">
              <p className="text-sm font-medium">Review before signing</p>
              <dl className="mt-3 grid gap-2 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted-foreground">Amount</dt>
                  <dd className="font-mono tabular-nums">{amountLabel}</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted-foreground">Creator</dt>
                  <dd className="font-mono">{truncateAddress(page.owner_pubkey)}</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted-foreground">Network</dt>
                  <dd>{SOLANA_NETWORK}</dd>
                </div>
                {activeSession ? (
                  <>
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-muted-foreground">Session ID</dt>
                      <dd className="font-mono">{truncateAddress(activeSession.id)}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-muted-foreground">Reference</dt>
                      <dd className="font-mono">{truncateAddress(activeSession.reference_pubkey)}</dd>
                    </div>
                  </>
                ) : null}
              </dl>
            </div>
            {error ? (
              <Callout kind="error" title="Payment failed">
                {error}
              </Callout>
            ) : null}
            {paymentLogs.length ? (
              <details
                className="rounded-lg border bg-muted/40 p-4 text-sm"
                open={Boolean(error) || paying}
              >
                <summary className="cursor-pointer font-medium">Payment logs</summary>
                <div className="mt-3 flex justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => void copyToClipboard(paymentDebugText)}
                  >
                    Copy logs
                  </Button>
                </div>
                <pre className="mt-3 max-h-80 overflow-auto rounded-md bg-background p-3 text-xs leading-relaxed text-muted-foreground">
                  {paymentDebugText}
                </pre>
              </details>
            ) : null}
            <Button
              type="button"
              loading={paying}
              disabled={!address || !payerSetupReady}
              leftIcon={<Send className="h-4 w-4" aria-hidden="true" />}
              onClick={handlePay}
            >
              Pay {amountLabel}
            </Button>
          </CardContent>
        </Card>
      </div>
      <ObserverViewPanel creatorAddress={page.owner_pubkey} />
    </div>
  );
}

async function createPaymentSession(slug: string, amount: bigint) {
  const response = await fetch("/api/v1/payment-sessions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slug, amount: amount.toString() })
  });
  const body = await readJson(response);

  if (!response.ok) {
    throw new Error(apiErrorMessage(body, "Could not create payment session."));
  }

  const paymentSession = (body as { paymentSession?: PaymentSessionView }).paymentSession;
  const paymentRequest = (body as { paymentRequest?: PaymentRequestView }).paymentRequest;
  if (!paymentSession || !paymentRequest) {
    throw new Error("Payment session response was missing paymentSession or paymentRequest.");
  }

  return { paymentSession, paymentRequest };
}

async function submitPaymentAttempt(
  sessionId: string,
  body: { payer_wallet: string; signatures: string[]; amount: string }
) {
  const response = await fetch(
    `/api/v1/payment-sessions/${encodeURIComponent(sessionId)}/attempts`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    }
  );
  const responseBody = await readJson(response);

  if (!response.ok) {
    throw new Error(apiErrorMessage(responseBody, "Could not submit payment attempt."));
  }

  const paymentSession = (responseBody as { paymentSession?: PaymentSessionView }).paymentSession;
  if (!paymentSession) {
    throw new Error("Payment attempt response was missing paymentSession.");
  }

  return paymentSession;
}

async function readJson(response: Response) {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function apiErrorMessage(body: unknown, fallback: string) {
  if (body && typeof body === "object" && "error" in body) {
    const error = (body as { error?: unknown }).error;
    if (typeof error === "string" && error.length > 0) return error;
  }
  return fallback;
}

function bytesFromHex(hex: string) {
  const normalized = hex.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalized)) {
    throw new Error("Payment request optional_data_hex must be 64 hex characters.");
  }

  const out = new Uint8Array(32);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function getPayerUsdcTokenAccounts(ownerAddress: string) {
  const { Connection, PublicKey } = await import("@solana/web3.js");
  const connection = new Connection(SOLANA_RPC_URL, "confirmed");
  const response = await connection.getParsedTokenAccountsByOwner(new PublicKey(ownerAddress), {
    mint: new PublicKey(USDC_MINT)
  });

  return response.value.map(({ pubkey, account }) => ({
    pubkey: pubkey.toBase58(),
    lamports: account.lamports,
    info: account.data.parsed.info
  }));
}
