import { promises as fs } from "fs";
import path from "path";
import type { CreatorPage, StoredCreatorPages } from "@/lib/types";
import { slugify } from "@/lib/utils";

const repoRoot = path.basename(process.cwd()) === "frontend" ? path.dirname(process.cwd()) : process.cwd();
const STORE_PATH = path.join(repoRoot, "database", "local", "pages.json");

async function readStore(): Promise<StoredCreatorPages> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    return JSON.parse(raw) as StoredCreatorPages;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return {};
    }

    throw error;
  }
}

async function writeStore(pages: StoredCreatorPages) {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(pages, null, 2)}\n`, "utf8");
}

export async function getCreatorPage(slug: string) {
  const pages = await readStore();
  return pages[slug] ?? null;
}

export async function listCreatorPages() {
  const pages = await readStore();
  return Object.values(pages).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function storeCreatorPage(input: CreatorPage) {
  const pages = await readStore();
  const baseSlug = slugify(input.slug || input.display_name);
  let slug = baseSlug;
  let suffix = 2;

  while (pages[slug] && pages[slug].owner_pubkey !== input.owner_pubkey) {
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  const page: CreatorPage = {
    ...input,
    slug,
    suggested_amounts: input.suggested_amounts.filter((amount) => Number.isFinite(amount) && amount > 0)
  };

  pages[slug] = page;
  await writeStore(pages);
  return page;
}
