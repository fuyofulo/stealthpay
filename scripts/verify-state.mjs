// Re-check the test wallet's Umbra state after the deposit.
import fs from "node:fs";

const KEY_PATH = "/tmp/umbra-mainnet-test-key.json";
const MAINNET_RPC = "https://api.mainnet-beta.solana.com";
const MAINNET_WS = "wss://api.mainnet-beta.solana.com";
const INDEXER = "https://utxo-indexer.api.umbraprivacy.com";

const raw = JSON.parse(fs.readFileSync(KEY_PATH, "utf8"));
const secretKey = new Uint8Array(raw.secretKey);

const sdk = await import("@umbra-privacy/sdk");
const signer = await sdk.createSignerFromPrivateKeyBytes(secretKey);

const client = await sdk.getUmbraClient({
  signer,
  network: "mainnet",
  rpcUrl: MAINNET_RPC,
  rpcSubscriptionsUrl: MAINNET_WS,
  indexerApiEndpoint: INDEXER,
  deferMasterSeedSignature: true
});

const querier = sdk.getUserAccountQuerierFunction({ client });
const status = await querier(signer.address);
console.log("Registration:", JSON.stringify(status, (_k, v) => typeof v === "bigint" ? v.toString() + "n" : v, 2));

console.log("\nScanning for self-claimable UTXOs...");
const scan = sdk.getClaimableUtxoScannerFunction({ client });
const scanResult = await scan(0n, 0n);
console.log("Scan keys:", Object.keys(scanResult ?? {}));
console.log("Received:", scanResult?.received?.length ?? 0, "Self:", scanResult?.self?.length ?? 0);
console.log("Full scan:", JSON.stringify(scanResult, (_k, v) => typeof v === "bigint" ? v.toString() + "n" : v, 2));
