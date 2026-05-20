import { USDC_DECIMALS, USDC_SYMBOL } from "@/lib/solana";

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export function truncateAddress(address: string, chars = 4) {
  if (address.length <= chars * 2 + 3) {
    return address;
  }

  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}

export function slugify(input: string) {
  const slug = input
    .toLowerCase()
    .trim()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || "creator";
}

export function normalizeAmountInput(value: string) {
  return value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
}

export function parseUsdcToBaseUnits(value: string) {
  const normalized = value.trim();
  if (!/^\d+(\.\d{0,6})?$/.test(normalized)) {
    throw new Error(`Enter a valid ${USDC_SYMBOL} amount with up to 6 decimals.`);
  }

  const [whole, fraction = ""] = normalized.split(".");
  const paddedFraction = fraction.padEnd(USDC_DECIMALS, "0");
  const units = BigInt(whole) * 10n ** BigInt(USDC_DECIMALS) + BigInt(paddedFraction);

  if (units <= 0n) {
    throw new Error("Amount must be greater than zero.");
  }

  return units;
}

export function formatUsdcFromBaseUnits(value: bigint | number | string) {
  const units = typeof value === "bigint" ? value : BigInt(value);
  const divisor = 10n ** BigInt(USDC_DECIMALS);
  const whole = units / divisor;
  const fraction = units % divisor;
  const fractionText = fraction.toString().padStart(USDC_DECIMALS, "0").replace(/0+$/, "");

  return `${whole.toString()}${fractionText ? `.${fractionText}` : ""} ${USDC_SYMBOL}`;
}

export function formatUsdcAmount(value: number) {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 6
  }).format(value);
}

export function copyToClipboard(text: string) {
  if (!navigator.clipboard) {
    return Promise.reject(new Error("Clipboard API is not available in this browser."));
  }

  return navigator.clipboard.writeText(text);
}

export function toDebugValue(value: unknown, seen = new Set<object>()): unknown {
  if (typeof value === "bigint") {
    return `${value.toString()}n`;
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  if (seen.has(value)) {
    return "[Circular]";
  }

  seen.add(value);

  if (value instanceof Error) {
    const record = value as Error & Record<string, unknown>;
    return {
      name: value.name,
      message: value.message,
      stage: record.stage,
      code: record.code,
      logs: record.logs,
      simulationLogs: record.simulationLogs,
      cause: toDebugValue(record.cause, seen)
    };
  }

  if (value instanceof Uint8Array) {
    return {
      type: "Uint8Array",
      length: value.length,
      preview: Array.from(value.slice(0, 12))
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => toDebugValue(item, seen));
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      toDebugValue(item, seen)
    ])
  );
}

export function getErrorMessage(error: unknown) {
  const details = collectErrorDetails(error);
  if (!details.length) {
    return "Something went wrong.";
  }

  const [primary, ...causes] = details;
  const parts = [normalizeUmbraErrorMessage(primary.message)];

  if (primary.stage || primary.code) {
    parts.push(`Stage: ${[primary.stage, primary.code].filter(Boolean).join(" / ")}`);
  }

  const logs = collectSimulationLogs(error);
  if (logs.length) {
    parts.push(`Simulation logs:\n${logs.slice(-12).join("\n")}`);
  }

  const causeMessages = causes
    .map((detail) => detail.message)
    .filter((message) => message && message !== primary.message);

  if (causeMessages.length) {
    parts.push(`Cause: ${causeMessages[0]}`);
  }

  return parts.join("\n\n");
}

function normalizeUmbraErrorMessage(message: string) {
  if (message.includes("Receiver is not registered")) {
    const receiver = message.split("Receiver is not registered:").at(1)?.trim();
    return receiver
      ? `Creator wallet is not registered with Umbra yet (${receiver}). Ask the creator to register from /create and share a fresh payment link.`
      : "Creator wallet is not registered with Umbra yet. Ask the creator to register from /create and share a fresh payment link.";
  }

  return message;
}

type ErrorDetail = {
  message: string;
  stage?: string;
  code?: string;
};

function collectErrorDetails(error: unknown, seen = new Set<object>()): ErrorDetail[] {
  if (typeof error === "string") {
    return [{ message: error }];
  }

  if (!error || typeof error !== "object") {
    return [];
  }

  if (seen.has(error)) {
    return [];
  }

  seen.add(error);
  const record = error as Record<string, unknown>;
  const message =
    typeof record.message === "string"
      ? record.message
      : error instanceof Error
        ? error.message
        : "";
  const details: ErrorDetail[] = message
    ? [
        {
          message,
          stage: typeof record.stage === "string" ? record.stage : undefined,
          code: typeof record.code === "string" ? record.code : undefined
        }
      ]
    : [];

  return details.concat(collectErrorDetails(record.cause, seen));
}

function collectSimulationLogs(error: unknown, seen = new Set<object>()): string[] {
  if (!error || typeof error !== "object" || seen.has(error)) {
    return [];
  }

  seen.add(error);
  const record = error as Record<string, unknown>;
  const directLogs = toStringArray(record.simulationLogs ?? record.logs);
  const data = record.data && typeof record.data === "object" ? record.data : null;
  const dataLogs = data ? toStringArray((data as Record<string, unknown>).logs) : [];

  return directLogs.concat(dataLogs, collectSimulationLogs(record.cause, seen));
}

function toStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function extractSignatures(result: unknown) {
  const signatures = new Set<string>();

  function visit(value: unknown) {
    if (!value) return;

    if (typeof value === "string" && value.length >= 64 && value.length <= 100) {
      signatures.add(value);
      return;
    }

    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }

    if (typeof value === "object") {
      Object.values(value as Record<string, unknown>).forEach(visit);
    }
  }

  visit(result);
  return Array.from(signatures);
}
