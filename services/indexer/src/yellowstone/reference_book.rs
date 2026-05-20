use crate::control_plane::ActiveReference;
use std::collections::{HashMap, HashSet};

#[derive(Clone, Debug, Eq, PartialEq, Hash)]
pub enum ReferenceMentionSource {
    AccountKey,
    Memo,
    Log,
    InstructionData,
}

#[derive(Clone, Debug)]
pub struct ReferenceMention {
    pub reference_pubkey: String,
    pub sources: Vec<ReferenceMentionSource>,
}

#[derive(Clone, Default)]
pub struct ReferenceBook {
    by_pubkey: HashMap<String, ActiveReference>,
    by_raw_hex: HashMap<String, String>,
}

impl ReferenceBook {
    pub fn new(references: Vec<ActiveReference>) -> Self {
        let mut book = Self::default();
        for reference in references {
            book.insert(reference);
        }
        book
    }

    pub fn len(&self) -> usize {
        self.by_pubkey.len()
    }

    pub fn find_in_account_keys(&self, account_keys: &[String]) -> Vec<ReferenceMention> {
        let mut matches = HashMap::<String, HashSet<ReferenceMentionSource>>::new();
        for account_key in account_keys {
            if self.by_pubkey.contains_key(account_key) {
                matches
                    .entry(account_key.clone())
                    .or_default()
                    .insert(ReferenceMentionSource::AccountKey);
            }
        }
        to_mentions(matches)
    }

    pub fn find_in_text(
        &self,
        text: &str,
        source: ReferenceMentionSource,
    ) -> Vec<ReferenceMention> {
        let mut matches = HashMap::<String, HashSet<ReferenceMentionSource>>::new();
        for candidate in text.split(|ch: char| !is_base58_char(ch)) {
            if candidate.len() < 32 || candidate.len() > 44 {
                continue;
            }
            if self.by_pubkey.contains_key(candidate) {
                matches
                    .entry(candidate.to_string())
                    .or_default()
                    .insert(source.clone());
            }
        }
        to_mentions(matches)
    }

    pub fn find_in_instruction_data(&self, data: &[u8]) -> Vec<ReferenceMention> {
        if data.len() < 32 {
            return vec![];
        }

        let mut matches = HashMap::<String, HashSet<ReferenceMentionSource>>::new();
        let hex = hex::encode(data);
        for offset in (0..=hex.len().saturating_sub(64)).step_by(2) {
            if let Some(reference_pubkey) = self.by_raw_hex.get(&hex[offset..offset + 64]) {
                matches
                    .entry(reference_pubkey.clone())
                    .or_default()
                    .insert(ReferenceMentionSource::InstructionData);
            }
        }
        to_mentions(matches)
    }

    fn insert(&mut self, reference: ActiveReference) {
        if let Ok(bytes) = bs58::decode(&reference.reference_pubkey).into_vec() {
            if bytes.len() == 32 {
                self.by_raw_hex
                    .insert(hex::encode(bytes), reference.reference_pubkey.clone());
            }
        }

        self.by_pubkey
            .insert(reference.reference_pubkey.clone(), reference);
    }
}

pub fn merge_mentions(mentions: Vec<ReferenceMention>) -> Vec<ReferenceMention> {
    let mut map = HashMap::<String, HashSet<ReferenceMentionSource>>::new();
    for mention in mentions {
        let entry = map.entry(mention.reference_pubkey).or_default();
        for source in mention.sources {
            entry.insert(source);
        }
    }
    to_mentions(map)
}

pub fn mention_sources_to_strings(sources: &[ReferenceMentionSource]) -> Vec<&'static str> {
    sources
        .iter()
        .map(|source| match source {
            ReferenceMentionSource::AccountKey => "account_key",
            ReferenceMentionSource::Memo => "memo",
            ReferenceMentionSource::Log => "log",
            ReferenceMentionSource::InstructionData => "instruction_data",
        })
        .collect()
}

fn to_mentions(matches: HashMap<String, HashSet<ReferenceMentionSource>>) -> Vec<ReferenceMention> {
    matches
        .into_iter()
        .map(|(reference_pubkey, sources)| ReferenceMention {
            reference_pubkey,
            sources: sources.into_iter().collect(),
        })
        .collect()
}

fn is_base58_char(ch: char) -> bool {
    matches!(
        ch,
        '1'..='9' | 'A'..='H' | 'J'..='N' | 'P'..='Z' | 'a'..='k' | 'm'..='z'
    )
}
