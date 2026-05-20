use crate::yellowstone::reference_book::{
    ReferenceBook, ReferenceMention, ReferenceMentionSource, mention_sources_to_strings,
    merge_mentions,
};
use crate::yellowstone::transaction_context::TransactionContext;
use serde_json::json;
use std::collections::HashSet;

const UMBRA_DEPOSIT_INSTRUCTION: &str = "DepositIntoStealthPoolFromPublicBalance";

#[derive(Clone, Debug)]
pub struct MatchedDeposit {
    pub reference_pubkey: String,
    pub signature: String,
    pub slot: u64,
    pub block_time: chrono::DateTime<chrono::Utc>,
    pub payer_wallet: Option<String>,
    pub umbra_program_id: String,
    pub mint: Option<String>,
    pub amount_base_units: Option<String>,
    pub raw_transaction: serde_json::Value,
}

#[derive(Clone, Debug, Eq, PartialEq, Hash)]
pub enum RejectedMatchReason {
    FailedTransaction,
    MissingUmbraProgram,
    MissingDepositInstruction,
    MissingTokenDelta,
    MintMismatch,
}

pub struct MatchOutcome {
    pub matched: Vec<MatchedDeposit>,
    pub rejected: Vec<RejectedReference>,
}

#[derive(Clone, Debug)]
pub struct RejectedReference {
    pub reference_pubkey: String,
    pub signature: String,
    pub reasons: Vec<RejectedMatchReason>,
}

pub fn match_transaction(
    context: &TransactionContext,
    reference_book: &ReferenceBook,
    umbra_program_id: &str,
    expected_mint: &str,
) -> MatchOutcome {
    let mentions = collect_reference_mentions(context, reference_book);
    if mentions.is_empty() {
        return MatchOutcome {
            matched: vec![],
            rejected: vec![],
        };
    }

    let reasons = rejection_reasons(context, umbra_program_id, expected_mint);
    if !reasons.is_empty() {
        return MatchOutcome {
            matched: vec![],
            rejected: mentions
                .into_iter()
                .map(|mention| RejectedReference {
                    reference_pubkey: mention.reference_pubkey,
                    signature: context.signature.clone(),
                    reasons: reasons.clone(),
                })
                .collect(),
        };
    }

    let matched = mentions
        .into_iter()
        .map(|mention| MatchedDeposit {
            reference_pubkey: mention.reference_pubkey.clone(),
            signature: context.signature.clone(),
            slot: context.slot,
            block_time: context.event_time,
            payer_wallet: context.payer_wallet.clone(),
            umbra_program_id: umbra_program_id.to_string(),
            mint: context.mint.clone(),
            amount_base_units: context.amount_base_units.clone(),
            raw_transaction: raw_transaction_summary(context, &mention),
        })
        .collect();

    MatchOutcome {
        matched,
        rejected: vec![],
    }
}

fn collect_reference_mentions(
    context: &TransactionContext,
    reference_book: &ReferenceBook,
) -> Vec<ReferenceMention> {
    let mut mentions = Vec::new();
    mentions.extend(reference_book.find_in_account_keys(&context.account_keys));
    for log in &context.logs {
        mentions.extend(reference_book.find_in_text(log, ReferenceMentionSource::Log));
    }
    for memo in &context.memo_texts {
        mentions.extend(reference_book.find_in_text(memo, ReferenceMentionSource::Memo));
    }
    for instruction in &context.instructions {
        mentions.extend(reference_book.find_in_instruction_data(&instruction.data));
    }
    merge_mentions(mentions)
}

fn rejection_reasons(
    context: &TransactionContext,
    umbra_program_id: &str,
    expected_mint: &str,
) -> Vec<RejectedMatchReason> {
    let mut reasons = Vec::new();
    if context.failed {
        reasons.push(RejectedMatchReason::FailedTransaction);
    }
    if !mentions_umbra_program(context, umbra_program_id) {
        reasons.push(RejectedMatchReason::MissingUmbraProgram);
    }
    if !context
        .umbra_instruction_names
        .iter()
        .any(|name| name == UMBRA_DEPOSIT_INSTRUCTION)
    {
        reasons.push(RejectedMatchReason::MissingDepositInstruction);
    }
    match &context.mint {
        Some(mint) if mint == expected_mint => {}
        Some(_) => reasons.push(RejectedMatchReason::MintMismatch),
        None => reasons.push(RejectedMatchReason::MissingTokenDelta),
    }
    if context.amount_base_units.is_none() {
        reasons.push(RejectedMatchReason::MissingTokenDelta);
    }

    let unique = reasons.into_iter().collect::<HashSet<_>>();
    unique.into_iter().collect()
}

fn mentions_umbra_program(context: &TransactionContext, umbra_program_id: &str) -> bool {
    context
        .account_keys
        .iter()
        .any(|key| key == umbra_program_id)
        || context
            .instructions
            .iter()
            .any(|instruction| instruction.program_id == umbra_program_id)
        || context
            .logs
            .iter()
            .any(|log| log.contains(umbra_program_id) || log.to_lowercase().contains("umbra"))
}

fn raw_transaction_summary(
    context: &TransactionContext,
    mention: &ReferenceMention,
) -> serde_json::Value {
    json!({
        "source": "yellowstone_rust_indexer",
        "account_keys": context.account_keys,
        "signers": context.signers,
        "logs": context.logs,
        "memo_texts": context.memo_texts,
        "umbra_instruction_names": context.umbra_instruction_names,
        "reference_mention_sources": mention_sources_to_strings(&mention.sources),
        "instruction_count": context.instructions.len(),
    })
}
