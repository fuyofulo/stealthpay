// 32-byte payment-link ID, encoded into Umbra's `optionalData` slot.
//
// Layout:  [ ulid (16B) ][ random (16B) ] = 32 bytes
//
// We use ULID for the first 16 bytes so the ID is sortable by creation time,
// and 16 bytes of fresh randomness on the back to make collisions
// astronomically unlikely (~2^128 of birthday-paradox safety) and prevent
// guessing across merchants.

import { ulid } from "ulid";

export type LinkId = {
  /** 32 raw bytes — goes into Umbra optionalData. */
  bytes: Uint8Array;
  /** 64-char lowercase hex of the same 32 bytes — public-facing in URLs. */
  hex: string;
  /** 26-char ULID portion — sortable, time-derived. */
  ulid: string;
};

const ENCODED_BYTE_VALUES = (() => {
  const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const map = new Map<string, number>();
  for (let i = 0; i < ALPHABET.length; i++) map.set(ALPHABET[i], i);
  return map;
})();

function ulidToBytes(input: string): Uint8Array {
  if (input.length !== 26) throw new Error("ULID must be 26 chars");
  // Treat each char as a 5-bit value, pack the 130 bits into 16 bytes
  // (the top 2 bits are conventionally 0 for ULID).
  const bits: number[] = [];
  for (const ch of input.toUpperCase()) {
    const v = ENCODED_BYTE_VALUES.get(ch);
    if (v === undefined) throw new Error("Invalid ULID character: " + ch);
    for (let bit = 4; bit >= 0; bit--) bits.push((v >> bit) & 1);
  }
  // bits.length === 130, take the last 128
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    let byte = 0;
    for (let b = 0; b < 8; b++) {
      byte = (byte << 1) | bits[bits.length - 128 + i * 8 + b];
    }
    bytes[i] = byte;
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

function getRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length !== 64) throw new Error("LinkId hex must be 64 chars");
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function generateLinkId(): LinkId {
  const id = ulid();                       // 26 chars, ~130 bits
  const ulidBytes = ulidToBytes(id);       // 16 bytes
  const randomTail = getRandomBytes(16);   // 16 bytes
  const bytes = new Uint8Array(32);
  bytes.set(ulidBytes, 0);
  bytes.set(randomTail, 16);
  return { bytes, hex: bytesToHex(bytes), ulid: id };
}

export function linkIdFromHex(hex: string): LinkId {
  const lower = hex.toLowerCase();
  const bytes = hexToBytes(lower);
  // Reconstruct ULID only as an aid for logs; the first 16 bytes hold it.
  // We don't need to decode it back to ULID text for normal operations.
  return { bytes, hex: lower, ulid: "" };
}

export function linkIdHexFromBytes(bytes: Uint8Array): string {
  if (bytes.length !== 32) throw new Error("Expected 32-byte linkId");
  return bytesToHex(bytes);
}
