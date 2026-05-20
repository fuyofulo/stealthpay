"use client";

import { Lock, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { USDC_SYMBOL } from "@/lib/solana";

export function EncryptedBalanceCard({
  loading,
  error,
  value,
  onRefresh
}: {
  loading: boolean;
  error: string | null;
  value: string | null;
  onRefresh: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>Encrypted balance</CardTitle>
            <CardDescription>{USDC_SYMBOL} claimed into Umbra&apos;s MPC-encrypted balance.</CardDescription>
          </div>
          <Lock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md border bg-muted/50 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Current balance
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {loading ? "Loading..." : value ?? "Private"}
          </p>
        </div>
        {error ? (
          <Callout kind="error" title="Could not query balance">
            {error}
          </Callout>
        ) : null}
        <Button
          type="button"
          variant="outline"
          loading={loading}
          leftIcon={<RefreshCcw className="h-4 w-4" aria-hidden="true" />}
          onClick={onRefresh}
        >
          Refresh balance
        </Button>
      </CardContent>
    </Card>
  );
}
