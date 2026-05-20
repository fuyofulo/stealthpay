// Check whether the devnet Umbra program recognises the registration
// instructions our SDK builds. If they all return InstructionFallbackNotFound,
// devnet is still out-of-sync with the SDK and the only working path is mainnet.

import { createHash } from "node:crypto";
import { Connection, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";

const RPC = process.env.DEVNET_RPC ?? "https://devnet.helius-rpc.com/?api-key=3055cf82-d9a8-48d4-85e1-13589002ff08";
const PROGRAM_ID = "DSuKkyqGVGgo4QtPABfxKJKygUDACbUhirnuv63mEpAJ";
const FEE_PAYER = "3kbpT5EmRBjDZG5XcTYR4LmXb4EYf2AowfCVd55ePG5B";

function discriminator(name) {
  return Buffer.from(createHash("sha256").update(`global:${name}`).digest()).subarray(0, 8);
}

const NAMES = [
  "initialise_encrypted_user_account",
  "register_token_public_key",
  "register_user_for_anonymous_usage_v11",
  "create_public_stealth_pool_deposit_input_buffer",
  "deposit_into_stealth_pool_from_public_balance"
];

const conn = new Connection(RPC, "confirmed");
const programId = new PublicKey(PROGRAM_ID);
const feePayer = new PublicKey(FEE_PAYER);
const systemProgram = new PublicKey("11111111111111111111111111111111");

for (const name of NAMES) {
  const disc = discriminator(name);
  const data = Buffer.concat([disc, Buffer.alloc(512, 0)]);
  const latest = await conn.getLatestBlockhash("confirmed");
  const ix = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: feePayer, isSigner: true, isWritable: true },
      { pubkey: feePayer, isSigner: false, isWritable: true },
      { pubkey: systemProgram, isSigner: false, isWritable: false }
    ],
    data
  });
  const tx = new VersionedTransaction(
    new TransactionMessage({
      payerKey: feePayer,
      recentBlockhash: latest.blockhash,
      instructions: [ix]
    }).compileToV0Message()
  );
  const sim = await conn.simulateTransaction(tx, {
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: "confirmed"
  });
  const logs = sim.value.logs ?? [];
  const fallback = logs.some((l) => l.includes("InstructionFallbackNotFound"));
  const reachedInstruction = logs.some((l) => l.startsWith("Program log: Instruction:"));
  const matched = logs.find((l) => l.startsWith("Program log: Instruction:"));
  console.log(`\n=== ${name} ===`);
  console.log(`  recognized: ${!fallback ? "YES" : "no"}`);
  if (matched) console.log(`  ${matched}`);
  if (fallback) console.log(`  → devnet program does not have this instruction`);
}
