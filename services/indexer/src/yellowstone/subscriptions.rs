use crate::config::Commitment;
use std::collections::HashMap;
use yellowstone_grpc_proto::geyser::{
    CommitmentLevel, SubscribeRequest,
    SubscribeRequestFilterTransactions,
};

pub fn create_subscription_request(
    umbra_program_id: &str,
    include_failed_transactions: bool,
    commitment: Commitment,
    from_slot: Option<u64>,
) -> SubscribeRequest {
    let mut transactions = HashMap::new();

    let filter = SubscribeRequestFilterTransactions {
        vote: Some(false),
        failed: if include_failed_transactions {
            None
        } else {
            Some(false)
        },
        signature: None,
        account_include: vec![],
        account_exclude: vec![],
        account_required: vec![umbra_program_id.to_string()],
    };

    transactions.insert("umbra_program_transactions".to_string(), filter.clone());

    SubscribeRequest {
        accounts: HashMap::new(),
        slots: HashMap::new(),
        transactions,
        transactions_status: HashMap::new(),
        blocks: HashMap::new(),
        blocks_meta: HashMap::new(),
        entry: HashMap::new(),
        commitment: Some(commitment_to_proto(commitment) as i32),
        accounts_data_slice: vec![],
        ping: None,
        from_slot,
    }
}

fn commitment_to_proto(commitment: Commitment) -> CommitmentLevel {
    match commitment {
        Commitment::Processed => CommitmentLevel::Processed,
        Commitment::Confirmed => CommitmentLevel::Confirmed,
        Commitment::Finalized => CommitmentLevel::Finalized,
    }
}
