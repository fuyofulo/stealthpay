use crate::config::AppConfig;
use crate::control_plane::ControlPlaneClient;
use crate::yellowstone::matcher::{RejectedMatchReason, match_transaction};
use crate::yellowstone::reference_book::ReferenceBook;
use crate::yellowstone::transaction_context::build_transaction_context;
use chrono::{DateTime, Utc};
use futures::StreamExt;
use std::collections::{HashSet, VecDeque};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};
use tokio::sync::Mutex;
use yellowstone_grpc_proto::geyser::subscribe_update::UpdateOneof;
use yellowstone_grpc_proto::prelude::SubscribeUpdate;

pub mod client;
pub mod matcher;
pub mod reference_book;
pub mod subscriptions;
pub mod transaction_context;

const MAX_RECENT_SIGNATURES: usize = 50_000;

#[derive(Default)]
struct RecentSignatureCache {
    order: VecDeque<String>,
    seen: HashSet<String>,
}

#[derive(Default)]
struct Metrics {
    updates: u64,
    transactions: u64,
    matched_deposits: u64,
    rejected_references: u64,
    posted_deposits: u64,
    post_errors: u64,
    parse_skips: u64,
    latest_slot: u64,
    active_references: usize,
}

pub struct YellowstoneWorker {
    config: AppConfig,
    control_plane: ControlPlaneClient,
    reference_book: Arc<Mutex<ReferenceBook>>,
    recent_signatures: Mutex<RecentSignatureCache>,
    metrics: Arc<Mutex<Metrics>>,
    latest_seen_slot: AtomicU64,
}

impl YellowstoneWorker {
    pub fn new(config: AppConfig, control_plane: ControlPlaneClient) -> Self {
        Self {
            config,
            control_plane,
            reference_book: Arc::new(Mutex::new(ReferenceBook::default())),
            recent_signatures: Mutex::new(RecentSignatureCache::default()),
            metrics: Arc::new(Mutex::new(Metrics::default())),
            latest_seen_slot: AtomicU64::new(0),
        }
    }

    pub async fn run(self) {
        if let Err(error) = self.refresh_reference_book().await {
            eprintln!("Failed to load active references on startup: {error}");
        }

        self.spawn_reference_refresh_loop();
        self.spawn_metrics_loop();

        let Some(endpoint) = &self.config.laserstream_url else {
            println!("LaserStream indexer disabled: set LASERSTREAM_URL.");
            return;
        };

        println!(
            "LaserStream indexer connecting to {} with {} commitment.",
            endpoint,
            self.config.commitment.as_str()
        );

        let mut reconnect_backoff = Duration::from_millis(self.config.reconnect_initial_ms);
        let reconnect_max = Duration::from_millis(self.config.reconnect_max_ms);
        let mut replay_from_slot_supported = true;

        loop {
            let replay_from_slot = if replay_from_slot_supported {
                self.replay_from_slot().or(self.config.from_slot)
            } else {
                None
            };

            let mut client = match client::connect(endpoint, self.config.laserstream_token.clone())
                .await
            {
                Ok(client) => client,
                Err(error) => {
                    eprintln!(
                        "Failed to connect to Yellowstone gRPC: {error}. Retrying in {:?}.",
                        reconnect_backoff
                    );
                    tokio::time::sleep(reconnect_backoff).await;
                    reconnect_backoff = next_reconnect_backoff(reconnect_backoff, reconnect_max);
                    continue;
                }
            };

            match client.get_version().await {
                Ok(version) => {
                    println!(
                        "LaserStream connection verified. Remote version: {}",
                        version.version
                    );
                }
                Err(error) => {
                    eprintln!(
                        "LaserStream version probe failed: {error}. Retrying in {:?}.",
                        reconnect_backoff
                    );
                    tokio::time::sleep(reconnect_backoff).await;
                    reconnect_backoff = next_reconnect_backoff(reconnect_backoff, reconnect_max);
                    continue;
                }
            }

            let request = subscriptions::create_subscription_request(
                &self.config.umbra_program_id,
                self.config.include_failed_transactions,
                self.config.commitment,
                replay_from_slot,
            );

            let (_subscribe_tx, mut stream) = match client
                .subscribe_with_request(Some(request))
                .await
            {
                Ok(result) => result,
                Err(error) => {
                    eprintln!(
                        "Failed to subscribe to Yellowstone gRPC: {error}. Retrying in {:?}.",
                        reconnect_backoff
                    );
                    tokio::time::sleep(reconnect_backoff).await;
                    reconnect_backoff = next_reconnect_backoff(reconnect_backoff, reconnect_max);
                    continue;
                }
            };

            reconnect_backoff = Duration::from_millis(self.config.reconnect_initial_ms);
            match replay_from_slot {
                Some(slot) => println!("Subscribed to Umbra transactions from slot {slot}."),
                None => println!("Subscribed to Umbra transactions."),
            }

            loop {
                match stream.next().await {
                    Some(Ok(update)) => {
                        self.handle_update(update).await;
                    }
                    Some(Err(error)) => {
                        if replay_from_slot_supported
                            && error.to_string().contains("from_slot is not supported")
                        {
                            replay_from_slot_supported = false;
                            eprintln!(
                                "Yellowstone provider does not support from_slot. Reconnecting without replay."
                            );
                        } else {
                            eprintln!(
                                "Yellowstone stream error: {error}. Reconnecting in {:?}.",
                                reconnect_backoff
                            );
                        }
                        break;
                    }
                    None => {
                        eprintln!(
                            "Yellowstone stream closed. Reconnecting in {:?}.",
                            reconnect_backoff
                        );
                        break;
                    }
                }
            }

            tokio::time::sleep(reconnect_backoff).await;
            reconnect_backoff = next_reconnect_backoff(reconnect_backoff, reconnect_max);
        }
    }

    async fn refresh_reference_book(&self) -> Result<(), reqwest::Error> {
        let references = self.control_plane.fetch_active_references().await?;
        let book = ReferenceBook::new(references);
        let count = book.len();
        {
            let mut guard = self.reference_book.lock().await;
            *guard = book;
        }
        {
            let mut metrics = self.metrics.lock().await;
            metrics.active_references = count;
        }
        println!("Loaded {count} active payment reference(s).");
        Ok(())
    }

    fn spawn_reference_refresh_loop(&self) {
        let refresh_ms = self.config.active_reference_refresh_ms;
        let control_plane = self.control_plane.clone();
        let reference_book = self.reference_book.clone();
        let metrics = self.metrics.clone();

        tokio::spawn(async move {
            let mut ticker = tokio::time::interval(Duration::from_millis(refresh_ms));
            loop {
                ticker.tick().await;
                match control_plane.fetch_active_references().await {
                    Ok(references) => {
                        let book = ReferenceBook::new(references);
                        let count = book.len();
                        {
                            let mut guard = reference_book.lock().await;
                            *guard = book;
                        }
                        {
                            let mut metrics = metrics.lock().await;
                            metrics.active_references = count;
                        }
                    }
                    Err(error) => {
                        eprintln!("Active reference refresh failed: {error}");
                    }
                }
            }
        });
    }

    fn spawn_metrics_loop(&self) {
        let metrics = self.metrics.clone();
        let interval_ms = self.config.metrics_interval_ms;

        tokio::spawn(async move {
            let mut ticker = tokio::time::interval(Duration::from_millis(interval_ms));
            let started_at = Instant::now();
            loop {
                ticker.tick().await;
                let metrics = metrics.lock().await;
                println!(
                    "indexer metrics: uptime={}s updates={} txs={} matched={} posted={} rejected={} post_errors={} parse_skips={} latest_slot={} active_refs={}",
                    started_at.elapsed().as_secs(),
                    metrics.updates,
                    metrics.transactions,
                    metrics.matched_deposits,
                    metrics.posted_deposits,
                    metrics.rejected_references,
                    metrics.post_errors,
                    metrics.parse_skips,
                    metrics.latest_slot,
                    metrics.active_references,
                );
            }
        });
    }

    async fn handle_update(&self, update: SubscribeUpdate) {
        {
            let mut metrics = self.metrics.lock().await;
            metrics.updates += 1;
        }

        let filters = if update.filters.is_empty() {
            "-".to_string()
        } else {
            update.filters.join(",")
        };
        let event_time = update
            .created_at
            .as_ref()
            .and_then(timestamp_to_utc)
            .unwrap_or_else(Utc::now);

        match update.update_oneof {
            Some(UpdateOneof::Transaction(tx)) => {
                self.observe_slot(tx.slot);
                {
                    let mut metrics = self.metrics.lock().await;
                    metrics.transactions += 1;
                    metrics.latest_slot = tx.slot;
                }

                let Some(context) =
                    build_transaction_context(&tx, event_time, &self.config.usdc_mint)
                else {
                    let mut metrics = self.metrics.lock().await;
                    metrics.parse_skips += 1;
                    return;
                };

                if self.config.debug_stream_logs {
                    println!(
                        "TRANSACTION filters=[{}] slot={} signature={}",
                        filters, context.slot, context.signature
                    );
                }
                if self.config.debug_parsed_updates {
                    match serde_json::to_string_pretty(&context) {
                        Ok(value) => println!("{value}"),
                        Err(error) => eprintln!("Failed to serialize parsed tx: {error}"),
                    }
                }

                self.handle_transaction_context(context).await;
            }
            Some(UpdateOneof::TransactionStatus(status)) => {
                self.observe_slot(status.slot);
                if self.config.debug_stream_logs {
                    println!(
                        "TRANSACTION_STATUS filters=[{}] slot={} signature={}",
                        filters,
                        status.slot,
                        bs58::encode(status.signature).into_string()
                    );
                }
            }
            Some(UpdateOneof::BlockMeta(block_meta)) => {
                self.observe_slot(block_meta.slot);
            }
            Some(UpdateOneof::Slot(slot)) => {
                self.observe_slot(slot.slot);
            }
            Some(UpdateOneof::Ping(_)) | Some(UpdateOneof::Pong(_)) => {}
            Some(UpdateOneof::Account(_))
            | Some(UpdateOneof::Block(_))
            | Some(UpdateOneof::Entry(_)) => {}
            None => {}
        }
    }

    async fn handle_transaction_context(&self, context: transaction_context::TransactionContext) {
        {
            let recent = self.recent_signatures.lock().await;
            if recent.contains(&context.signature) {
                return;
            }
        }

        let book = { self.reference_book.lock().await.clone() };
        let outcome = match_transaction(
            &context,
            &book,
            &self.config.umbra_program_id,
            &self.config.usdc_mint,
        );

        if outcome.matched.is_empty() && outcome.rejected.is_empty() {
            return;
        }

        {
            let mut metrics = self.metrics.lock().await;
            metrics.matched_deposits += outcome.matched.len() as u64;
            metrics.rejected_references += outcome.rejected.len() as u64;
        }

        for rejected in outcome.rejected {
            println!(
                "Ignored reference {} in tx {}: {}.",
                rejected.reference_pubkey,
                rejected.signature,
                format_reasons(&rejected.reasons)
            );
        }

        let mut posted_any = false;
        for deposit in outcome.matched {
            match self.control_plane.ingest_deposit(&deposit).await {
                Ok(response) => {
                    posted_any = true;
                    let mut metrics = self.metrics.lock().await;
                    metrics.posted_deposits += 1;
                    println!(
                        "Reconciled reference {} from tx {}: {}{}.",
                        deposit.reference_pubkey,
                        deposit.signature,
                        response.status,
                        response
                            .reason
                            .as_ref()
                            .map(|reason| format!(" ({reason})"))
                            .unwrap_or_default()
                    );
                }
                Err(error) => {
                    let mut metrics = self.metrics.lock().await;
                    metrics.post_errors += 1;
                    eprintln!(
                        "Failed to post matched deposit {} / {}: {error}",
                        deposit.reference_pubkey, deposit.signature
                    );
                }
            }
        }

        if posted_any {
            let mut recent = self.recent_signatures.lock().await;
            recent.insert(&context.signature);
        }
    }

    fn observe_slot(&self, slot: u64) {
        self.latest_seen_slot.fetch_max(slot, Ordering::Relaxed);
    }

    fn replay_from_slot(&self) -> Option<u64> {
        let latest_seen_slot = self.latest_seen_slot.load(Ordering::Relaxed);
        if latest_seen_slot == 0 {
            None
        } else {
            Some(latest_seen_slot.saturating_sub(1))
        }
    }
}

impl RecentSignatureCache {
    fn contains(&self, signature: &str) -> bool {
        self.seen.contains(signature)
    }

    fn insert(&mut self, signature: &str) {
        if self.seen.contains(signature) {
            return;
        }

        let owned = signature.to_string();
        self.order.push_back(owned.clone());
        self.seen.insert(owned);

        while self.order.len() > MAX_RECENT_SIGNATURES {
            if let Some(expired) = self.order.pop_front() {
                self.seen.remove(&expired);
            }
        }
    }
}

fn next_reconnect_backoff(current: Duration, max: Duration) -> Duration {
    (current * 2).min(max)
}

fn timestamp_to_utc(
    value: &yellowstone_grpc_proto::prost_types::Timestamp,
) -> Option<DateTime<Utc>> {
    DateTime::<Utc>::from_timestamp(value.seconds, value.nanos as u32)
}

fn format_reasons(reasons: &[RejectedMatchReason]) -> String {
    reasons
        .iter()
        .map(|reason| match reason {
            RejectedMatchReason::FailedTransaction => "failed_transaction",
            RejectedMatchReason::MissingUmbraProgram => "missing_umbra_program",
            RejectedMatchReason::MissingDepositInstruction => "missing_deposit_instruction",
            RejectedMatchReason::MissingTokenDelta => "missing_token_delta",
            RejectedMatchReason::MintMismatch => "mint_mismatch",
        })
        .collect::<Vec<_>>()
        .join(",")
}
