// Direct SDK test of the Umbra mainnet flow against a funded throwaway wallet.
// Goal: confirm that CreatePublicStealthPoolDepositInputBuffer lands on mainnet
// before we touch any app code.
//
// Run from project root: node scripts/test-mainnet-flow.mjs

import fs from "node:fs";
import { Connection, PublicKey } from "@solana/web3.js";

const KEY_PATH = "/tmp/umbra-mainnet-test-key.json";
const MAINNET_RPC = process.env.MAINNET_RPC ?? "https://api.mainnet-beta.solana.com";
const MAINNET_WS = process.env.MAINNET_WS ?? "wss://api.mainnet-beta.solana.com";
const INDEXER = "https://utxo-indexer.api.umbraprivacy.com";
const RELAYER = "https://relayer.api.umbraprivacy.com";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const DEPOSIT_AMOUNT = 50_000n; // 0.05 USDC

function logSection(name) {
  console.log(`\n========== ${name} ==========`);
}

async function main() {
  logSection("Loading keypair");
  const raw = JSON.parse(fs.readFileSync(KEY_PATH, "utf8"));
  const secretKey = new Uint8Array(raw.secretKey);
  console.log("Pubkey:", raw.publicKey);

  const conn = new Connection(MAINNET_RPC, "confirmed");
  const sol = await conn.getBalance(new PublicKey(raw.publicKey));
  console.log("SOL balance:", sol / 1e9);

  logSection("Importing SDK + prover");
  const sdk = await import("@umbra-privacy/sdk");
  const zk = await import("@umbra-privacy/web-zk-prover");
  console.log("SDK keys:", Object.keys(sdk).length, "zk keys:", Object.keys(zk).length);

  // The first 32 bytes are the ed25519 private key; the SDK helper accepts
  // either 32 or 64 byte inputs depending on version.
  logSection("Creating signer");
  let signer;
  try {
    signer = await sdk.createSignerFromPrivateKeyBytes(secretKey.slice(0, 32));
  } catch (err) {
    console.log("32-byte signer failed:", err.message);
    signer = await sdk.createSignerFromPrivateKeyBytes(secretKey);
  }
  console.log("Signer address:", signer.address);
  if (signer.address !== raw.publicKey) {
    throw new Error(`Signer pubkey mismatch: ${signer.address} vs ${raw.publicKey}`);
  }

  logSection("Initializing Umbra client (mainnet)");
  const client = await sdk.getUmbraClient({
    signer,
    network: "mainnet",
    rpcUrl: MAINNET_RPC,
    rpcSubscriptionsUrl: MAINNET_WS,
    indexerApiEndpoint: INDEXER,
    deferMasterSeedSignature: true
  });
  console.log("Client created.");
  console.log("Program ID:", client.networkConfig?.programId);

  logSection("Checking Umbra registration status");
  const querier = sdk.getUserAccountQuerierFunction({ client });
  let status = await querier(signer.address);
  console.log("Registration status:", JSON.stringify(status, (_k, v) =>
    typeof v === "bigint" ? v.toString() + "n" : v, 2));

  if (status?.state !== "exists" ||
      !status.data?.isUserAccountX25519KeyRegistered ||
      !status.data?.isUserCommitmentRegistered ||
      !status.data?.isActiveForAnonymousUsage) {
    logSection("Registering wallet with Umbra");
    const regProver = zk.getUserRegistrationProver();
    const register = sdk.getUserRegistrationFunction({ client }, { zkProver: regProver });
    const result = await register({
      confidential: true,
      anonymous: true,
      callbacks: {
        userAccountInitialisation: {
          pre: () => console.log("[reg] userAccountInitialisation pre"),
          post: () => console.log("[reg] userAccountInitialisation post")
        },
        registerX25519PublicKey: {
          pre: () => console.log("[reg] registerX25519PublicKey pre"),
          post: () => console.log("[reg] registerX25519PublicKey post")
        },
        registerUserForAnonymousUsage: {
          pre: () => console.log("[reg] registerUserForAnonymousUsage pre"),
          post: () => console.log("[reg] registerUserForAnonymousUsage post")
        }
      }
    });
    console.log("Registration result:", JSON.stringify(result, (_k, v) =>
      typeof v === "bigint" ? v.toString() + "n" : v, 2));

    // Wait for indexer to catch up
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      status = await querier(signer.address);
      console.log(`Re-check ${i + 1}:`, status?.state, status?.data?.isActiveForAnonymousUsage);
      if (status?.state === "exists" &&
          status.data?.isUserAccountX25519KeyRegistered &&
          status.data?.isUserCommitmentRegistered &&
          status.data?.isActiveForAnonymousUsage) {
        break;
      }
    }
  } else {
    console.log("Already registered. Skipping.");
  }

  logSection("Calling getPublicBalanceToSelfClaimableUtxoCreatorFunction");
  console.log("THIS IS THE PATH THAT FAILS ON DEVNET.");
  console.log("Amount:", DEPOSIT_AMOUNT.toString(), "base units (0.05 USDC)");

  const utxoProver = zk.getCreateSelfClaimableUtxoFromPublicBalanceProver();
  const createUtxo = sdk.getPublicBalanceToSelfClaimableUtxoCreatorFunction(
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

  const result = await createUtxo({
    amount: DEPOSIT_AMOUNT,
    destinationAddress: signer.address,
    mint: USDC_MINT
  });

  logSection("SUCCESS — UTXO created on mainnet");
  console.log("Result:", JSON.stringify(result, (_k, v) =>
    typeof v === "bigint" ? v.toString() + "n" : v, 2));

  logSection("Scanning claimable UTXOs");
  const scan = sdk.getClaimableUtxoScannerFunction({ client });
  const scanResult = await scan(0n, 0n);
  console.log("Scan result keys:", Object.keys(scanResult ?? {}));
  console.log("Received count:", scanResult?.received?.length ?? 0);
  if (scanResult?.received?.length) {
    console.log("First UTXO:", JSON.stringify(scanResult.received[0], (_k, v) =>
      typeof v === "bigint" ? v.toString() + "n" : v, 2));
  }
}

function dumpError(err, depth = 0) {
  if (!err) return;
  const pad = "  ".repeat(depth);
  console.error(`${pad}name: ${err.name}`);
  console.error(`${pad}message: ${err.message}`);
  console.error(`${pad}stage: ${err.stage}`);
  console.error(`${pad}code: ${err.code}`);
  for (const key of ["logs", "simulationLogs", "data", "context", "details", "value"]) {
    if (err[key] !== undefined) {
      const v = err[key];
      if (Array.isArray(v)) {
        console.error(`${pad}${key}: array(${v.length})`);
        v.forEach((line) => console.error(`${pad}  ${typeof line === "string" ? line : JSON.stringify(line)}`));
      } else {
        console.error(`${pad}${key}: ${JSON.stringify(v, (_k, x) => typeof x === "bigint" ? x.toString() + "n" : x)}`);
      }
    }
  }
  if (err.cause) {
    console.error(`${pad}--- cause ---`);
    dumpError(err.cause, depth + 1);
  }
}

main().catch((err) => {
  console.error("\n=== TEST FAILED ===");
  dumpError(err);
  console.error("\nStack:", err?.stack);
  process.exit(1);
});
