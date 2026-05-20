import type { CreatorPage } from "@/lib/types";

function toBase64Url(value: string) {
  if (typeof window === "undefined") {
    return Buffer.from(value, "utf8").toString("base64url");
  }

  const bytes = new TextEncoder().encode(value);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string) {
  if (typeof window === "undefined") {
    return Buffer.from(value, "base64url").toString("utf8");
  }

  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return new TextDecoder().decode(bytes);
}

export function encodeCreatorPage(page: CreatorPage) {
  return toBase64Url(JSON.stringify(page));
}

export function decodeCreatorPage(encoded: string): CreatorPage | null {
  try {
    const page = JSON.parse(fromBase64Url(encoded)) as CreatorPage;
    if (!page.slug || !page.owner_pubkey || !page.display_name) {
      return null;
    }

    return page;
  } catch {
    return null;
  }
}
