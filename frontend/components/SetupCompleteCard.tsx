"use client";

import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import {
  ALL_REGISTRATION_STEPS,
  RegistrationChecklist
} from "@/components/RegistrationChecklist";
import { useWallet } from "@/components/WalletProvider";
import { truncateAddress } from "@/lib/utils";

/**
 * Workspace-side variant of the registration card. Visually identical to
 * CreatorRegistrationCard but shown in its completed state — same wrapper,
 * same checklist component, same disabled button so the user sees the same
 * vocabulary they signed against.
 */
export function SetupCompleteCard() {
  const { address } = useWallet();

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <CardTitle>One-time wallet setup</CardTitle>
        <CardDescription>
          {address ? (
            <>
              Wallet{" "}
              <span className="font-mono text-foreground">{truncateAddress(address, 6)}</span>
              {" "}— four signed transactions, ~$0.26 net after refund.
            </>
          ) : (
            "Wallet registered with Umbra."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <RegistrationChecklist current={null} completed={ALL_REGISTRATION_STEPS} />
        <Button
          type="button"
          disabled
          leftIcon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
          className="mt-auto w-full"
        >
          Wallet ready
        </Button>
      </CardContent>
    </Card>
  );
}
