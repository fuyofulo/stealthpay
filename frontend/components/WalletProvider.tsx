"use client";

import { useMemo } from "react";
import type { ReactNode } from "react";
import {
  ConnectionProvider,
  WalletProvider as SolanaWalletProvider,
  useWallet as useSolanaWallet
} from "@solana/wallet-adapter-react";
import { WalletModalProvider, useWalletModal } from "@solana/wallet-adapter-react-ui";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import "@solana/wallet-adapter-react-ui/styles.css";
import { SOLANA_RPC_URL } from "@/lib/solana";

// The library's WalletAdapter shape — we only need the bits that differ for
// wallet-standard adapters.
type StandardLikeAdapter = {
  standard?: boolean;
  wallet?: Wallet;
};

/**
 * Wraps the app with the standard Solana wallet adapter stack:
 *   - ConnectionProvider (RPC endpoint)
 *   - WalletProvider (wallet-standard auto-discovery + autoConnect persistence)
 *   - WalletModalProvider (the wallet selection modal)
 *
 * Components consume the bridged `useWallet()` below, which exposes the
 * underlying wallet-standard objects the Umbra SDK needs.
 */
export function WalletProvider({ children }: { children: ReactNode }) {
  // Empty wallets array — modern wallets (Phantom, Solflare, Backpack, etc.)
  // self-register via Wallet Standard. The library auto-detects them.
  const wallets = useMemo(() => [], []);

  return (
    <ConnectionProvider endpoint={SOLANA_RPC_URL}>
      <SolanaWalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </SolanaWalletProvider>
    </ConnectionProvider>
  );
}

export type AppWalletContext = {
  /** Raw wallet-standard wallet object — what the Umbra signer adapter expects. */
  wallet: Wallet | null;
  /** Currently connected wallet-standard account. */
  account: WalletAccount | null;
  /** Base58 address of the connected account, or null. */
  address: string | null;
  connecting: boolean;
  connected: boolean;
  /** Display name of the connected wallet (e.g. "Phantom"). */
  walletName: string | null;
  /** Open the wallet selection modal. */
  openModal: () => void;
  disconnect: () => Promise<void>;
};

/**
 * Bridged wallet hook. Returns the wallet-standard `Wallet` + `WalletAccount`
 * for the connected wallet — every wallet in the modern Solana ecosystem ships
 * via Wallet Standard, so the underlying adapter is `StandardWalletAdapter`
 * and exposes `.wallet`.
 */
export function useWallet(): AppWalletContext {
  const lib = useSolanaWallet();
  const modal = useWalletModal();

  const adapter = lib.wallet?.adapter as (StandardLikeAdapter & { name?: string }) | undefined;
  const wsWallet = adapter?.standard ? adapter.wallet ?? null : null;
  const addressFromKey = lib.publicKey ? lib.publicKey.toBase58() : null;
  const account =
    wsWallet?.accounts?.find((a) => a.address === addressFromKey) ??
    wsWallet?.accounts?.[0] ??
    null;

  return {
    wallet: wsWallet,
    account,
    address: addressFromKey,
    connecting: lib.connecting,
    connected: lib.connected,
    walletName: adapter?.name ?? null,
    openModal: () => modal.setVisible(true),
    disconnect: lib.disconnect
  };
}
