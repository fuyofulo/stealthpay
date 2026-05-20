"use client";

import { useState } from "react";
import { ExternalLink, SendToBack } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { USDC_SYMBOL, solscanTxUrl } from "@/lib/solana";
import type { TxResultView } from "@/lib/types";
import { normalizeAmountInput } from "@/lib/utils";

export function WithdrawForm({
  amount,
  setAmount,
  loading,
  error,
  result,
  disabled,
  onWithdraw
}: {
  amount: string;
  setAmount: (amount: string) => void;
  loading: boolean;
  error: string | null;
  result: TxResultView | null;
  disabled: boolean;
  onWithdraw: () => void;
}) {
  const [touched, setTouched] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Withdraw</CardTitle>
        <CardDescription>Move {USDC_SYMBOL} from encrypted balance back to your public wallet.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="withdraw-amount">Amount</Label>
          <div className="relative">
            <Input
              id="withdraw-amount"
              type="text"
              inputMode="decimal"
              value={amount}
              onBlur={() => setTouched(true)}
              onChange={(event) => setAmount(normalizeAmountInput(event.target.value))}
              aria-invalid={touched && !amount ? "true" : undefined}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
              {USDC_SYMBOL}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Withdrawals reveal the final public wallet credit, but not the original payer link.
          </p>
        </div>
        {error ? (
          <Callout kind="error" title="Withdraw failed">
            {error}
          </Callout>
        ) : null}
        {result?.primarySignature ? (
          <Callout kind="success" title="Withdraw submitted">
            <a href={solscanTxUrl(result.primarySignature)} target="_blank" rel="noreferrer">
              View transaction <ExternalLink className="inline h-3 w-3" aria-hidden="true" />
            </a>
          </Callout>
        ) : null}
        <Button
          type="button"
          loading={loading}
          disabled={disabled}
          leftIcon={<SendToBack className="h-4 w-4" aria-hidden="true" />}
          onClick={onWithdraw}
        >
          Withdraw
        </Button>
      </CardContent>
    </Card>
  );
}
