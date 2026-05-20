use std::env;

const MAINNET_UMBRA_PROGRAM_ID: &str = "UMBRAD2ishebJTcgCLkTkNUx1v3GyoAgpTRPeWoLykh";
const MAINNET_USDC_MINT: &str = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

#[derive(Clone)]
pub struct AppConfig {
    pub laserstream_url: Option<String>,
    pub laserstream_token: Option<String>,
    pub control_plane_api_url: String,
    pub control_plane_service_token: Option<String>,
    pub umbra_program_id: String,
    pub usdc_mint: String,
    pub commitment: Commitment,
    pub include_failed_transactions: bool,
    pub active_reference_refresh_ms: u64,
    pub reconnect_initial_ms: u64,
    pub reconnect_max_ms: u64,
    pub metrics_interval_ms: u64,
    pub from_slot: Option<u64>,
    pub debug_stream_logs: bool,
    pub debug_parsed_updates: bool,
}

#[derive(Clone, Copy)]
pub enum Commitment {
    Processed,
    Confirmed,
    Finalized,
}

impl Commitment {
    pub fn from_env() -> Self {
        match env::var("LASERSTREAM_COMMITMENT")
            .unwrap_or_else(|_| "confirmed".to_string())
            .to_lowercase()
            .as_str()
        {
            "processed" => Self::Processed,
            "finalized" => Self::Finalized,
            _ => Self::Confirmed,
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Processed => "processed",
            Self::Confirmed => "confirmed",
            Self::Finalized => "finalized",
        }
    }
}

impl AppConfig {
    pub fn from_env() -> Self {
        Self {
            laserstream_url: env_string("LASERSTREAM_URL"),
            laserstream_token: env_string("LASERSTREAM_TOKEN"),
            control_plane_api_url: env_string("CONTROL_PLANE_API_URL")
                .or_else(|| env_string("STEALTHPAY_API_ORIGIN"))
                .unwrap_or_else(|| "http://127.0.0.1:4000".to_string()),
            control_plane_service_token: env_string("STEALTHPAY_INTERNAL_TOKEN")
                .or_else(|| env_string("CONTROL_PLANE_SERVICE_TOKEN")),
            umbra_program_id: env_string("UMBRA_PROGRAM_ID")
                .or_else(|| env_string("NEXT_PUBLIC_UMBRA_PROGRAM_ID"))
                .unwrap_or_else(|| MAINNET_UMBRA_PROGRAM_ID.to_string()),
            usdc_mint: env_string("USDC_MINT")
                .or_else(|| env_string("NEXT_PUBLIC_USDC_MINT"))
                .unwrap_or_else(|| MAINNET_USDC_MINT.to_string()),
            commitment: Commitment::from_env(),
            include_failed_transactions: env_bool("INDEXER_INCLUDE_FAILED_TRANSACTIONS", false),
            active_reference_refresh_ms: env_u64("INDEXER_ACTIVE_REFERENCE_REFRESH_MS", 10_000),
            reconnect_initial_ms: env_u64("INDEXER_RECONNECT_INITIAL_MS", 1_000),
            reconnect_max_ms: env_u64("INDEXER_RECONNECT_MAX_MS", 15_000),
            metrics_interval_ms: env_u64("INDEXER_METRICS_INTERVAL_MS", 30_000),
            from_slot: env_string("LASERSTREAM_FROM_SLOT").and_then(|value| value.parse().ok()),
            debug_stream_logs: env_bool("INDEXER_DEBUG_STREAM", false),
            debug_parsed_updates: env_bool("INDEXER_DEBUG_PARSED", false),
        }
    }
}

fn env_string(name: &str) -> Option<String> {
    env::var(name).ok().and_then(|value| {
        let trimmed = value.trim().to_string();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        }
    })
}

fn env_bool(name: &str, fallback: bool) -> bool {
    env_string(name)
        .map(|value| matches!(value.as_str(), "1" | "true" | "TRUE" | "yes" | "YES"))
        .unwrap_or(fallback)
}

fn env_u64(name: &str, fallback: u64) -> u64 {
    env_string(name)
        .and_then(|value| value.parse::<u64>().ok())
        .filter(|value| *value > 0)
        .unwrap_or(fallback)
}
