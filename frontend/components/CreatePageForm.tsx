"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Copy, ExternalLink, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { QRCodeDisplay } from "@/components/QRCodeDisplay";
import { useWallet } from "@/components/WalletProvider";
import { encodeCreatorPage } from "@/lib/page-codec";
import { signSiwsProof } from "@/lib/siws";
import { USDC_SYMBOL } from "@/lib/solana";
import type { CreatorPage } from "@/lib/types";
import { copyToClipboard, getErrorMessage, slugify } from "@/lib/utils";

/**
 * Inline "create a payment page" form. Assumes the wallet is connected and
 * already registered with Umbra (the parent handles that). Signs an SIWS
 * proof, POSTs to /api/pages, then renders the shareable URL + QR.
 */
export function CreatePageForm({ onCreated }: { onCreated?: (page: CreatorPage) => void }) {
  const { wallet, account, address } = useWallet();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedPage, setSavedPage] = useState<CreatorPage | null>(null);
  const [shareUrl, setShareUrl] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [description, setDescription] = useState("");
  const [amounts, setAmounts] = useState(["5", "25", "100"]);
  const firstInvalidRef = useRef<HTMLInputElement | null>(null);

  const suggestedSlug = useMemo(() => slugify(displayName || "my-page"), [displayName]);

  function resetForm() {
    setSavedPage(null);
    setShareUrl("");
    setDisplayName("");
    setDescription("");
    setAmounts(["5", "25", "100"]);
    setSubmitError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    if (!address || !wallet || !account) {
      setSubmitError("Connect the creator wallet before saving the page.");
      return;
    }

    if (!displayName.trim()) {
      setSubmitError("Display name is required.");
      firstInvalidRef.current?.focus();
      return;
    }

    const parsedAmounts = amounts
      .map((amount) => Number(amount))
      .filter((amount) => Number.isFinite(amount) && amount > 0);

    if (!parsedAmounts.length) {
      setSubmitError("Add at least one suggested amount.");
      return;
    }

    const page: CreatorPage = {
      slug: suggestedSlug,
      display_name: displayName.trim(),
      description: description.trim(),
      suggested_amounts: parsedAmounts.slice(0, 3),
      owner_pubkey: address,
      created_at: new Date().toISOString()
    };

    setSubmitting(true);

    try {
      // SIWS proof: wallet signs a domain-bound message authorizing this write.
      // Server verifies before persisting.
      const siws = await signSiwsProof({
        wallet,
        account,
        domain: window.location.host,
        action: "create-page",
        payload: { slug: page.slug, owner_pubkey: page.owner_pubkey }
      });

      const response = await fetch("/api/pages", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ page, siws })
      });

      const body = (await response.json()) as { page?: CreatorPage; error?: string };
      if (!response.ok || !body.page) {
        throw new Error(body.error ?? "Could not save the page.");
      }

      const encoded = encodeCreatorPage(body.page);
      const nextShareUrl = `${window.location.origin}/p/${body.page.slug}?page=${encoded}`;
      window.localStorage.setItem(`stealthpay:page:${body.page.slug}`, JSON.stringify(body.page));
      setSavedPage(body.page);
      setShareUrl(nextShareUrl);
      onCreated?.(body.page);
    } catch (error) {
      setSubmitError(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  if (savedPage && shareUrl) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Payment page ready</CardTitle>
          <CardDescription>
            Share this link or QR. The encoded payload makes the link work across devices.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 lg:grid-cols-[1fr_220px]">
          <div className="space-y-4">
            <div className="rounded-lg border bg-muted/50 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Shareable URL
              </p>
              <p className="mt-2 break-all font-mono text-sm">{shareUrl}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                leftIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
                onClick={() => void copyToClipboard(shareUrl)}
              >
                Copy link
              </Button>
              <Link
                href={`/p/${savedPage.slug}?page=${encodeCreatorPage(savedPage)}`}
                target="_blank"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                Open page
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Button
                type="button"
                variant="secondary"
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={resetForm}
              >
                Create another
              </Button>
            </div>
          </div>
          <QRCodeDisplay value={shareUrl} filename={`${savedPage.slug}-stealthpay.png`} />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create a payment page</CardTitle>
        <CardDescription>
          Share a single link or QR. Payers send {USDC_SYMBOL} into Umbra; only you can claim it.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-5" aria-busy={submitting}>
          <div className="space-y-2">
            <Label htmlFor="display-name">Display name *</Label>
            <Input
              ref={firstInvalidRef}
              id="display-name"
              name="display-name"
              autoComplete="name"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Alice — freelance Solana dev"
              aria-invalid={submitError?.includes("Display name") ? "true" : undefined}
            />
            <p className="text-xs text-muted-foreground">Page slug: {suggestedSlug}</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              name="description"
              maxLength={280}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={`Private ${USDC_SYMBOL} payments for audits, prototypes, and Solana integrations.`}
            />
            <p className="text-xs text-muted-foreground">{description.length}/280 characters</p>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Suggested amounts *</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {amounts.map((amount, index) => (
                <div key={index} className="space-y-1.5">
                  <Label htmlFor={`amount-${index}`} className="text-xs text-muted-foreground">
                    Option {index + 1}
                  </Label>
                  <Input
                    id={`amount-${index}`}
                    type="text"
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => {
                      const next = [...amounts];
                      next[index] = event.target.value;
                      setAmounts(next);
                    }}
                  />
                </div>
              ))}
            </div>
          </fieldset>

          {submitError ? (
            <Callout kind="error" title="Could not create page">
              {submitError}
            </Callout>
          ) : null}

          <Button type="submit" loading={submitting}>
            Create payment page
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
