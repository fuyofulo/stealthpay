import {
  SOLANA_NETWORK,
  SOLANA_RPC_URL,
  SOLANA_RPC_WS_URL,
  UMBRA_INDEXER_URL,
  UMBRA_RELAYER_URL,
  USDC_MINT
} from "@/lib/solana";
import type { TxResultView } from "@/lib/types";
import { extractSignatures } from "@/lib/utils";

type UmbraClient = any;
type DebugLogger = (event: string, data?: unknown) => void;
type ClaimProgressCallback = (event: unknown) => void;
type WalletStandardSource = {
  wallet: unknown;
  account: unknown;
};
type ActiveReferenceMemo = {
  referencePubkey: string;
  log?: DebugLogger;
};

const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
let activeReferenceMemo: ActiveReferenceMemo | null = null;

async function loadUmbraSdk() {
  return (await import("@umbra-privacy/sdk")) as any;
}

async function loadZkProver() {
  return (await import("@umbra-privacy/web-zk-prover")) as any;
}

// Persist the Umbra master seed in localStorage keyed by the wallet address so
// reloads don't re-prompt Phantom every time. The seed is a deterministic
// derivative of the wallet's signature over Umbra's consent message — same
// wallet always produces the same seed, so caching it is safe in the
// "correctness" sense.
//
// Security trade-off: an attacker with localStorage access (XSS, shared
// device) could read the seed and use it to derive viewing keys. That lets
// them OBSERVE your encrypted balance and incoming UTXOs, but NOT spend or
// claim — those still require a fresh wallet signature on every transaction.
// For the current browser-based hackathon flow this is an accepted UX/security
// tradeoff. It is not a server-side custody or hosted-viewing-key model.
const SEED_STORAGE_PREFIX = "stealthpay:umbra-seed:";

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let index = 0; index < bytes.length; index++) {
    out += bytes[index].toString(16).padStart(2, "0");
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) throw new Error("invalid hex length");
  const out = new Uint8Array(hex.length / 2);
  for (let index = 0; index < out.length; index++) {
    out[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return out;
}

function createPersistentMasterSeedStorage(walletAddress: string) {
  const key = `${SEED_STORAGE_PREFIX}${walletAddress}`;

  return {
    load: async () => {
      if (typeof window === "undefined") return { exists: false as const };
      try {
        const stored = window.localStorage.getItem(key);
        if (!stored) return { exists: false as const };
        const seed = hexToBytes(stored);
        if (seed.length === 0) return { exists: false as const };
        return { exists: true as const, seed };
      } catch {
        return { exists: false as const };
      }
    },
    store: async (seed: Uint8Array) => {
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem(key, bytesToHex(seed));
      } catch {
        // Quota exceeded or private mode — fail open, user just re-signs.
      }
    }
  };
}

export async function initUmbraClient(signer: unknown, walletAddress?: string) {
  const { getUmbraClient } = await loadUmbraSdk();

  const masterSeedStorage = walletAddress
    ? createPersistentMasterSeedStorage(walletAddress)
    : undefined;

  return getUmbraClient({
    signer,
    network: SOLANA_NETWORK,
    rpcUrl: SOLANA_RPC_URL,
    rpcSubscriptionsUrl: SOLANA_RPC_WS_URL,
    indexerApiEndpoint: UMBRA_INDEXER_URL,
    deferMasterSeedSignature: true,
    masterSeedStorage
  });
}

export async function createInMemoryUmbraClient() {
  const { createInMemorySigner } = await loadUmbraSdk();
  const signer = await createInMemorySigner();
  // In-memory signer has a different address each time, so don't persist.
  const client = await initUmbraClient(signer);
  return { signer, client };
}

export async function createUmbraClientFromWallet(source: WalletStandardSource) {
  const signer = await createSignerFromWallet(source);
  return initUmbraClient(signer, signer.address);
}

async function createSignerFromWallet(source: WalletStandardSource) {
  const { getTransactionDecoder, getTransactionEncoder } = await import("@solana/transactions");
  const wallet = source.wallet as {
    name?: string;
    features?: Record<string, any>;
  };
  const account = source.account as {
    address: string;
  };
  const signTxFeature = wallet.features?.["solana:signTransaction"];
  const signMessageFeature = wallet.features?.["solana:signMessage"];
  const encoder = getTransactionEncoder();
  const decoder = getTransactionDecoder();
  const chain = SOLANA_NETWORK === "mainnet" ? "solana:mainnet" : "solana:devnet";

  if (!signTxFeature) {
    throw new Error(`Wallet "${wallet.name ?? "selected"}" does not support transaction signing.`);
  }

  if (!signTxFeature.supportedTransactionVersions?.includes(0)) {
    throw new Error(
      `Wallet "${wallet.name ?? "selected"}" does not support Solana v0 transactions. Use Phantom or Backpack.`
    );
  }

  if (!signMessageFeature) {
    throw new Error(`Wallet "${wallet.name ?? "selected"}" does not support message signing.`);
  }

  function mergeWalletTransaction(original: any, signedTransaction: Uint8Array) {
    const decoded = decoder.decode(signedTransaction) as any;

    return {
      ...original,
      ...decoded,
      signatures: {
        ...(original.signatures ?? {}),
        ...(decoded.signatures ?? {})
      }
    };
  }

  return {
    address: account.address,
    async signTransaction(transaction: any) {
      const transactionToSign = await injectActiveReferenceMemo(transaction);
      const [output] = await signTxFeature.signTransaction({
        account,
        chain,
        options: { preflightCommitment: "confirmed" },
        transaction: new Uint8Array(encoder.encode(transactionToSign))
      });

      if (!output?.signedTransaction) {
        throw new Error("Wallet returned no signed transaction.");
      }

      return mergeWalletTransaction(transactionToSign, output.signedTransaction);
    },
    async signTransactions(transactions: readonly any[]) {
      const transactionsToSign = await Promise.all(transactions.map(injectActiveReferenceMemo));
      const outputs = await signTxFeature.signTransaction(
        ...transactionsToSign.map((transaction) => ({
          account,
          chain,
          options: { preflightCommitment: "confirmed" },
          transaction: new Uint8Array(encoder.encode(transaction))
        }))
      );

      return transactionsToSign.map((transaction, index) => {
        const output = outputs[index];
        if (!output?.signedTransaction) {
          throw new Error("Wallet returned no signed transaction.");
        }

        return mergeWalletTransaction(transaction, output.signedTransaction);
      });
    },
    async signMessage(message: Uint8Array) {
      const [output] = await signMessageFeature.signMessage({ account, message });

      if (!output?.signature) {
        throw new Error("Wallet returned no message signature.");
      }

      return {
        message: output.signedMessage ?? message,
        signature: output.signature,
        signer: account.address
      };
    }
  };
}

async function withActiveReferenceMemo<T>(
  referencePubkey: string | undefined,
  log: DebugLogger | undefined,
  action: () => Promise<T>
) {
  if (!referencePubkey) return action();

  const previous = activeReferenceMemo;
  activeReferenceMemo = { referencePubkey, log };
  try {
    return await action();
  } finally {
    activeReferenceMemo = previous;
  }
}

async function injectActiveReferenceMemo(transaction: any) {
  if (!activeReferenceMemo) return transaction;

  const { referencePubkey, log } = activeReferenceMemo;
  try {
    if (!transaction?.messageBytes) return transaction;

    const { address } = await import("@solana/addresses");
    const { compileTransaction } = await import("@solana/transactions");
    const {
      appendTransactionMessageInstruction,
      decompileTransactionMessage,
      getCompiledTransactionMessageDecoder
    } = await import("@solana/transaction-messages");

    const compiledMessage = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
    const message = decompileTransactionMessage(compiledMessage as any);
    const memoData = new TextEncoder().encode(`stealthpay:${referencePubkey}`);
    const nextMessage = appendTransactionMessageInstruction(
      {
        programAddress: address(MEMO_PROGRAM_ID),
        data: memoData
      },
      message as any
    );
    const nextTransaction = compileTransaction(nextMessage as any);

    log?.("stealthpay:reference-memo:injected", {
      referencePubkey,
      messageBytesBefore: transaction.messageBytes.length,
      messageBytesAfter: nextTransaction.messageBytes.length
    });

    return {
      ...transaction,
      ...nextTransaction,
      signatures: {
        ...(nextTransaction.signatures ?? {})
      }
    };
  } catch (error) {
    log?.("stealthpay:reference-memo:inject:skipped", {
      referencePubkey,
      message: error instanceof Error ? error.message : "Could not inject reference memo."
    });
    return transaction;
  }
}

export async function registerUmbraUser(
  client: UmbraClient,
  onProgress?: (message: string) => void,
  log?: DebugLogger
) {
  const { getUserRegistrationFunction } = (await import("@umbra-privacy/sdk")) as any;
  const zk = await loadZkProver();
  const zkProver = zk.getUserRegistrationProver();
  const transactionForwarder = log
    ? await createDebugTransactionForwarder(client, log)
    : client.transactionForwarder;
  const register = getUserRegistrationFunction(
    { client },
    {
      zkProver,
      rpc: {
        transactionForwarder
      }
    }
  );
  return register({
    confidential: true,
    anonymous: true,
    callbacks: {
      userAccountInitialisation: {
        pre: () => onProgress?.("Creating the Umbra user account. Approve the wallet transaction."),
        post: () => onProgress?.("Umbra user account created.")
      },
      registerX25519PublicKey: {
        pre: () => onProgress?.("Registering the wallet encryption key."),
        post: () => onProgress?.("Wallet encryption key registered.")
      },
      registerUserForAnonymousUsage: {
        pre: () =>
          onProgress?.("Registering anonymous usage. This step generates a ZK proof first."),
        post: () => onProgress?.("Anonymous usage registered.")
      }
    }
  });
}

export async function getUmbraUserRegistrationStatus(client: UmbraClient, userAddress: string) {
  const { getUserAccountQuerierFunction } = (await import("@umbra-privacy/sdk")) as any;
  const queryUserAccount = getUserAccountQuerierFunction({ client });
  return queryUserAccount(userAddress);
}

export async function assertUmbraReceiverRegistered(client: UmbraClient, userAddress: string) {
  const status = await getUmbraUserRegistrationStatus(client, userAddress);

  if (status?.state !== "exists") {
    throw new Error(
      `Creator wallet is not registered with Umbra yet (${userAddress}). Ask the creator to open /create with that wallet and complete setup, then generate a fresh payment link.`
    );
  }

  if (
    !status.data?.isUserAccountX25519KeyRegistered ||
    !status.data?.isUserCommitmentRegistered ||
    !status.data?.isActiveForAnonymousUsage
  ) {
    throw new Error(
      `Creator wallet has not completed Umbra confidential + anonymous registration (${userAddress}). Ask the creator to register again from /create and wait for the success state.`
    );
  }

  return status;
}

export async function assertUmbraSenderRegistered(client: UmbraClient, userAddress: string) {
  const status = await getUmbraUserRegistrationStatus(client, userAddress);

  if (status?.state !== "exists") {
    throw new Error(
      `Payer wallet is not registered with Umbra yet (${userAddress}). Ask the payer to open the merchant setup page or another Umbra setup flow once, then retry the payment with that wallet.`
    );
  }

  if (
    !status.data?.isUserAccountX25519KeyRegistered ||
    !status.data?.isUserCommitmentRegistered ||
    !status.data?.isActiveForAnonymousUsage
  ) {
    throw new Error(
      `Payer wallet has not completed Umbra confidential + anonymous registration (${userAddress}). Ask the payer to finish Umbra setup once, then retry the payment.`
    );
  }

  return status;
}

export async function createReceiverClaimablePayment(
  client: UmbraClient,
  destinationAddress: string,
  amount: bigint,
  log?: DebugLogger,
  optionalData?: Uint8Array,
  referencePubkey?: string
): Promise<TxResultView> {
  const sdk = await loadUmbraSdk();
  const zk = await loadZkProver();
  if (optionalData && optionalData.length !== 32) {
    throw new Error("Umbra optionalData must be exactly 32 bytes.");
  }
  log?.("umbra:create-payment:start", {
    payerAddress: client.signer?.address,
    destinationAddress,
    amount: `${amount.toString()}n`,
    mint: USDC_MINT,
    optionalData: optionalData
      ? {
          type: "Uint8Array",
          length: optionalData.length,
          preview: Array.from(optionalData.slice(0, 8))
        }
      : null,
    referencePubkey: referencePubkey ?? null
  });
  const receiverStatus = await assertUmbraReceiverRegistered(client, destinationAddress);
  log?.("umbra:receiver-status", receiverStatus);
  const senderStatus = await assertUmbraSenderRegistered(client, client.signer.address);
  log?.("umbra:sender-status", senderStatus);
  const zkProver = zk.getCreateReceiverClaimableUtxoFromPublicBalanceProver();
  const transactionForwarder = log
    ? await createDebugTransactionForwarder(client, log)
    : client.transactionForwarder;
  const createUtxo = sdk.getPublicBalanceToReceiverClaimableUtxoCreatorFunction(
    { client },
    {
      zkProver,
      hooks: {
        createUtxo: {
          pre: (transaction: unknown) =>
            log?.("umbra:create-utxo:pre-send", summarizeTransaction(transaction)),
          post: (_transaction: unknown, signature: string) =>
            log?.("umbra:create-utxo:post-send", { signature })
        }
      },
      rpc: {
        transactionForwarder
      }
    }
  );
  const raw = await withActiveReferenceMemo(referencePubkey, log, () =>
    createUtxo(
      {
        destinationAddress,
        mint: USDC_MINT,
        amount
      },
      optionalData ? { optionalData } : undefined
    )
  );
  const signatures = extractSignatures(raw);
  log?.("umbra:create-payment:result", { raw, signatures });

  return {
    primarySignature: signatures[0],
    signatures,
    raw
  };
}

async function createDebugTransactionForwarder(client: UmbraClient, log: DebugLogger) {
  const baseForwarder = client.transactionForwarder;
  const { getTransactionEncoder } = await import("@solana/transactions");
  const { Connection, VersionedTransaction } = await import("@solana/web3.js");
  const encoder = getTransactionEncoder();
  const connection = new Connection(SOLANA_RPC_URL, "confirmed");

  async function simulate(transaction: any, index: number) {
    const wireBytes = new Uint8Array(encoder.encode(transaction));
    const versionedTransaction = VersionedTransaction.deserialize(wireBytes);

    log("umbra:tx:simulate:start", {
      index,
      wireBytes: wireBytes.length,
      summary: summarizeTransaction(transaction)
    });

    const programCheck = await connection.simulateTransaction(versionedTransaction, {
      commitment: "confirmed",
      sigVerify: false
    } as any);

    log("umbra:tx:simulate:program", programCheck.value);

    if (programCheck.value.err) {
      const error = new Error("Transaction simulation reported an error.");
      Object.assign(error, {
        simulationLogs: programCheck.value.logs ?? undefined,
        logs: programCheck.value.logs ?? undefined,
        data: programCheck.value
      });
      log("umbra:tx:simulate:warning", {
        index,
        error: {
          message: error.message,
          simulationLogs: programCheck.value.logs ?? undefined,
          data: programCheck.value
        }
      });
    }
  }

  return {
    async forwardSequentially(transactions: readonly any[], options?: unknown) {
      const signatures: string[] = [];

      for (const [index, transaction] of transactions.entries()) {
        await simulate(transaction, index);

        try {
          const nextSignatures = await baseForwarder.forwardSequentially([transaction], options);
          log("umbra:tx:send:success", { index, signatures: nextSignatures });
          signatures.push(...nextSignatures);
        } catch (error) {
          log("umbra:tx:send:error", error);
          throw error;
        }
      }

      return signatures;
    },
    async forwardInParallel(transactions: readonly any[], options?: unknown) {
      await Promise.all(transactions.map((transaction, index) => simulate(transaction, index)));
      return baseForwarder.forwardInParallel(transactions, options);
    },
    async fireAndForget(transaction: any) {
      await simulate(transaction, 0);
      return baseForwarder.fireAndForget(transaction);
    }
  };
}

function summarizeTransaction(transaction: any) {
  if (!transaction || typeof transaction !== "object") {
    return transaction;
  }

  const signatures = transaction.signatures ?? {};

  return {
    messageBytes: transaction.messageBytes?.length ?? null,
    signatureCount: Object.keys(signatures).length,
    signedBy: Object.entries(signatures).map(([address, signature]) => ({
      address,
      present: Boolean(signature)
    }))
  };
}

export async function scanClaimableUtxos(client: UmbraClient) {
  const { getClaimableUtxoScannerFunction } = await loadUmbraSdk();
  const scan = getClaimableUtxoScannerFunction({ client });
  return scan(0n, 0n);
}

export async function claimReceiverClaimableUtxos(
  client: UmbraClient,
  utxos: unknown[],
  onProgress?: ClaimProgressCallback
) {
  const sdk = await loadUmbraSdk();
  const zk = await loadZkProver();
  const zkProver = zk.getClaimReceiverClaimableUtxoIntoEncryptedBalanceProver();
  const relayer = sdk.getUmbraRelayer({ apiEndpoint: UMBRA_RELAYER_URL });
  const claim = sdk.getReceiverClaimableUtxoToEncryptedBalanceClaimerFunction(
    { client },
    {
      zkProver,
      relayer,
      // The SDK reads this from deps even though it also caches it on the client.
      fetchBatchMerkleProof: client.fetchBatchMerkleProof,
      onProgress
    }
  );
  const raw = await claim(utxos);
  const signatures = extractSignatures(raw);

  return {
    primarySignature: signatures[0],
    signatures,
    raw
  };
}

export async function withdrawEncryptedToPublic(
  client: UmbraClient,
  destinationAddress: string,
  amount: bigint
) {
  const sdk = await loadUmbraSdk();
  const withdraw = sdk.getEncryptedBalanceToPublicBalanceDirectWithdrawerFunction({ client });
  const raw = await withdraw(destinationAddress, USDC_MINT, amount);
  const signatures = extractSignatures(raw);

  return {
    primarySignature: signatures[0],
    signatures,
    raw
  };
}

export async function queryEncryptedBalance(client: UmbraClient) {
  const sdk = await loadUmbraSdk();
  if (!sdk.getEncryptedBalanceQuerierFunction) {
    throw new Error("This Umbra SDK version does not expose an encrypted balance querier.");
  }

  const query = sdk.getEncryptedBalanceQuerierFunction({ client });
  // The SDK expects an array of mints and returns a Map<Address, Result>.
  const result = await query([USDC_MINT]);
  return result instanceof Map ? result.get(USDC_MINT) : result?.[USDC_MINT];
}
