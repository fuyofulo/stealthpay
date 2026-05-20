import { notFound } from "next/navigation";
import { PayForm } from "@/components/PayForm";
import { decodeCreatorPage } from "@/lib/page-codec";
import { getCreatorPage } from "@/lib/page-storage";
import { prisma } from "@/lib/prisma";
import { USDC_SYMBOL } from "@/lib/solana";
import { formatUsdcFromBaseUnits } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function PublicPaymentPage({
  params,
  searchParams
}: {
  params: { slug: string };
  searchParams: { page?: string };
}) {
  const encodedPage = searchParams.page ? decodeCreatorPage(searchParams.page) : null;
  const paymentLink = encodedPage
    ? null
    : await prisma.paymentLink.findUnique({
        where: { slug: params.slug },
        include: { merchant: true }
      });
  const now = new Date();

  if (paymentLink) {
    const isExpired = paymentLink.expiresAt ? paymentLink.expiresAt <= now : false;
    const isPayableStatus = paymentLink.status === "active" || paymentLink.status === "pending";
    const isLinkFull =
      paymentLink.maxSuccessfulPayments !== null &&
      paymentLink.successfulPaymentCount >= paymentLink.maxSuccessfulPayments;
    const isPayable = isPayableStatus && !isExpired && !isLinkFull;
    const unavailableDescription = isExpired
      ? "This payment link has expired."
      : isLinkFull
        ? "This payment link has already been paid."
        : `This payment link is ${paymentLink.status}.`;

    if (!isPayable) {
      return (
        <PaymentLinkUnavailable
          title="Payment link is not available"
          description={unavailableDescription}
        />
      );
    }

    const amountLabel = paymentLink.amount
      ? formatUsdcFromBaseUnits(paymentLink.amount.toString())
      : `Private ${USDC_SYMBOL} payment`;
    const page = {
      slug: paymentLink.slug,
      display_name: paymentLink.merchant.label ?? "Stealthpay merchant",
      description:
        paymentLink.label ??
        paymentLink.customerLabel ??
        `Send ${amountLabel} through Umbra without exposing the recipient on chain.`,
      suggested_amounts: paymentLink.amount
        ? [Number(paymentLink.amount.toString()) / 1_000_000]
        : [5, 10, 25],
      owner_pubkey: paymentLink.merchant.walletPubkey,
      created_at: paymentLink.createdAt.toISOString()
    };

    return (
      <main className="container py-8 md:py-12">
        <div className="mb-8 max-w-2xl space-y-3">
          <p className="text-sm font-medium text-muted-foreground">
            Private {USDC_SYMBOL} payment link
          </p>
          <h1 className="text-3xl font-semibold tracking-normal">{page.display_name}</h1>
          {page.description ? (
            <p className="leading-7 text-muted-foreground">{page.description}</p>
          ) : null}
        </div>
        <PayForm
          page={page}
          linkIdHex={paymentLink.linkIdHex}
          fixedAmountBaseUnits={paymentLink.amount?.toString() ?? null}
        />
      </main>
    );
  }

  const storedPage = encodedPage ?? (await getCreatorPage(params.slug));

  if (!storedPage) {
    notFound();
  }

  return (
    <main className="container py-8 md:py-12">
      <div className="mb-8 max-w-2xl space-y-3">
        <p className="text-sm font-medium text-muted-foreground">Private {USDC_SYMBOL} payment page</p>
        <h1 className="text-3xl font-semibold tracking-normal">{storedPage.display_name}</h1>
        {storedPage.description ? (
          <p className="leading-7 text-muted-foreground">{storedPage.description}</p>
        ) : null}
      </div>
      <PayForm page={storedPage} />
    </main>
  );
}

function PaymentLinkUnavailable({
  title,
  description
}: {
  title: string;
  description: string;
}) {
  return (
    <main className="container flex min-h-[60vh] items-center py-12">
      <div className="max-w-lg space-y-4">
        <p className="text-sm font-medium text-muted-foreground">Stealthpay</p>
        <h1 className="text-3xl font-semibold tracking-normal">{title}</h1>
        <p className="leading-7 text-muted-foreground">{description}</p>
      </div>
    </main>
  );
}
