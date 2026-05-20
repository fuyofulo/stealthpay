// API key generation, hashing, and verification.
//
// Format: sk_live_<26 chars of base58>  (Stripe-style prefix for easy grepping)
// Storage: we only persist sha256(key). The plaintext is shown once at signup
// and never again — same as Stripe / GitHub / every other API key system.

import { createHash, randomBytes } from "node:crypto";

const PREFIX = "sk_live_";
const SECRET_BYTES = 24; // → ~32 base58 chars; key looks like sk_live_aB3FGh...
const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function bytesToBase58(bytes: Uint8Array): string {
  let value = 0n;
  for (const byte of bytes) value = value * 256n + BigInt(byte);

  let out = "";
  while (value > 0n) {
    const rem = Number(value % 58n);
    out = BASE58_ALPHABET[rem] + out;
    value /= 58n;
  }
  // Preserve leading-zero bytes.
  for (const byte of bytes) {
    if (byte === 0) out = BASE58_ALPHABET[0] + out;
    else break;
  }
  return out;
}

export type GeneratedApiKey = {
  /** Plaintext — show once to the user, then forget. */
  key: string;
  /** sha256 of the key, stored in the DB. */
  hash: string;
};

export function generateApiKey(): GeneratedApiKey {
  const random = randomBytes(SECRET_BYTES);
  const key = `${PREFIX}${bytesToBase58(random)}`;
  const hash = createHash("sha256").update(key).digest("hex");
  return { key, hash };
}

export function hashApiKey(plaintext: string): string {
  return createHash("sha256").update(plaintext).digest("hex");
}

export function looksLikeApiKey(value: string): boolean {
  return value.startsWith(PREFIX) && value.length > PREFIX.length + 10;
}

/** Generate a webhook signing secret distinct from the API key. */
export function generateWebhookSecret(): string {
  return `whsec_${bytesToBase58(randomBytes(24))}`;
}
