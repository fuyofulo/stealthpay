"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Ban,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  Plus,
  RefreshCw
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { CreatePagePromptCard } from "@/components/CreatePagePromptCard";
import { CreatorRegistrationCard } from "@/components/CreatorRegistrationCard";
import { InboxPromptCard } from "@/components/InboxPromptCard";
import { SetupCompleteCard } from "@/components/SetupCompleteCard";
import { useWallet } from "@/components/WalletProvider";
import { signSiwsProof } from "@/lib/siws";
import { USDC_SYMBOL } from "@/lib/solana";
import {
  copyToClipboard,
  formatUsdcFromBaseUnits,
  getErrorMessage,
  parseUsdcToBaseUnits,
  truncateAddress
} from "@/lib/utils";

export type WorkspaceRegistrationState = "ready" | "missing" | "checking" | "error" | "unknown";

type MerchantView = {
  id: string;
  wallet_pubkey: string;
  label: string | null;
  webhook_url: string | null;
  created_at: string;
};

type PaymentLinkView = {
  id: string;
  link_id_hex: string;
  slug: string;
  url?: string;
  amount: string | null;
  label: string | null;
  customer_label: string | null;
  status: string;
  max_successful_payments: number | null;
  successful_payment_count: number;
  paid_amount: string | null;
  paid_sender: string | null;
  paid_tx_sig: string | null;
  paid_at: string | null;
  expires_at: string | null;
  created_at: string;
};

type PaymentRequestView = Record<string, unknown>;

type SignupResult = {
  merchant: MerchantView;
};

const API_BASE_URL = (process.env.NEXT_PUBLIC_STEALTHPAY_API_URL ?? "").replace(/\/+$/, "");

function apiUrl(path: string) {
  return `${API_BASE_URL}${path}`;
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const body = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(body.error ?? `Request failed with ${response.status}.`);
  }
  return body;
}

export function MerchantConsole({
  registration,
  onRegistrationComplete
}: {
  registration: WorkspaceRegistrationState;
  onRegistrationComplete: () => void;
}) {
  const { wallet, account, address } = useWallet();
  const [merchant, setMerchant] = useState<MerchantView | null>(null);
  const [merchantLoading, setMerchantLoading] = useState(false);
  const [merchantError, setMerchantError] = useState<string | null>(null);
  const [linksRefreshKey, setLinksRefreshKey] = useState(0);

  const isUmbraReady = registration === "ready";
  const isMerchantReady = Boolean(merchant);
  const workspaceReady = isUmbraReady && isMerchantReady;

  useEffect(() => {
    if (!address) {
      setMerchant(null);
      return;
    }
  }, [address]);

  const refreshMerchant = useCallback(async () => {
    setMerchantLoading(true);
    setMerchantError(null);
    try {
      const body = await parseJsonResponse<{ merchant: MerchantView }>(
        await fetch(apiUrl("/api/v1/merchants/me"), {
          credentials: "include"
        })
      );
      setMerchant(body.merchant);
    } catch (error) {
      setMerchant(null);
      const message = getErrorMessage(error);
      if (
        message.includes("Missing or invalid Authorization header") ||
        message.includes("browser session") ||
        message.includes("Unauthorized") ||
        message.includes("401")
      ) {
        setMerchantError(null);
      } else {
        setMerchantError(message);
      }
    } finally {
      setMerchantLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMerchant();
  }, [refreshMerchant]);

  async function handleSignup(label: string) {
    if (!address || !wallet || !account) {
      throw new Error("Connect a wallet before creating the merchant account.");
    }

    const siws = await signSiwsProof({
      wallet,
      account,
      domain: window.location.host,
      action: "signup-merchant",
      payload: { wallet_pubkey: address }
    });

    const body = await parseJsonResponse<SignupResult>(
      await fetch(apiUrl("/api/v1/merchants"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ wallet_pubkey: address, label, siws })
      })
    );

    setMerchant(body.merchant);
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        {isUmbraReady ? (
          <SetupCompleteCard />
        ) : (
          <CreatorRegistrationCard onRegistered={onRegistrationComplete} />
        )}
        <CreatePagePromptCard disabled={!workspaceReady} />
        <InboxPromptCard disabled={!workspaceReady} />
      </div>

      {!isUmbraReady ? (
        <Callout title="Finish wallet setup first">
          Merchant APIs are enabled after the connected wallet is ready for Umbra payments.
        </Callout>
      ) : !merchant ? (
        <Callout title="Finish merchant setup first">
          Create the merchant account before you can create payment links.
        </Callout>
      ) : null}

      {isUmbraReady && !merchant ? (
        <MerchantSignupCard
          loading={merchantLoading}
          error={merchantError}
          onSignup={handleSignup}
        />
      ) : null}

      {merchant ? (
        <>
          <CreatePaymentLinkCard
            onCreated={() => setLinksRefreshKey((current) => current + 1)}
          />
          <PaymentLinksTable
            key={linksRefreshKey}
            onChanged={() => setLinksRefreshKey((current) => current + 1)}
          />
        </>
      ) : null}

    </div>
  );
}

function MerchantSignupCard({
  loading,
  error,
  onSignup
}: {
  loading: boolean;
  error: string | null;
  onSignup: (label: string) => Promise<void>;
}) {
  const [label, setLabel] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await onSignup(label.trim());
    } catch (signupError) {
      setLocalError(getErrorMessage(signupError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card id="create-payment-link">
      <CardHeader>
        <CardTitle>Merchant account</CardTitle>
        <CardDescription>
          Create the trusted backend account that owns payment links, events, and webhooks.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="merchant-label">Merchant label</Label>
            <Input
              id="merchant-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="Acme Treasury"
              autoComplete="organization"
            />
          </div>
          {localError || error ? (
            <Callout kind="error" title="Could not create merchant">
              {localError ?? error}
            </Callout>
          ) : null}
          <Button
            type="submit"
            loading={submitting || loading}
            leftIcon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
          >
            Create merchant account
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function CreatePaymentLinkCard({
  onCreated
}: {
  onCreated: () => void;
}) {
  const [amount, setAmount] = useState("0.05");
  const [label, setLabel] = useState("");
  const [customerLabel, setCustomerLabel] = useState("");
  const [oneTime, setOneTime] = useState(true);
  const [expiresInMinutes, setExpiresInMinutes] = useState("30");
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [createdRequest, setCreatedRequest] = useState<PaymentRequestView | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const createdRequestText = useMemo(
    () => (createdRequest ? JSON.stringify(createdRequest, null, 2) : ""),
    [createdRequest]
  );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setCreatedUrl(null);
    setCreatedRequest(null);

    try {
      const baseUnits = amount.trim() ? parseUsdcToBaseUnits(amount).toString() : null;
      const expiresInSeconds = expiresInMinutes.trim()
        ? Math.floor(Number(expiresInMinutes) * 60)
        : null;

      if (expiresInSeconds !== null && (!Number.isFinite(expiresInSeconds) || expiresInSeconds <= 0)) {
        throw new Error("Expiry must be a positive number of minutes.");
      }

      const body = await parseJsonResponse<{
        paymentLink: PaymentLinkView;
        paymentRequest: PaymentRequestView;
      }>(
        await fetch(apiUrl("/api/v1/payment-requests"), {
          method: "POST",
          headers: {
            "content-type": "application/json"
          },
          credentials: "include",
          body: JSON.stringify({
            amount: baseUnits,
            label: label || null,
            customer_label: customerLabel || null,
            max_successful_payments: oneTime ? 1 : null,
            expires_in_seconds: expiresInSeconds
          })
        })
      );
      setCreatedUrl(body.paymentLink.url ?? `${window.location.origin}/p/${body.paymentLink.slug}`);
      setCreatedRequest(body.paymentRequest);
      setLabel("");
      setCustomerLabel("");
      onCreated();
    } catch (createError) {
      setError(getErrorMessage(createError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create payment request</CardTitle>
        <CardDescription>
          Creates a browser link. Each payment attempt gets its own session reference for reconciliation.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[160px_1fr_1fr_130px_auto] lg:items-end">
          <div className="space-y-2">
            <Label htmlFor="link-amount">Amount</Label>
            <Input
              id="link-amount"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="link-label">Label</Label>
            <Input
              id="link-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="Invoice #4729"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="customer-label">Customer</Label>
            <Input
              id="customer-label"
              value={customerLabel}
              onChange={(event) => setCustomerLabel(event.target.value)}
              placeholder="Alice"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="link-expiry">Expires</Label>
            <Input
              id="link-expiry"
              value={expiresInMinutes}
              onChange={(event) => setExpiresInMinutes(event.target.value.replace(/[^\d.]/g, ""))}
              inputMode="decimal"
              autoComplete="off"
              aria-describedby="link-expiry-hint"
            />
            <p id="link-expiry-hint" className="text-xs text-muted-foreground">
              minutes
            </p>
          </div>
          <label className="flex min-h-10 items-center gap-2 rounded-md border px-3 text-sm">
            <input
              type="checkbox"
              checked={oneTime}
              onChange={(event) => setOneTime(event.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            One-time
          </label>
          <Button
            type="submit"
            loading={submitting}
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          >
            Create
          </Button>
        </form>
        {createdUrl ? (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 p-3">
              <p className="min-w-0 flex-1 break-all font-mono text-sm">{createdUrl}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => void copyToClipboard(createdUrl)}
                leftIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
              >
                Copy
              </Button>
              <Link
                href={createdUrl}
                target="_blank"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                Open
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            {createdRequest ? (
              <details className="rounded-md border bg-muted/30 p-3">
                <summary className="cursor-pointer text-sm font-medium">Agent payment request JSON</summary>
                <div className="mt-3 flex justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => void copyToClipboard(createdRequestText)}
                  >
                    Copy JSON
                  </Button>
                </div>
                <pre className="mt-3 max-h-80 overflow-auto rounded-md bg-background p-3 text-xs leading-relaxed text-muted-foreground">
                  {createdRequestText}
                </pre>
              </details>
            ) : null}
          </div>
        ) : null}
        {error ? (
          <div className="mt-4">
            <Callout kind="error" title="Could not create link">
              {error}
            </Callout>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function PaymentLinksTable({
  onChanged
}: {
  onChanged: () => void;
}) {
  const [links, setLinks] = useState<PaymentLinkView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const body = await parseJsonResponse<{ paymentLinks: PaymentLinkView[] }>(
        await fetch(apiUrl("/api/v1/payment-links"), {
          credentials: "include"
        })
      );
      setLinks(body.paymentLinks);
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  async function cancelLink(link: PaymentLinkView) {
    try {
      await parseJsonResponse(
        await fetch(apiUrl(`/api/v1/payment-links/${link.id}/cancel`), {
          method: "POST",
          credentials: "include"
        })
      );
      onChanged();
    } catch (cancelError) {
      setError(getErrorMessage(cancelError));
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle>Payment links</CardTitle>
          <CardDescription>Pending, paid, cancelled, and expired links for this merchant.</CardDescription>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void load()}
          leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
        >
          Refresh
        </Button>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((index) => (
              <div key={index} className="h-12 animate-pulse rounded-md bg-muted" />
            ))}
          </div>
        ) : error ? (
          <Callout kind="error" title="Could not load links">
            {error}
          </Callout>
        ) : links.length === 0 ? (
          <div className="rounded-lg border bg-muted/30 p-6 text-sm text-muted-foreground">
            No payment links yet. Create one above and share it with a payer.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-3 pr-4 font-medium">Status</th>
                  <th className="py-3 pr-4 font-medium">Customer</th>
                  <th className="py-3 pr-4 font-medium">Amount</th>
                  <th className="py-3 pr-4 font-medium">Usage</th>
                  <th className="py-3 pr-4 font-medium">Paid sender</th>
                  <th className="py-3 pr-4 font-medium">Created</th>
                  <th className="py-3 pr-0 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {links.map((link) => (
                  <tr key={link.id} className="border-b last:border-0">
                    <td className="py-3 pr-4">
                      <StatusBadge status={getEffectivePaymentLinkStatus(link, now)} />
                    </td>
                    <td className="py-3 pr-4">
                      <div className="font-medium">{link.customer_label ?? link.label ?? "Untitled"}</div>
                      <div className="font-mono text-xs text-muted-foreground">{link.slug}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums">
                      {link.amount ? formatUsdcFromBaseUnits(link.amount) : `Open ${USDC_SYMBOL}`}
                    </td>
                    <td className="py-3 pr-4 text-muted-foreground">
                      {link.successful_payment_count}
                      {link.max_successful_payments ? ` / ${link.max_successful_payments}` : " paid"}
                      {link.expires_at ? (
                        <div className="text-xs">
                          exp {new Date(link.expires_at).toLocaleString()}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">
                      {link.paid_sender ? truncateAddress(link.paid_sender, 5) : "—"}
                    </td>
                    <td className="py-3 pr-4 text-muted-foreground">
                      {new Date(link.created_at).toLocaleString()}
                    </td>
                    <td className="py-3 pr-0">
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label="Copy link URL"
                          onClick={() =>
                            void copyToClipboard(link.url ?? `${window.location.origin}/p/${link.slug}`)
                          }
                        >
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Link
                          href={link.url ?? `/p/${link.slug}`}
                          target="_blank"
                          aria-label="Open payment link"
                          className="inline-flex h-10 min-w-10 items-center justify-center rounded-md border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        >
                          <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        </Link>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label="Cancel payment link"
                          disabled={
                            getEffectivePaymentLinkStatus(link, now) !== "pending" &&
                            getEffectivePaymentLinkStatus(link, now) !== "active"
                          }
                          onClick={() => void cancelLink(link)}
                        >
                          <Ban className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status }: { status: string }) {
  const className = useMemo(() => {
    if (status === "paid") return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700";
    if (status === "cancelled") return "border-destructive/30 bg-destructive/10 text-destructive";
    if (status === "expired") return "border-muted-foreground/30 bg-muted text-muted-foreground";
    return "border-primary/30 bg-primary/10 text-primary";
  }, [status]);

  return (
    <span className={`inline-flex rounded-full border px-2 py-1 text-xs font-medium ${className}`}>
      {status}
    </span>
  );
}

function getEffectivePaymentLinkStatus(link: PaymentLinkView, now: number) {
  if (link.status === "paid" || link.status === "cancelled" || link.status === "expired") {
    return link.status;
  }

  if (link.expires_at && new Date(link.expires_at).getTime() <= now) {
    return "expired";
  }

  if (
    link.max_successful_payments !== null &&
    link.successful_payment_count >= link.max_successful_payments
  ) {
    return "paid";
  }

  return link.status;
}
