"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Copy, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import {
  ALL_REGISTRATION_STEPS,
  RegistrationChecklist,
  type RegistrationStepId
} from "@/components/RegistrationChecklist";
import { useUmbraClient } from "@/components/UmbraProvider";
import { useWallet } from "@/components/WalletProvider";
import {
  getUmbraUserRegistrationStatus,
  registerUmbraUser
} from "@/lib/umbra";
import { copyToClipboard, getErrorMessage, toDebugValue, truncateAddress } from "@/lib/utils";

type RegistrationState = "idle" | "registering" | "registered" | "error";
type RegistrationLog = { at: string; event: string; data?: unknown };

export function CreatorRegistrationCard({ onRegistered }: { onRegistered: () => void }) {
  const { wallet, account, address, connecting } = useWallet();
  const { ensureClient } = useUmbraClient();

  const [registrationState, setRegistrationState] = useState<RegistrationState>("idle");
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const [registrationLogs, setRegistrationLogs] = useState<RegistrationLog[]>([]);
  const [currentStep, setCurrentStep] = useState<RegistrationStepId | null>(null);
  const [completedSteps, setCompletedSteps] = useState<Set<RegistrationStepId>>(new Set());

  const setupInProgress = connecting || registrationState === "registering";
  const registrationDebugText = useMemo(
    () => JSON.stringify(registrationLogs, null, 2),
    [registrationLogs]
  );

  useEffect(() => {
    setRegistrationState("idle");
    setRegistrationError(null);
    setRegistrationLogs([]);
    setCurrentStep(null);
    setCompletedSteps(new Set());
  }, [address]);

  function appendLog(event: string, data?: unknown) {
    setRegistrationLogs((current) => [
      ...current,
      { at: new Date().toISOString(), event, data: data === undefined ? undefined : toDebugValue(data) }
    ]);
    console.info(`[stealthpay:register] ${event}`, data ?? "");
  }

  function markStepStart(id: RegistrationStepId) {
    setCurrentStep(id);
  }

  function markStepDone(id: RegistrationStepId) {
    setCompletedSteps((set) => new Set(set).add(id));
    setCurrentStep(null);
  }

  async function handleRegister() {
    if (!wallet || !account) {
      setRegistrationError("Connect a wallet first.");
      return;
    }
    setRegistrationState("registering");
    setRegistrationError(null);
    setRegistrationLogs([]);
    setCurrentStep(null);
    setCompletedSteps(new Set());

    try {
      appendLog("setup:start", { address: account.address });
      const client = await ensureClient();
      appendLog("client:ready");

      const initialStatus = await getUmbraUserRegistrationStatus(client, account.address);
      const alreadyComplete = isUmbraRegistrationComplete(initialStatus);
      appendLog("status:before", { status: initialStatus, complete: alreadyComplete });

      if (alreadyComplete) {
        setCompletedSteps(new Set(ALL_REGISTRATION_STEPS));
        setRegistrationState("registered");
        appendLog("setup:already-registered");
        onRegistered();
        return;
      }

      await registerUmbraUser(client, (message) => {
        appendLog("progress", { message });
        // Heuristic mapping: SDK progress messages name the step.
        const lc = message.toLowerCase();
        if (lc.includes("user account")) {
          markStepStart("init");
        } else if (lc.includes("encryption key")) {
          if (!completedSteps.has("init")) markStepDone("init");
          markStepStart("x25519");
        } else if (lc.includes("anonymous")) {
          if (!completedSteps.has("x25519")) markStepDone("x25519");
          markStepStart("anon");
        }
      });
      // After registerUmbraUser returns, the SDK has fired all 4 txs including
      // ClaimComputationRent. Mark every step done.
      setCompletedSteps(new Set(ALL_REGISTRATION_STEPS));
      setCurrentStep(null);

      appendLog("registration:return");

      const status = await waitForUmbraRegistration(client, account.address, (event, data) =>
        appendLog(event, data)
      );

      if (!isUmbraRegistrationComplete(status)) {
        appendLog("setup:incomplete", { finalStatus: status });
        throw new Error(
          `Umbra registration did not finish after verification. Final state: ${summarizeUmbraRegistration(status)}.`
        );
      }

      setRegistrationState("registered");
      appendLog("setup:complete");
      onRegistered();
    } catch (error) {
      console.error("Umbra merchant wallet setup failed", error);
      appendLog("setup:error", error);
      setRegistrationState("error");
      setRegistrationError(getErrorMessage(error));
      setCurrentStep(null);
    }
  }

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <CardTitle>One-time wallet setup</CardTitle>
        <CardDescription>
          {address ? (
            <>
              Wallet <span className="font-mono text-foreground">{truncateAddress(address, 6)}</span>
              {" "}— four signed transactions, ~$0.26 net after refund.
            </>
          ) : (
            "Connect a wallet to start."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <RegistrationChecklist current={currentStep} completed={completedSteps} />

        <Button
          type="button"
          loading={setupInProgress}
          disabled={registrationState === "registered"}
          leftIcon={
            registrationState === "registered" ? (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            )
          }
          onClick={handleRegister}
          className="mt-auto w-full"
        >
          {registrationState === "registered" ? "Wallet ready" : "Set up merchant wallet"}
        </Button>

        {registrationState === "error" && registrationError ? (
          <Callout kind="error" title="Setup failed">
            {registrationError}
          </Callout>
        ) : null}

        {registrationLogs.length ? (
          <details
            className="rounded-lg border bg-muted/40 p-3 text-sm"
            open={registrationState === "error"}
          >
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
              Debug logs
            </summary>
            <div className="mt-3 flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
                onClick={() => void copyToClipboard(registrationDebugText)}
              >
                Copy
              </Button>
            </div>
            <pre className="mt-2 max-h-60 overflow-auto rounded-md bg-background p-3 text-xs leading-relaxed text-muted-foreground">
              {registrationDebugText}
            </pre>
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}

async function waitForUmbraRegistration(
  client: unknown,
  address: string,
  log: (event: string, data?: unknown) => void
) {
  let latestStatus: unknown = null;
  for (let attempt = 1; attempt <= 10; attempt++) {
    latestStatus = await getUmbraUserRegistrationStatus(client, address);
    const complete = isUmbraRegistrationComplete(latestStatus);
    log("status:verification", { attempt, complete });
    if (complete) return latestStatus;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return latestStatus;
}

function isUmbraRegistrationComplete(status: any) {
  return Boolean(
    status?.state === "exists" &&
      status.data?.isInitialised &&
      status.data?.isUserAccountX25519KeyRegistered &&
      status.data?.isUserCommitmentRegistered &&
      status.data?.isActiveForAnonymousUsage
  );
}

function summarizeUmbraRegistration(status: any) {
  if (status?.state !== "exists") return status?.state ?? "unknown";
  return [
    `initialised=${Boolean(status.data?.isInitialised)}`,
    `x25519=${Boolean(status.data?.isUserAccountX25519KeyRegistered)}`,
    `commitment=${Boolean(status.data?.isUserCommitmentRegistered)}`,
    `anonymous=${Boolean(status.data?.isActiveForAnonymousUsage)}`
  ].join(", ");
}
