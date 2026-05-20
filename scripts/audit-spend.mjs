// Print every transaction the test wallet has signed, with fees and pre/post SOL deltas
// so we can attribute every lamport.

import { Connection, PublicKey } from "@solana/web3.js";

const WALLET = "5nAcYH7isg3DLRw7H8qZ92vamyV87ZNNp9NNri8Zj712";
const RPC = process.env.MAINNET_RPC ?? "https://api.mainnet-beta.solana.com";

const conn = new Connection(RPC, "confirmed");
const wallet = new PublicKey(WALLET);

const sigs = await conn.getSignaturesForAddress(wallet, { limit: 50 });
console.log(`Found ${sigs.length} signatures.\n`);

sigs.reverse();

let walletPaidFees = 0;
let walletRentNet = 0;
let walletPaidByOthers = 0;

for (const sigInfo of sigs) {
  // Throttle to avoid rate limits
  await new Promise((r) => setTimeout(r, 800));

  let tx = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      tx = await conn.getTransaction(sigInfo.signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0
      });
      break;
    } catch (e) {
      if (e.message?.includes("429")) {
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        continue;
      }
      throw e;
    }
  }
  if (!tx) continue;

  const allKeys = tx.transaction.message.getAccountKeys
    ? tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses }).keySegments().flat()
    : (tx.transaction.message.staticAccountKeys ?? []);
  const ourIdx = allKeys.findIndex((k) => k.equals(wallet));
  const feePayerIdx = 0;
  const weArePayer = ourIdx === feePayerIdx;

  const pre = tx.meta?.preBalances?.[ourIdx] ?? 0;
  const post = tx.meta?.postBalances?.[ourIdx] ?? 0;
  const delta = post - pre;
  const fee = tx.meta?.fee ?? 0;
  // delta = -fee*payerFlag + rent_net. If we are the payer, fee came out of our balance.
  const rentFlow = weArePayer ? (delta + fee) : delta;

  if (weArePayer) walletPaidFees += fee;
  else if (delta > 0) walletPaidByOthers += delta;
  walletRentNet += rentFlow;

  // Identify the umbra instructions in this tx
  const logs = tx.meta?.logMessages ?? [];
  const umbraInstructions = logs
    .filter((l) => l.startsWith("Program log: Instruction:"))
    .map((l) => l.replace("Program log: Instruction:", "").trim());

  console.log(`--- ${sigInfo.signature.slice(0, 16)}...${sigInfo.signature.slice(-6)} slot=${tx.slot} ---`);
  console.log(`  fee payer:   ${weArePayer ? "us" : allKeys[feePayerIdx].toBase58().slice(0, 8) + "..."}`);
  console.log(`  fee:         ${fee.toString().padStart(10)} lamports (${(fee / 1e9).toFixed(9)} SOL)${weArePayer ? "" : "  [not paid by us]"}`);
  console.log(`  wallet Δ:    ${delta.toString().padStart(10)} lamports (${(delta / 1e9).toFixed(9)} SOL)`);
  console.log(`  rent flow:   ${rentFlow.toString().padStart(10)} lamports  ${rentFlow < 0 ? "(wallet → PDA rent)" : rentFlow > 0 ? "(rent back to wallet)" : ""}`);
  console.log(`  instructions: ${umbraInstructions.length ? umbraInstructions.join(", ") : "(none / not umbra)"}`);
  console.log();
}

console.log("==========================================");
console.log(`Signatures fetched:       ${sigs.length}`);
console.log(`Wallet paid in tx fees:   ${walletPaidFees} lamports (${(walletPaidFees / 1e9).toFixed(9)} SOL)`);
console.log(`Wallet rent (net):        ${walletRentNet} lamports (${(walletRentNet / 1e9).toFixed(9)} SOL)`);
console.log(`Wallet received from outside: ${walletPaidByOthers} lamports (${(walletPaidByOthers / 1e9).toFixed(9)} SOL)`);
