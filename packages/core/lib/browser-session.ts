// Browser session tokens for merchant dashboard auth.

import { createHash, randomBytes } from "node:crypto";

const PREFIX = "bsess_";
const SECRET_BYTES = 24;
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

  for (const byte of bytes) {
    if (byte === 0) out = BASE58_ALPHABET[0] + out;
    else break;
  }

  return out;
}

export type GeneratedBrowserSession = {
  token: string;
  hash: string;
};

export function generateBrowserSessionToken(): GeneratedBrowserSession {
  const random = randomBytes(SECRET_BYTES);
  const token = `${PREFIX}${bytesToBase58(random)}`;
  return {
    token,
    hash: hashBrowserSessionToken(token)
  };
}

export function hashBrowserSessionToken(plaintext: string): string {
  return createHash("sha256").update(plaintext).digest("hex");
}
