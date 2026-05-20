"use client";

import { useState } from "react";
import { CreatePagePromptCard } from "@/components/CreatePagePromptCard";
import { CreatorRegistrationCard } from "@/components/CreatorRegistrationCard";
import { InboxPromptCard } from "@/components/InboxPromptCard";
import { PaymentPagesList } from "@/components/PaymentPagesList";
import { SetupCompleteCard } from "@/components/SetupCompleteCard";
import { useWallet } from "@/components/WalletProvider";

export type WorkspaceRegistrationState = "ready" | "missing" | "checking" | "error" | "unknown";

/**
 * Single workspace surface. The layout (3-col header + table) is identical
 * whether the wallet is registered or not — only the first card swaps:
 *   - registered → SetupCompleteCard (all ticked, "Wallet ready")
 *   - otherwise  → CreatorRegistrationCard (active, "Set up creator wallet")
 *
 * The other two cards (Create / Inbox) are always visible and gain a
 * disabled state when registration isn't complete.
 */
export function CreatorWorkspace({
  registration,
  onRegistrationComplete
}: {
  registration: WorkspaceRegistrationState;
  onRegistrationComplete: () => void;
}) {
  const { address } = useWallet();
  const [pageRefreshKey, setPageRefreshKey] = useState(0);

  void setPageRefreshKey;

  const isReady = registration === "ready";

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        {isReady ? (
          <SetupCompleteCard />
        ) : (
          <CreatorRegistrationCard onRegistered={onRegistrationComplete} />
        )}
        <CreatePagePromptCard disabled={!isReady} />
        <InboxPromptCard disabled={!isReady} />
      </div>

      <PaymentPagesList key={pageRefreshKey} ownerAddress={address} />
    </div>
  );
}
