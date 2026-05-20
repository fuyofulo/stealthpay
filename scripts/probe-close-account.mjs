// Probe whether the deployed Umbra program has a CloseEncryptedUserAccount
// instruction even though the published SDK doesn't expose one.
//
// Strategy: Anchor identifies instructions by sha256("global:<snake_case_name>")
// truncated to 8 bytes. For every plausible name, build a minimal versioned
// transaction with that discriminator and simulate it. If the program logs
// `Instruction: <Something>` we know that discriminator is recognized; if it
// returns `InstructionFallbackNotFound (101)` it isn't.

import { createHash } from "node:crypto";
import { Connection, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";

const RPC = process.env.MAINNET_RPC ?? "https://solana-mainnet.g.alchemy.com/v2/PIc1wmnH_QhOEwH3vtddMUwcYluAEHMU";
const PROGRAM_ID = "UMBRAD2ishebJTcgCLkTkNUx1v3GyoAgpTRPeWoLykh";
const FEE_PAYER = "2drQc1Qz5RsB9QoKPCsTVqNCuPJtgbNGyF6XzQetnV3A"; // any active mainnet account
const SYSTEM_PROGRAM = "11111111111111111111111111111111";

function anchorDiscriminator(name) {
  return Buffer.from(createHash("sha256").update(`global:${name}`).digest()).subarray(0, 8);
}

const NAMES_TO_PROBE = [
  "close_encrypted_user_account",
  "close_encrypted_user_account_v1",
  "close_encrypted_user_account_v11",
  "close_user_account",
  "close_user_account_v11",
  "close_user",
  "close_user_v11",
  "close_account",
  "delete_encrypted_user_account",
  "delete_user_account",
  "unregister_user",
  "unregister_encrypted_user_account",
  "close_encrypted_user_token_account",
  "close_encrypted_token_account",
  // Sanity: an instruction we already know exists, to confirm methodology
  "initialise_encrypted_user_account"
];

const conn = new Connection(RPC, "confirmed");
const programId = new PublicKey(PROGRAM_ID);
const feePayer = new PublicKey(FEE_PAYER);
const systemProgram = new PublicKey(SYSTEM_PROGRAM);

for (const name of NAMES_TO_PROBE) {
  const discriminator = anchorDiscriminator(name);
  // Pad with enough zero bytes so accidental short-buffer aborts don't trip us.
  const data = Buffer.concat([discriminator, Buffer.alloc(256, 0)]);

  const latestBlockhash = await conn.getLatestBlockhash("confirmed");
  // Pass a generous set of plausible account roles — extra accounts won't make
  // a real Close instruction recognize, but they'll let it get past account-
  // count checks for whichever signature it expects.
  const ix = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: feePayer, isSigner: true, isWritable: true },  // potential authority / rent recipient
      { pubkey: feePayer, isSigner: false, isWritable: true }, // PDA placeholder
      { pubkey: systemProgram, isSigner: false, isWritable: false }
    ],
    data
  });
  const msg = new TransactionMessage({
    payerKey: feePayer,
    recentBlockhash: latestBlockhash.blockhash,
    instructions: [ix]
  }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  const sim = await conn.simulateTransaction(tx, {
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: "confirmed"
  });
  const logs = sim.value.logs ?? [];
  const fallback = logs.some((l) => l.includes("InstructionFallbackNotFound"));
  const programInstructionLog = logs.find((l) => l.includes("Program log: Instruction:"));

  console.log(`\n=== ${name} ===`);
  console.log(`  discriminator: [${Array.from(discriminator).join(",")}]`);
  console.log(`  err:           ${JSON.stringify(sim.value.err)}`);
  console.log(`  recognized:    ${!fallback}`);
  if (programInstructionLog) console.log(`  ${programInstructionLog.trim()}`);
  // Print first failure log so we can see WHY it failed if recognized.
  const errorLog = logs.find((l) => l.includes("AnchorError") || l.includes("Error Code"));
  if (errorLog) console.log(`  failure:       ${errorLog.trim()}`);
}
