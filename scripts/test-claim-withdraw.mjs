// Test the full claim + withdraw round trip on mainnet using the funded test wallet.
//
// We have 1 self-claimable UTXO of 0.05 USDC (from the prior deposit test).
// Plan:
//   1. Scan the inbox (should find 1 UTXO)
//   2. Claim it into the encrypted balance (uses Arcium MPC, similar shape to registration)
//   3. Query encrypted balance (should show ~0.05 USDC ish, minus protocol fee)
//   4. Withdraw 0.04 USDC from encrypted balance back to public balance
//   5. Confirm USDC returned to the wallet's ATA

import fs from "node:fs";
import { Connection, PublicKey } from "@solana/web3.js";

const KEY_PATH = "/tmp/umbra-mainnet-test-key.json";
const MAINNET_RPC = process.env.MAINNET_RPC ?? "https://solana-mainnet.g.alchemy.com/v2/PIc1wmnH_QhOEwH3vtddMUwcYluAEHMU";
// Alchemy WSS rejects accountSubscribe on the free tier path we have; the public mainnet WSS supports it.
const MAINNET_WS = process.env.MAINNET_WS ?? "wss://api.mainnet-beta.solana.com";
const INDEXER = "https://utxo-indexer.api.umbraprivacy.com";
const RELAYER = "https://relayer.api.umbraprivacy.com";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const WITHDRAW_AMOUNT = 40_000n; // 0.04 USDC

function jsonReplacer(_k, v) {
  if (typeof v === "bigint") return v.toString() + "n";
  if (v instanceof Uint8Array) return `<Uint8Array:${v.length}>`;
  if (v instanceof Map) return Object.fromEntries(v.entries());
  return v;
}

function logSection(name) {
  console.log(`\n========== ${name} ==========`);
}

function dumpError(err, depth = 0) {
  if (!err) return;
  const pad = "  ".repeat(depth);
  console.error(`${pad}name: ${err.name}`);
  console.error(`${pad}message: ${err.message}`);
  console.error(`${pad}stage: ${err.stage}`);
  console.error(`${pad}code: ${err.code}`);
  for (const key of ["logs", "simulationLogs", "data", "context"]) {
    if (err[key] !== undefined) {
      const v = err[key];
      if (Array.isArray(v)) {
        console.error(`${pad}${key}: array(${v.length})`);
        v.forEach((line) => console.error(`${pad}  ${typeof line === "string" ? line : JSON.stringify(line, jsonReplacer)}`));
      } else {
        console.error(`${pad}${key}: ${JSON.stringify(v, jsonReplacer)}`);
      }
    }
  }
  if (err.cause) {
    console.error(`${pad}--- cause ---`);
    dumpError(err.cause, depth + 1);
  }
}

async function main() {
  logSection("Loading keypair");
  const raw = JSON.parse(fs.readFileSync(KEY_PATH, "utf8"));
  const secretKey = new Uint8Array(raw.secretKey);
  console.log("Pubkey:", raw.publicKey);

  const conn = new Connection(MAINNET_RPC, "confirmed");
  const wallet = new PublicKey(raw.publicKey);
  const sol = await conn.getBalance(wallet);
  console.log("SOL balance:", sol / 1e9);
  const tokens = await conn.getParsedTokenAccountsByOwner(wallet, {
    programId: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")
  });
  for (const t of tokens.value) {
    console.log(`  Token ATA ${t.pubkey.toBase58().slice(0, 8)}...: ${t.account.data.parsed.info.tokenAmount.uiAmountString} of ${t.account.data.parsed.info.mint.slice(0, 8)}...`);
  }

  logSection("Initializing SDK + client");
  const sdk = await import("@umbra-privacy/sdk");
  const zk = await import("@umbra-privacy/web-zk-prover");
  const signer = await sdk.createSignerFromPrivateKeyBytes(secretKey);
  const client = await sdk.getUmbraClient({
    signer,
    network: "mainnet",
    rpcUrl: MAINNET_RPC,
    rpcSubscriptionsUrl: MAINNET_WS,
    indexerApiEndpoint: INDEXER,
    deferMasterSeedSignature: true
  });

  logSection("Scanning claimable UTXOs");
  const scan = sdk.getClaimableUtxoScannerFunction({ client });
  const scanResult = await scan(0n, 0n);
  console.log("Scan keys:", Object.keys(scanResult ?? {}));
  const selfBurnable = scanResult?.selfBurnable ?? [];
  const publicSelfBurnable = scanResult?.publicSelfBurnable ?? [];
  const received = scanResult?.received ?? [];
  const publicReceived = scanResult?.publicReceived ?? [];
  console.log(`selfBurnable=${selfBurnable.length}, publicSelfBurnable=${publicSelfBurnable.length}, received=${received.length}, publicReceived=${publicReceived.length}`);
  const selfClaimableUtxos = [...selfBurnable, ...publicSelfBurnable];
  if (!selfClaimableUtxos.length) {
    throw new Error("No self-claimable UTXOs found.");
  }
  console.log("First self UTXO unlockerType:", selfClaimableUtxos[0].unlockerType, "amount:", selfClaimableUtxos[0].amount);

  logSection("Claiming self-claimable UTXO into encrypted balance");
  const claimZk = zk.getClaimSelfClaimableUtxoIntoEncryptedBalanceProver();
  const relayer = sdk.getUmbraRelayer({ apiEndpoint: RELAYER });
  const claim = sdk.getSelfClaimableUtxoToEncryptedBalanceClaimerFunction(
    { client },
    {
      zkProver: claimZk,
      relayer,
      fetchBatchMerkleProof: client.fetchBatchMerkleProof,
      callbacks: {
        pre: () => console.log("[claim] pre"),
        post: (_r, sig) => console.log("[claim] sig:", sig)
      }
    }
  );
  const claimResult = await claim(selfClaimableUtxos);
  console.log("Claim result:", JSON.stringify(claimResult, jsonReplacer, 2));

  logSection("Querying encrypted balance after claim");
  const q = sdk.getEncryptedBalanceQuerierFunction({ client });
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    try {
      const bal = await q([USDC_MINT]);
      console.log(`Attempt ${i + 1}:`, JSON.stringify(bal, jsonReplacer, 2));
      const entry = bal instanceof Map ? bal.get(USDC_MINT) : bal?.[USDC_MINT];
      if (entry && (entry.balance ?? entry.amount ?? 0n) > 0n) break;
    } catch (e) {
      console.log(`Attempt ${i + 1} error:`, e.message);
    }
  }

  logSection("Withdrawing 0.04 USDC from encrypted to public");
  const withdraw = sdk.getEncryptedBalanceToPublicBalanceDirectWithdrawerFunction({ client });
  const w = await withdraw(signer.address, USDC_MINT, WITHDRAW_AMOUNT);
  console.log("Withdraw result:", JSON.stringify(w, jsonReplacer, 2));

  logSection("Final wallet state");
  const finalSol = await conn.getBalance(wallet);
  console.log("SOL balance:", finalSol / 1e9);
  const finalTokens = await conn.getParsedTokenAccountsByOwner(wallet, {
    programId: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")
  });
  for (const t of finalTokens.value) {
    console.log(`  Token ATA ${t.pubkey.toBase58().slice(0, 8)}...: ${t.account.data.parsed.info.tokenAmount.uiAmountString} of ${t.account.data.parsed.info.mint.slice(0, 8)}...`);
  }
}

main().catch((err) => {
  console.error("\n=== TEST FAILED ===");
  dumpError(err);
  console.error("\nStack:", err?.stack);
  process.exit(1);
});
