import { NextResponse } from "next/server";
import { listCreatorPages, storeCreatorPage } from "@/lib/page-storage";
import { verifySiwsProof } from "@/lib/siws-verify";
import type { SiwsProof } from "@/lib/siws";
import type { CreatorPage } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CreatePageBody = {
  page?: CreatorPage;
  siws?: SiwsProof;
};

function validatePage(body: Partial<CreatorPage>) {
  if (!body.display_name?.trim()) {
    return "Display name is required.";
  }

  if (!body.owner_pubkey?.trim()) {
    return "Owner wallet public key is required.";
  }

  if (!Array.isArray(body.suggested_amounts) || !body.suggested_amounts.length) {
    return "At least one suggested amount is required.";
  }

  return null;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as CreatePageBody;
    const page = body.page;
    if (!page) {
      return NextResponse.json({ error: "Missing page payload." }, { status: 400 });
    }

    // Verify the SIWS proof before doing anything else. The request must be
    // signed by the wallet that claims to own the page.
    const url = new URL(request.url);
    let verified;
    try {
      verified = verifySiwsProof(body.siws, url.host, "create-page");
    } catch (verifyError) {
      return NextResponse.json(
        {
          error:
            verifyError instanceof Error
              ? verifyError.message
              : "Sign-in verification failed."
        },
        { status: 401 }
      );
    }

    if (verified.address !== page.owner_pubkey?.trim()) {
      return NextResponse.json(
        {
          error: "Signed wallet does not match the page owner."
        },
        { status: 403 }
      );
    }

    const validationError = validatePage(page);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const stored = await storeCreatorPage({
      slug: page.slug,
      display_name: page.display_name.trim(),
      description: page.description?.trim() ?? "",
      suggested_amounts: page.suggested_amounts,
      owner_pubkey: page.owner_pubkey.trim(),
      created_at: page.created_at ?? new Date().toISOString()
    });

    return NextResponse.json({ page: stored }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save page." },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const owner = searchParams.get("owner_pubkey")?.trim();
    const pages = await listCreatorPages();
    const filteredPages = owner ? pages.filter((page) => page.owner_pubkey === owner) : pages;

    return NextResponse.json({ pages: filteredPages });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load pages." },
      { status: 500 }
    );
  }
}
