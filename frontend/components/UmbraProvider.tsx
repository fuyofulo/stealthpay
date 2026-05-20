"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from "react";
import { useWallet } from "@/components/WalletProvider";
import { createUmbraClientFromWallet } from "@/lib/umbra";
import { getErrorMessage } from "@/lib/utils";

type UmbraClient = any;
type UmbraStatus = "idle" | "initializing" | "ready" | "error";

type UmbraContextValue = {
  client: UmbraClient | null;
  status: UmbraStatus;
  error: string | null;
  ensureClient: () => Promise<UmbraClient>;
};

const UmbraContext = createContext<UmbraContextValue | null>(null);

/**
 * Holds the Umbra client for the currently connected wallet.
 *
 * On first use of `ensureClient()`, this:
 *   1. Builds a wallet-standard signer for the current wallet/account
 *   2. Calls `client.masterSeed.getMasterSeed()` which prompts the wallet to
 *      sign Umbra's consent message — the result is cached in the SDK in-memory
 *
 * Subsequent calls return the cached client without re-signing. Switching or
 * disconnecting the wallet clears the cache and resets state.
 */
export function UmbraProvider({ children }: { children: ReactNode }) {
  const { wallet, account, address, walletName } = useWallet();
  const [client, setClient] = useState<UmbraClient | null>(null);
  const [status, setStatus] = useState<UmbraStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const lastKeyRef = useRef<string | null>(null);
  const initPromiseRef = useRef<Promise<UmbraClient> | null>(null);

  // Reset when wallet identity changes (different wallet name, different
  // address, or disconnect → null).
  useEffect(() => {
    const key = address && walletName ? `${walletName}:${address}` : null;
    if (lastKeyRef.current !== key) {
      lastKeyRef.current = key;
      setClient(null);
      setStatus("idle");
      setError(null);
      initPromiseRef.current = null;
    }
  }, [address, walletName]);

  const ensureClient = useCallback(async (): Promise<UmbraClient> => {
    if (client) return client;
    if (initPromiseRef.current) return initPromiseRef.current;
    if (!wallet || !account) {
      throw new Error("Connect a wallet to use Umbra.");
    }

    setStatus("initializing");
    setError(null);

    const promise = (async () => {
      try {
        const next = await createUmbraClientFromWallet({ wallet, account });
        // Trigger the master-seed signature now so dashboard scans, deposits,
        // and claims don't ask for it mid-flow.
        await next.masterSeed.getMasterSeed();
        setClient(next);
        setStatus("ready");
        return next;
      } catch (e) {
        setError(getErrorMessage(e));
        setStatus("error");
        initPromiseRef.current = null;
        throw e;
      }
    })();

    initPromiseRef.current = promise;
    return promise;
  }, [client, wallet, account]);

  const value = useMemo<UmbraContextValue>(
    () => ({ client, status, error, ensureClient }),
    [client, status, error, ensureClient]
  );

  return <UmbraContext.Provider value={value}>{children}</UmbraContext.Provider>;
}

export function useUmbraClient() {
  const ctx = useContext(UmbraContext);
  if (!ctx) {
    throw new Error("useUmbraClient must be used inside <UmbraProvider>.");
  }
  return ctx;
}

/**
 * Opt-in: pages/components that always need Umbra (creator setup, dashboard,
 * payer page) call this on mount to derive the master seed as soon as the
 * wallet connects. The Connect modal closes → wallet prompts for the Umbra
 * consent signature → from then on the session is silent until on-chain
 * transactions need to be signed.
 */
export function useEagerUmbra() {
  const { ensureClient, status } = useUmbraClient();
  const { address } = useWallet();

  useEffect(() => {
    if (!address) return;
    if (status !== "idle") return;
    void ensureClient().catch(() => {
      // Errors are exposed via ctx.status / ctx.error for the UI to render.
    });
  }, [address, status, ensureClient]);
}
