// Lightweight Sign-In-With-Solana proof.
//
// The client signs a JSON message scoped to the current domain + a named action
// (e.g. "create-page"). The server verifies the signature over the exact bytes
// the wallet saw, enforces a short max age, and confirms the signing address
// matches whatever resource the request is touching.
//
// We don't depend on the full SIWS spec / Wallet Standard `solana:signIn`
// feature because not all wallets ship it yet. `solana:signMessage` is
// universal across modern Solana wallets, and we make the structured fields
// part of the JSON so they're signed too.

import type { Wallet, WalletAccount } from "@wallet-standard/base";

export type SiwsProof = {
  message: string;   // raw JSON the wallet signed (exact bytes)
  signature: string; // base64 64-byte ed25519 signature
  address: string;   // base58 pubkey
};

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function signSiwsProof(args: {
  wallet: Wallet;
  account: WalletAccount;
  domain: string;
  action: string;
  payload?: Record<string, unknown>;
}): Promise<SiwsProof> {
  const { wallet, account, domain, action, payload = {} } = args;
  const signMessageFeature = (wallet.features as any)["solana:signMessage"];
  if (!signMessageFeature) {
    throw new Error(`Wallet "${wallet.name ?? "selected"}" does not support message signing.`);
  }

  const nonce =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);

  const message = {
    version: 1,
    domain,
    address: account.address,
    action,
    payload,
    issuedAt: new Date().toISOString(),
    nonce
  };
  const messageString = JSON.stringify(message);
  const messageBytes = new TextEncoder().encode(messageString);

  const outputs = await signMessageFeature.signMessage({ account, message: messageBytes });
  const output = Array.isArray(outputs) ? outputs[0] : outputs;
  if (!output?.signature) {
    throw new Error("Wallet returned no signature.");
  }

  return {
    message: messageString,
    signature: bytesToBase64(output.signature),
    address: account.address
  };
}
