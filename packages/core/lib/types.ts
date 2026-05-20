export type CreatorPage = {
  slug: string;
  display_name: string;
  description: string;
  suggested_amounts: number[];
  owner_pubkey: string;
  created_at: string;
};

export type StoredCreatorPages = Record<string, CreatorPage>;

export type IncomingPaymentView = {
  id: string;
  amountLabel: string;
  mint?: string;
  timestampLabel: string;
  raw: unknown;
};

export type TxResultView = {
  primarySignature?: string;
  signatures: string[];
  raw: unknown;
};
