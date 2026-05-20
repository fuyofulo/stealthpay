// Server-side SIWS verification. Node-only (uses node:crypto).
//
// Verifies that `proof.signature` is a valid ed25519 signature by `proof.address`
// over `proof.message`, that the message's `domain` matches the request host,
// that the `action` is what the endpoint expects, and that the `issuedAt`
// timestamp is fresh (max 5 minutes).

import { createPublicKey, verify } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import type { SiwsProof } from "./siws";

// SubjectPublicKeyInfo DER prefix for Ed25519 (RFC 8410). Concatenated with the
// raw 32-byte public key, this produces a valid SPKI accepted by Node's
// createPublicKey({ format: "der", type: "spki" }).
const ED25519_SPKI_PREFIX = Buffer.from([
  0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00
]);
const MAX_AGE_MS = 5 * 60 * 1000;
const FUTURE_TOLERANCE_MS = 60 * 1000;

export type VerifiedSiws<TPayload = Record<string, unknown>> = {
  address: string;
  action: string;
  payload: TPayload;
  issuedAt: string;
  nonce: string;
};

export function verifySiwsProof<TPayload = Record<string, unknown>>(
  proof: SiwsProof | undefined | null,
  expectedDomain: string,
  expectedAction: string
): VerifiedSiws<TPayload> {
  if (!proof || typeof proof !== "object") {
    throw new Error("Sign-in proof is missing.");
  }
  const { message, signature, address } = proof;
  if (!message || !signature || !address) {
    throw new Error("Sign-in proof is incomplete.");
  }

  let parsed: any;
  try {
    parsed = JSON.parse(message);
  } catch {
    throw new Error("Sign-in message is not valid JSON.");
  }

  if (parsed.version !== 1) {
    throw new Error("Unsupported sign-in version.");
  }
  if (parsed.domain !== expectedDomain) {
    throw new Error(
      `Sign-in domain mismatch (signed: ${parsed.domain}, expected: ${expectedDomain}).`
    );
  }
  if (parsed.action !== expectedAction) {
    throw new Error("Sign-in action mismatch.");
  }
  if (parsed.address !== address) {
    throw new Error("Sign-in address mismatch inside message.");
  }

  const issuedAtMs = new Date(parsed.issuedAt).getTime();
  if (Number.isNaN(issuedAtMs)) {
    throw new Error("Invalid sign-in timestamp.");
  }
  const now = Date.now();
  if (now - issuedAtMs > MAX_AGE_MS) {
    throw new Error("Sign-in proof has expired. Please retry.");
  }
  if (issuedAtMs > now + FUTURE_TOLERANCE_MS) {
    throw new Error("Sign-in proof is from the future.");
  }

  const messageBytes = new TextEncoder().encode(message);
  const signatureBytes = Buffer.from(signature, "base64");
  if (signatureBytes.length !== 64) {
    throw new Error("Invalid signature length.");
  }

  let pubkeyBytes: Uint8Array;
  try {
    pubkeyBytes = new PublicKey(address).toBytes();
  } catch {
    throw new Error("Invalid address in sign-in proof.");
  }

  const spki = Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(pubkeyBytes)]);
  const publicKey = createPublicKey({ key: spki, format: "der", type: "spki" });
  const isValid = verify(null, messageBytes, publicKey, signatureBytes);

  if (!isValid) {
    throw new Error("Sign-in signature is invalid.");
  }

  return {
    address: parsed.address,
    action: parsed.action,
    payload: (parsed.payload ?? {}) as TPayload,
    issuedAt: parsed.issuedAt,
    nonce: parsed.nonce
  };
}
