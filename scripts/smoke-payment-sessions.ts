import { randomBytes } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import { ulid } from "ulid";
import { generateApiKey } from "../packages/core/lib/api-keys";
import { prisma } from "../packages/core/lib/prisma";
import { handleApiRequest } from "../packages/core/server/api/router";

async function main() {
  const apiKey = generateApiKey();
  const merchant = await prisma.merchant.create({
    data: {
      id: ulid(),
      walletPubkey: Keypair.generate().publicKey.toBase58(),
      label: "Smoke merchant",
      apiKeyHash: apiKey.hash,
      webhookSecret: "whsec_smoke"
    }
  });

  try {
    const link = await prisma.paymentLink.create({
      data: {
        id: ulid(),
        merchantId: merchant.id,
        linkIdHex: randomBytes(32).toString("hex"),
        slug: `smoke-${Date.now()}`,
        amount: "100000",
        maxSuccessfulPayments: 1,
        expiresAt: new Date(Date.now() + 3_600_000)
      }
    });

    const createResponse = await handleApiRequest(
      new Request("http://127.0.0.1:4000/v1/payment-sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug: link.slug, amount: "100000" })
      })
    );
    const createBody = (await createResponse.json()) as {
      paymentSession?: { id: string; status: string; reference_pubkey: string };
      paymentRequest?: { protocol?: { reference_pubkey?: string } };
      error?: string;
    };

    console.log(
      "create session",
      createResponse.status,
      createBody.paymentSession?.status,
      createBody.paymentRequest?.protocol?.reference_pubkey ? "reference-ok" : "reference-missing",
      createBody.error ?? ""
    );

    if (!createResponse.ok || !createBody.paymentSession) {
      throw new Error(createBody.error ?? "Payment session create smoke failed.");
    }

    const attemptResponse = await handleApiRequest(
      new Request(
        `http://127.0.0.1:4000/v1/payment-sessions/${createBody.paymentSession.id}/attempts`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            payer_wallet: Keypair.generate().publicKey.toBase58(),
            signatures: ["smoke_signature"],
            amount: "100000"
          })
        }
      )
    );
    const attemptBody = (await attemptResponse.json()) as {
      paymentSession?: { status: string };
      error?: string;
    };

    console.log(
      "attempt",
      attemptResponse.status,
      attemptBody.paymentSession?.status,
      attemptBody.error ?? ""
    );

    if (!attemptResponse.ok || attemptBody.paymentSession?.status !== "submitted") {
      throw new Error(attemptBody.error ?? "Payment attempt smoke failed.");
    }

    const activeResponse = await handleApiRequest(
      new Request("http://127.0.0.1:4000/internal/indexer/active-references")
    );
    const activeBody = (await activeResponse.json()) as {
      references?: Array<{ reference_pubkey: string }>;
      error?: string;
    };
    const hasReference = activeBody.references?.some(
      (reference) => reference.reference_pubkey === createBody.paymentSession?.reference_pubkey
    );

    console.log(
      "active references",
      activeResponse.status,
      hasReference ? "session-reference-ok" : "session-reference-missing",
      activeBody.error ?? ""
    );

    if (!activeResponse.ok || !hasReference) {
      throw new Error(activeBody.error ?? "Active reference smoke failed.");
    }

    const ingestResponse = await handleApiRequest(
      new Request("http://127.0.0.1:4000/internal/indexer/umbra-deposits", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reference_pubkey: createBody.paymentSession.reference_pubkey,
          signature: "smoke_indexed_signature",
          slot: "1",
          block_time: new Date().toISOString(),
          payer_wallet: Keypair.generate().publicKey.toBase58(),
          umbra_program_id: "UMBRAD2ishebJTcgCLkTkNUx1v3GyoAgpTRPeWoLykh",
          mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
          amount_base_units: "100000",
          validation_status: "matched",
          raw_transaction: { source: "smoke" }
        })
      })
    );
    const ingestBody = (await ingestResponse.json()) as { status?: string; error?: string };

    console.log("ingest deposit", ingestResponse.status, ingestBody.status, ingestBody.error ?? "");

    if (!ingestResponse.ok || ingestBody.status !== "succeeded") {
      throw new Error(ingestBody.error ?? "Indexer ingest smoke failed.");
    }
  } finally {
    await prisma.merchant.delete({ where: { id: merchant.id } });
    await prisma.$disconnect();
  }
}

void main();
