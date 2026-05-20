export const SOLANA_NETWORK =
  process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet" ? "mainnet" : "devnet";

const IS_MAINNET = SOLANA_NETWORK === "mainnet";
const DEVNET_UMBRA_DUSDC_MINT = "4oG4sjmopf5MzvTHLE8rpVJ2uyczxfsw2K84SUTpNDx7";
const MAINNET_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export const SOLANA_RPC_URL =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL ??
  (IS_MAINNET ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com");

export const SOLANA_RPC_WS_URL =
  process.env.NEXT_PUBLIC_SOLANA_RPC_WS_URL ??
  (IS_MAINNET ? "wss://api.mainnet-beta.solana.com" : "wss://api.devnet.solana.com");

export const UMBRA_PROGRAM_ID =
  process.env.NEXT_PUBLIC_UMBRA_PROGRAM_ID ??
  (IS_MAINNET
    ? "UMBRAD2ishebJTcgCLkTkNUx1v3GyoAgpTRPeWoLykh"
    : "DSuKkyqGVGgo4QtPABfxKJKygUDACbUhirnuv63mEpAJ");

export const UMBRA_INDEXER_URL =
  process.env.NEXT_PUBLIC_UMBRA_INDEXER_URL ??
  (IS_MAINNET
    ? "https://utxo-indexer.api.umbraprivacy.com"
    : "https://utxo-indexer.api-devnet.umbraprivacy.com");

export const UMBRA_RELAYER_URL =
  process.env.NEXT_PUBLIC_UMBRA_RELAYER_URL ??
  (IS_MAINNET
    ? "https://relayer.api.umbraprivacy.com"
    : "https://relayer.api-devnet.umbraprivacy.com");

export const USDC_MINT =
  process.env.NEXT_PUBLIC_USDC_MINT ?? (IS_MAINNET ? MAINNET_USDC_MINT : DEVNET_UMBRA_DUSDC_MINT);

export const USDC_DECIMALS = 6;
export const USDC_SYMBOL = IS_MAINNET ? "USDC" : "dUSDC";

export function solscanAddressUrl(address: string) {
  const cluster = SOLANA_NETWORK === "devnet" ? "?cluster=devnet" : "";
  return `https://solscan.io/account/${address}${cluster}`;
}

export function solscanTxUrl(signature: string) {
  const cluster = SOLANA_NETWORK === "devnet" ? "?cluster=devnet" : "";
  return `https://solscan.io/tx/${signature}${cluster}`;
}
