"use client";

import { Inbox, RefreshCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import type { IncomingPaymentView } from "@/lib/types";

export function ClaimableInbox({
  payments,
  loading,
  error,
  claiming,
  onRefresh,
  onClaimAll
}: {
  payments: IncomingPaymentView[];
  loading: boolean;
  error: string | null;
  claiming: boolean;
  onRefresh: () => void;
  onClaimAll: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Claimable inbox</CardTitle>
            <CardDescription>Receiver-claimable UTXOs discovered by the Umbra scanner.</CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={loading}
            leftIcon={<RefreshCcw className="h-4 w-4" aria-hidden="true" />}
            onClick={onRefresh}
          >
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <Callout kind="error" title="Could not scan inbox">
            {error}
          </Callout>
        ) : null}
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : payments.length ? (
          <div className="space-y-3">
            {payments.map((payment) => (
              <div
                key={payment.id}
                className="flex items-center justify-between gap-4 rounded-md border bg-background p-4"
              >
                <div>
                  <p className="font-mono text-sm tabular-nums">{payment.amountLabel}</p>
                  <p className="text-xs text-muted-foreground">{payment.timestampLabel}</p>
                </div>
                <span className="rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">
                  UTXO
                </span>
              </div>
            ))}
            <Button
              type="button"
              loading={claiming}
              leftIcon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
              onClick={onClaimAll}
            >
              Claim all
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-12 text-center">
            <Inbox className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-medium">No claimable payments yet</p>
              <p className="max-w-sm text-xs leading-5 text-muted-foreground">
                Receiver-claimable Umbra UTXOs show up here once a payer completes a private deposit on your link.
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
