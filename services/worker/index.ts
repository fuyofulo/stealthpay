import "../runtime/load-env";
import { prisma } from "../../packages/core/lib/prisma";
import { expireStalePaymentState, reconcilePendingIndexedDeposits } from "../../packages/core/lib/reconciliation";
import { verifySubmittedPaymentAttempts } from "../../packages/core/lib/submitted-attempt-verifier";
import { deliverWebhook, updateDeliveryAfterAttempt } from "../../packages/core/lib/webhooks";

const DEFAULT_INTERVAL_MS = 30_000;
const DEFAULT_BATCH_SIZE = 25;
const INTERVAL_MS = Number(process.env.WORKER_POLL_INTERVAL_MS ?? DEFAULT_INTERVAL_MS);
const BATCH_SIZE = Number(process.env.WORKER_BATCH_SIZE ?? DEFAULT_BATCH_SIZE);
const RUN_ONCE = process.env.WORKER_RUN_ONCE === "1";

async function processWebhookRetries() {
  const deliveries = await prisma.webhookDelivery.findMany({
    where: {
      deliveredAt: null,
      attempts: { lt: 5 },
      OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: new Date() } }]
    },
    include: {
      event: true,
      merchant: true
    },
    orderBy: { createdAt: "asc" },
    take: BATCH_SIZE
  });

  for (const delivery of deliveries) {
    const attempts = delivery.attempts + 1;

    try {
      const result = await deliverWebhook({
        url: delivery.url,
        secret: delivery.merchant.webhookSecret,
        payload: delivery.event.payload
      });

      await updateDeliveryAfterAttempt({
        deliveryId: delivery.id,
        attempts,
        result: {
          ok: result.statusCode >= 200 && result.statusCode < 300,
          statusCode: result.statusCode,
          responseBody: result.responseBody
        }
      });
    } catch (error) {
      await updateDeliveryAfterAttempt({
        deliveryId: delivery.id,
        attempts,
        result: {
          ok: false,
          responseBody: error instanceof Error ? error.message : "Webhook retry failed."
        }
      });
    }
  }

  return deliveries.length;
}

async function tick() {
  try {
    const expiry = await expireStalePaymentState();
    if (!expiry.skipped && (expiry.sessionsExpired > 0 || expiry.linksExpired > 0)) {
      console.log(`Expired ${expiry.sessionsExpired} session(s) and ${expiry.linksExpired} link(s).`);
    }

    const reconciled = await reconcilePendingIndexedDeposits();
    if (!reconciled.skipped && reconciled.processed > 0) {
      console.log(`Reconciled ${reconciled.processed} indexed deposit(s).`);
    }

    const verified = await verifySubmittedPaymentAttempts(prisma, BATCH_SIZE);
    if (!verified.skipped && (verified.processed > 0 || verified.reconciled > 0)) {
      console.log(`Verified ${verified.processed} submitted signature(s), reconciled ${verified.reconciled}.`);
    }

    const processed = await processWebhookRetries();
    if (processed > 0) {
      console.log(`Processed ${processed} webhook deliver${processed === 1 ? "y" : "ies"}.`);
    }
  } catch (error) {
    console.error("Worker tick failed:", error);
  }
}

async function main() {
  console.log("Stealthpay worker started.");
  await tick();

  if (RUN_ONCE) {
    await prisma.$disconnect();
    return;
  }

  setInterval(() => {
    void tick();
  }, INTERVAL_MS);
}

void main();
