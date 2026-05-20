// Test the receiver-claimable path on mainnet using the existing wallet as both
// sender and receiver. This validates the SDK code path the actual app uses
// (different from the self-claimable variant we already tested).
//
// Plan:
//   1. Send 0.02 USDC via getPublicBalanceToReceiverClaimableUtxoCreatorFunction
//      with destinationAddress = own address
//   2. Scan inbox — should show up in publicReceived
//   3. Claim via getReceiverClaimableUtxoToEncryptedBalanceClaimerFunction
//   4. Confirm encrypted balance increased

import fs from "node:fs";
import { Connection, PublicKey } from "@solana/web3.js";

const KEY_PATH = "/tmp/umbra-mainnet-test-key.json";
const MAINNET_RPC = process.env.MAINNET_RPC ?? "https://solana-mainnet.g.alchemy.com/v2/PIc1wmnH_QhOEwH3vtddMUwcYluAEHMU";
const MAINNET_WS = process.env.MAINNET_WS ?? "wss://api.mainnet-beta.solana.com";
const INDEXER = "https://utxo-indexer.api.umbraprivacy.com";
const RELAYER = "https://relayer.api.umbraprivacy.com";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const DEPOSIT_AMOUNT = 20_000n; // 0.02 USDC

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
  logSection("Loading keypair + checking starting balance");
  const raw = JSON.parse(fs.readFileSync(KEY_PATH, "utf8"));
  const secretKey = new Uint8Array(raw.secretKey);
  console.log("Pubkey:", raw.publicKey);

  const conn = new Connection(MAINNET_RPC, "confirmed");
  const wallet = new PublicKey(raw.publicKey);
  const sol = await conn.getBalance(wallet);
  console.log("SOL:", sol / 1e9);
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

  logSection("Pre-deposit scan");
  const scan = sdk.getClaimableUtxoScannerFunction({ client });
  const preScan = await scan(0n, 0n);
  console.log(`Before: publicSelfBurnable=${preScan?.publicSelfBurnable?.length ?? 0}, publicReceived=${preScan?.publicReceived?.length ?? 0}, selfBurnable=${preScan?.selfBurnable?.length ?? 0}, received=${preScan?.received?.length ?? 0}`);

  logSection("Sending 0.02 USDC via RECEIVER-claimable path (self as receiver)");
  const utxoProver = zk.getCreateReceiverClaimableUtxoFromPublicBalanceProver();
  const createUtxo = sdk.getPublicBalanceToReceiverClaimableUtxoCreatorFunction(
    { client },
    {
      zkProver: utxoProver,
      hooks: {
        closeProofAccount: {
          pre: () => console.log("[utxo] closeProofAccount pre"),
          post: (_tx, sig) => console.log("[utxo] closeProofAccount sig:", sig)
        },
        createProofAccount: {
          pre: () => console.log("[utxo] createProofAccount pre"),
          post: (_tx, sig) => console.log("[utxo] createProofAccount sig:", sig)
        },
        createUtxo: {
          pre: () => console.log("[utxo] createUtxo pre"),
          post: (_tx, sig) => console.log("[utxo] createUtxo sig:", sig)
        }
      }
    }
  );
  const depositResult = await createUtxo({
    amount: DEPOSIT_AMOUNT,
    destinationAddress: signer.address,
    mint: USDC_MINT
  });
  console.log("Deposit result:", JSON.stringify(depositResult, jsonReplacer, 2));

  logSection("Post-deposit scan");
  let utxos = null;
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const postScan = await scan(0n, 0n);
    console.log(`Attempt ${i + 1}: publicReceived=${postScan?.publicReceived?.length ?? 0}`);
    if (postScan?.publicReceived?.length) {
      utxos = postScan.publicReceived;
      break;
    }
  }
  if (!utxos?.length) {
    throw new Error("Receiver-claimable UTXO never appeared in publicReceived.");
  }
  console.log("First publicReceived UTXO:", JSON.stringify(utxos[0], jsonReplacer, 2));

  logSection("Claiming receiver-claimable UTXO into encrypted balance");
  const balanceQuerier = sdk.getEncryptedBalanceQuerierFunction({ client });
  const beforeBal = await balanceQuerier([USDC_MINT]);
  const beforeEntry = beforeBal instanceof Map ? beforeBal.get(USDC_MINT) : beforeBal?.[USDC_MINT];
  console.log("Encrypted balance before:", JSON.stringify(beforeEntry, jsonReplacer));

  const claimZk = zk.getClaimReceiverClaimableUtxoIntoEncryptedBalanceProver();
  const relayer = sdk.getUmbraRelayer({ apiEndpoint: RELAYER });
  const claim = sdk.getReceiverClaimableUtxoToEncryptedBalanceClaimerFunction(
    { client },
    {
      zkProver: claimZk,
      relayer,
      fetchBatchMerkleProof: client.fetchBatchMerkleProof,
      onProgress: (event) => console.log("[claim progress]", JSON.stringify(event, jsonReplacer))
    }
  );
  const claimResult = await claim(utxos);
  console.log("Claim result:", JSON.stringify(claimResult, jsonReplacer, 2));

  logSection("Post-claim encrypted balance");
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const bal = await balanceQuerier([USDC_MINT]);
    const entry = bal instanceof Map ? bal.get(USDC_MINT) : bal?.[USDC_MINT];
    console.log(`Attempt ${i + 1}:`, JSON.stringify(entry, jsonReplacer));
    if (entry?.balance && BigInt(entry.balance) > BigInt(beforeEntry?.balance ?? 0n)) {
      break;
    }
  }

  logSection("Final wallet state");
  const finalSol = await conn.getBalance(wallet);
  console.log("SOL:", finalSol / 1e9, `(Δ ${((finalSol - sol) / 1e9).toFixed(9)} SOL)`);
  const finalTokens = await conn.getParsedTokenAccountsByOwner(wallet, {
    programId: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")
  });
  for (const t of finalTokens.value) {
    console.log(`  Token ATA ${t.pubkey.toBase58().slice(0, 8)}...: ${t.account.data.parsed.info.tokenAmount.uiAmountString}`);
  }
}

main().catch((err) => {
  console.error("\n=== TEST FAILED ===");
  dumpError(err);
  console.error("\nStack:", err?.stack);
  process.exit(1);
});
