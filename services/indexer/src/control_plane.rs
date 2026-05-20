use crate::yellowstone::matcher::MatchedDeposit;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Clone)]
pub struct ControlPlaneClient {
    client: Client,
    base_url: String,
    service_token: Option<String>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct ActiveReference {
    pub reference_pubkey: String,
}

#[derive(Debug, Deserialize)]
pub struct ActiveReferencesResponse {
    pub references: Vec<ActiveReference>,
}

#[derive(Debug, Deserialize)]
pub struct IngestDepositResponse {
    pub status: String,
    pub reason: Option<String>,
}

#[derive(Debug, Serialize)]
struct IngestDepositRequest<'a> {
    reference_pubkey: &'a str,
    signature: &'a str,
    slot: String,
    block_time: String,
    payer_wallet: Option<&'a str>,
    umbra_program_id: &'a str,
    mint: Option<&'a str>,
    amount_base_units: Option<&'a str>,
    validation_status: &'a str,
    raw_transaction: serde_json::Value,
}

impl ControlPlaneClient {
    pub fn new(base_url: String, service_token: Option<String>) -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(10))
            .build()
            .expect("control plane HTTP client should build");

        Self {
            client,
            base_url: base_url.trim_end_matches('/').to_string(),
            service_token,
        }
    }

    pub async fn fetch_active_references(&self) -> Result<Vec<ActiveReference>, reqwest::Error> {
        let url = format!("{}/internal/indexer/active-references", self.base_url);
        let response = self
            .with_internal_auth(self.client.get(url))
            .send()
            .await?
            .error_for_status()?
            .json::<ActiveReferencesResponse>()
            .await?;

        Ok(response.references)
    }

    pub async fn ingest_deposit(
        &self,
        deposit: &MatchedDeposit,
    ) -> Result<IngestDepositResponse, reqwest::Error> {
        let url = format!("{}/internal/indexer/umbra-deposits", self.base_url);
        self.with_internal_auth(self.client.post(url))
            .json(&IngestDepositRequest {
                reference_pubkey: &deposit.reference_pubkey,
                signature: &deposit.signature,
                slot: deposit.slot.to_string(),
                block_time: deposit.block_time.to_rfc3339(),
                payer_wallet: deposit.payer_wallet.as_deref(),
                umbra_program_id: &deposit.umbra_program_id,
                mint: deposit.mint.as_deref(),
                amount_base_units: deposit.amount_base_units.as_deref(),
                validation_status: "matched",
                raw_transaction: deposit.raw_transaction.clone(),
            })
            .send()
            .await?
            .error_for_status()?
            .json::<IngestDepositResponse>()
            .await
    }

    fn with_internal_auth(&self, builder: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        if let Some(token) = &self.service_token {
            builder.header("x-service-token", token)
        } else {
            builder
        }
    }
}
