use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use chrono::{DateTime, Utc};
use serde::Serialize;
use std::collections::HashMap;
use yellowstone_grpc_proto::geyser::SubscribeUpdateTransaction;

const MEMO_PROGRAM_IDS: &[&str] = &[
    "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
    "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo",
];

#[derive(Clone, Debug, Serialize)]
pub struct InstructionContext {
    pub instruction_index: u32,
    pub inner_instruction_index: Option<u32>,
    pub program_id: String,
    pub account_indices: Vec<u32>,
    pub account_keys: Vec<String>,
    #[serde(skip_serializing)]
    pub data: Vec<u8>,
    pub data_base64: String,
    pub data_text: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct TransactionContext {
    pub signature: String,
    pub slot: u64,
    pub event_time: DateTime<Utc>,
    pub account_keys: Vec<String>,
    pub signers: Vec<String>,
    pub instructions: Vec<InstructionContext>,
    pub logs: Vec<String>,
    pub memo_texts: Vec<String>,
    pub umbra_instruction_names: Vec<String>,
    pub failed: bool,
    pub payer_wallet: Option<String>,
    pub mint: Option<String>,
    pub amount_base_units: Option<String>,
}

#[derive(Default)]
struct TokenBalanceSnapshot {
    amount_before_raw: i128,
    amount_after_raw: i128,
    mint: Option<String>,
}

pub fn build_transaction_context(
    tx_update: &SubscribeUpdateTransaction,
    event_time: DateTime<Utc>,
    expected_mint: &str,
) -> Option<TransactionContext> {
    let info = tx_update.transaction.as_ref()?;
    let meta = info.meta.as_ref()?;
    let transaction = info.transaction.as_ref()?;
    let message = transaction.message.as_ref()?;
    let signature = bs58::encode(&info.signature).into_string();

    let mut account_keys: Vec<String> = message
        .account_keys
        .iter()
        .map(|key| bs58::encode(key).into_string())
        .collect();
    account_keys.extend(
        meta.loaded_writable_addresses
            .iter()
            .map(|key| bs58::encode(key).into_string()),
    );
    account_keys.extend(
        meta.loaded_readonly_addresses
            .iter()
            .map(|key| bs58::encode(key).into_string()),
    );

    let signer_count = message
        .header
        .as_ref()
        .map(|header| header.num_required_signatures as usize)
        .unwrap_or_default()
        .min(account_keys.len());
    let signers = account_keys
        .iter()
        .take(signer_count)
        .cloned()
        .collect::<Vec<_>>();

    let mut instructions = Vec::new();
    for (instruction_index, instruction) in message.instructions.iter().enumerate() {
        instructions.push(InstructionContext {
            instruction_index: instruction_index as u32,
            inner_instruction_index: None,
            program_id: account_keys
                .get(instruction.program_id_index as usize)
                .cloned()
                .unwrap_or_default(),
            account_indices: instruction
                .accounts
                .iter()
                .map(|value| *value as u32)
                .collect(),
            account_keys: instruction
                .accounts
                .iter()
                .filter_map(|value| account_keys.get(*value as usize).cloned())
                .collect(),
            data: instruction.data.clone(),
            data_base64: BASE64.encode(&instruction.data),
            data_text: decode_printable_text(&instruction.data),
        });
    }

    for inner_set in &meta.inner_instructions {
        for (inner_instruction_index, instruction) in inner_set.instructions.iter().enumerate() {
            instructions.push(InstructionContext {
                instruction_index: inner_set.index,
                inner_instruction_index: Some(inner_instruction_index as u32),
                program_id: account_keys
                    .get(instruction.program_id_index as usize)
                    .cloned()
                    .unwrap_or_default(),
                account_indices: instruction
                    .accounts
                    .iter()
                    .map(|value| *value as u32)
                    .collect(),
                account_keys: instruction
                    .accounts
                    .iter()
                    .filter_map(|value| account_keys.get(*value as usize).cloned())
                    .collect(),
                data: instruction.data.clone(),
                data_base64: BASE64.encode(&instruction.data),
                data_text: decode_printable_text(&instruction.data),
            });
        }
    }

    let memo_texts = instructions
        .iter()
        .filter(|instruction| MEMO_PROGRAM_IDS.contains(&instruction.program_id.as_str()))
        .filter_map(|instruction| instruction.data_text.clone())
        .collect::<Vec<_>>();
    let umbra_instruction_names = extract_umbra_instruction_names(&meta.log_messages);
    let (mint, amount_base_units) = extract_token_delta(meta, expected_mint);

    Some(TransactionContext {
        signature,
        slot: tx_update.slot,
        event_time,
        account_keys,
        signers: signers.clone(),
        instructions,
        logs: meta.log_messages.clone(),
        memo_texts,
        umbra_instruction_names,
        failed: meta.err.is_some(),
        payer_wallet: signers.first().cloned(),
        mint,
        amount_base_units,
    })
}

fn extract_token_delta(
    meta: &yellowstone_grpc_proto::prelude::TransactionStatusMeta,
    expected_mint: &str,
) -> (Option<String>, Option<String>) {
    let mut snapshots: HashMap<u32, TokenBalanceSnapshot> = HashMap::new();

    for balance in &meta.pre_token_balances {
        if balance.mint != expected_mint {
            continue;
        }

        let snapshot = snapshots.entry(balance.account_index).or_default();
        snapshot.mint = Some(balance.mint.clone());
        snapshot.amount_before_raw = balance
            .ui_token_amount
            .as_ref()
            .and_then(|value| value.amount.parse::<i128>().ok())
            .unwrap_or_default();
    }

    for balance in &meta.post_token_balances {
        if balance.mint != expected_mint {
            continue;
        }

        let snapshot = snapshots.entry(balance.account_index).or_default();
        snapshot.mint = Some(balance.mint.clone());
        snapshot.amount_after_raw = balance
            .ui_token_amount
            .as_ref()
            .and_then(|value| value.amount.parse::<i128>().ok())
            .unwrap_or_default();
    }

    let mut best: Option<(String, i128)> = None;
    for snapshot in snapshots.into_values() {
        let Some(mint) = snapshot.mint else {
            continue;
        };
        let delta = (snapshot.amount_after_raw - snapshot.amount_before_raw).abs();
        if delta <= 0 {
            continue;
        }
        if best.as_ref().is_none_or(|(_, amount)| delta > *amount) {
            best = Some((mint, delta));
        }
    }

    match best {
        Some((mint, amount)) => (Some(mint), Some(amount.to_string())),
        None => (None, None),
    }
}

fn extract_umbra_instruction_names(logs: &[String]) -> Vec<String> {
    let mut names = Vec::new();
    for log in logs {
        let Some(index) = log.find("Program log: Instruction:") else {
            continue;
        };
        let name = log[index + "Program log: Instruction:".len()..]
            .trim()
            .split_whitespace()
            .next()
            .unwrap_or_default();
        if !name.is_empty() && !names.iter().any(|existing| existing == name) {
            names.push(name.to_string());
        }
    }
    names
}

fn decode_printable_text(data: &[u8]) -> Option<String> {
    if data.is_empty() {
        return Some(String::new());
    }

    let text = String::from_utf8_lossy(data).to_string();
    if text.is_empty() {
        return None;
    }

    let printable = text
        .chars()
        .filter(|ch| {
            let code = *ch as u32;
            code == 9 || code == 10 || code == 13 || (32..=126).contains(&code)
        })
        .count();

    if printable * 100 / text.chars().count().max(1) >= 85 {
        Some(text)
    } else {
        None
    }
}
