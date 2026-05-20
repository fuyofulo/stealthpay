import { Connection } from "@solana/web3.js";
import { prisma } from "./prisma";
import { reconcileIndexedDeposit } from "./reconciliation";
import { SOLANA_RPC_URL, UMBRA_PROGRAM_ID, USDC_MINT } from "./solana";

type PrismaLike = typeof prisma & Record<string, any>;

type VerificationResult = {
  processed: number;
  reconciled: number;
  skipped: boolean;
};

const UMBRA_DEPOSIT_INSTRUCTION = "DepositIntoStealthPoolFromPublicBalance";
const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_INDEX = new Map(BASE58_ALPHABET.split("").map((char, index) => [char, index]));

function delegate(client: PrismaLike, name: string) {
  const value = client[name];
  return value && typeof value === "object" ? value : null;
}

function toArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function pubkeyString(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof (value as any).toBase58 === "function") return (value as any).toBase58();
  if (typeof (value as any).toString === "function") return (value as any).toString();
  return null;
}

function base58ToBytes(value: string): Uint8Array | null {
  if (!value) return null;

  const bytes = [0];
  for (const char of value) {
    const carryStart = BASE58_INDEX.get(char);
    if (carryStart === undefined) return null;

    let carry = carryStart;
    for (let i = 0; i < bytes.length; i += 1) {
      const next = bytes[i] * 58 + carry;
      bytes[i] = next & 0xff;
      carry = next >> 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }

  for (const char of value) {
    if (char !== "1") break;
    bytes.push(0);
  }

  return Uint8Array.from(bytes.reverse());
}

function normalizeInstructionData(value: unknown): Uint8Array | null {
  if (!value) return null;
  if (value instanceof Uint8Array) return value;
  if (Buffer.isBuffer(value)) return new Uint8Array(value);
  if (Array.isArray(value) && value.every((entry) => typeof entry === "number")) {
    return Uint8Array.from(value);
  }
  if (typeof value === "string") {
    return base58ToBytes(value) ?? Uint8Array.from(Buffer.from(value, "base64"));
  }
  return null;
}

function bytesContainNeedle(haystack: Uint8Array, needle: Uint8Array) {
  if (needle.length === 0 || haystack.length < needle.length) return false;
  for (let index = 0; index <= haystack.length - needle.length; index += 1) {
    let matches = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[index + offset] !== needle[offset]) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

function referenceBytes(referencePubkey: string) {
  const bytes = base58ToBytes(referencePubkey);
  return bytes?.length === 32 ? bytes : null;
}

function tokenAmount(value: unknown) {
  const amount = (value as any)?.uiTokenAmount?.amount;
  if (typeof amount !== "string") return null;
  try {
    return BigInt(amount);
  } catch {
    return null;
  }
}

function extractAccountKeys(tx: any) {
  const message = tx?.transaction?.message;
  const staticKeys = toArray(message?.staticAccountKeys ?? message?.accountKeys)
    .map(pubkeyString)
    .filter((value): value is string => Boolean(value));
  const loadedWritable = toArray(tx?.meta?.loadedAddresses?.writable)
    .map(pubkeyString)
    .filter((value): value is string => Boolean(value));
  const loadedReadonly = toArray(tx?.meta?.loadedAddresses?.readonly)
    .map(pubkeyString)
    .filter((value): value is string => Boolean(value));

  return [...staticKeys, ...loadedWritable, ...loadedReadonly];
}

function extractInstructions(tx: any) {
  const message = tx?.transaction?.message;
  const topLevel = toArray(message?.compiledInstructions ?? message?.instructions);
  const inner = toArray(tx?.meta?.innerInstructions).flatMap((set: any) => toArray(set?.instructions));
  return [...topLevel, ...inner];
}

function extractLargestMintDelta(tx: any, mint: string) {
  const preByIndex = new Map<number, bigint>();
  for (const balance of toArray(tx?.meta?.preTokenBalances)) {
    if ((balance as any)?.mint !== mint || typeof (balance as any)?.accountIndex !== "number") continue;
    const amount = tokenAmount(balance);
    if (amount !== null) preByIndex.set((balance as any).accountIndex, amount);
  }

  let best: bigint | null = null;
  for (const balance of toArray(tx?.meta?.postTokenBalances)) {
    if ((balance as any)?.mint !== mint || typeof (balance as any)?.accountIndex !== "number") continue;
    const after = tokenAmount(balance);
    if (after === null) continue;

    const before = preByIndex.get((balance as any).accountIndex) ?? 0n;
    const delta = after - before;
    const absoluteDelta = delta < 0n ? -delta : delta;
    if (absoluteDelta <= 0n) continue;
    if (best === null || absoluteDelta > best) best = absoluteDelta;
  }

  return best;
}

function transactionMentionsReference(tx: any, referencePubkey: string) {
  const accountKeys = extractAccountKeys(tx);
  if (accountKeys.includes(referencePubkey)) return true;

  const logs = toArray(tx?.meta?.logMessages).filter((entry): entry is string => typeof entry === "string");
  if (logs.some((log) => log.includes(referencePubkey))) return true;

  const rawReference = referenceBytes(referencePubkey);
  if (!rawReference) return false;

  return extractInstructions(tx).some((instruction: any) => {
    const data = normalizeInstructionData(instruction?.data);
    return data ? bytesContainNeedle(data, rawReference) : false;
  });
}

function isValidReferencedUmbraDeposit(tx: any, args: { referencePubkey: string; amount: string | null }) {
  if (!tx || tx.meta?.err) return null;

  const accountKeys = extractAccountKeys(tx);
  const logs = toArray(tx?.meta?.logMessages).filter((entry): entry is string => typeof entry === "string");
  const mentionsUmbra =
    accountKeys.includes(UMBRA_PROGRAM_ID) ||
    logs.some((log) => log.includes(UMBRA_PROGRAM_ID) || log.toLowerCase().includes("umbra"));
  if (!mentionsUmbra) return null;

  const hasDepositInstruction = logs.some((log) => log.includes(`Instruction: ${UMBRA_DEPOSIT_INSTRUCTION}`));
  if (!hasDepositInstruction) return null;

  if (!transactionMentionsReference(tx, args.referencePubkey)) return null;

  const amount = extractLargestMintDelta(tx, USDC_MINT);
  if (amount === null) return null;

  const expected = args.amount ? BigInt(args.amount) : null;
  if (expected !== null && amount < expected) return null;

  return {
    amountBaseUnits: amount.toString(),
    payerWallet: accountKeys[0] ?? null
  };
}

function signatureList(value: unknown) {
  return toArray(value)
    .map((entry) => (typeof entry === "string" ? entry : null))
    .filter((entry): entry is string => Boolean(entry));
}

export async function verifySubmittedPaymentAttempts(
  client: PrismaLike = prisma as PrismaLike,
  limit = 25
): Promise<VerificationResult> {
  const paymentSession = delegate(client, "paymentSession");
  if (!paymentSession) return { processed: 0, reconciled: 0, skipped: true };

  const sessions = await paymentSession.findMany({
    where: {
      status: { in: ["submitted", "indexed"] },
      indexedTxSig: null,
      expiresAt: { gt: new Date() }
    },
    include: {
      attempts: {
        orderBy: { createdAt: "desc" },
        take: 3
      }
    },
    orderBy: { updatedAt: "asc" },
    take: limit
  });

  if (sessions.length === 0) return { processed: 0, reconciled: 0, skipped: false };

  const connection = new Connection(SOLANA_RPC_URL, "confirmed");
  let processed = 0;
  let reconciled = 0;

  for (const session of sessions) {
    const signatures = Array.from(
      new Set<string>(session.attempts.flatMap((attempt: any) => signatureList(attempt.signatures)))
    );

    for (const signature of signatures) {
      processed += 1;
      const tx = await connection.getTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0
      });
      const verified = isValidReferencedUmbraDeposit(tx, {
        referencePubkey: session.referencePubkey,
        amount: session.amount?.toString() ?? null
      });
      if (!verified) continue;

      await reconcileIndexedDeposit(
        {
          referencePubkey: session.referencePubkey,
          signature,
          slot: tx?.slot ?? 0,
          blockTime: tx?.blockTime ?? null,
          payerWallet: verified.payerWallet,
          umbraProgramId: UMBRA_PROGRAM_ID,
          mint: USDC_MINT,
          amountBaseUnits: verified.amountBaseUnits,
          validationStatus: "matched",
          rawTransaction: {
            source: "submitted_signature_verifier",
            signature,
            slot: tx?.slot,
            referencePubkey: session.referencePubkey
          }
        },
        client
      );
      reconciled += 1;
      break;
    }
  }

  return { processed, reconciled, skipped: false };
}
