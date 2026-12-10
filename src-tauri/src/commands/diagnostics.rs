use crate::models::DiagnosticsSnapshot;
use std::collections::HashMap;

#[tauri::command]
pub async fn run_diagnostics() -> Result<DiagnosticsSnapshot, String> {
    Ok(DiagnosticsSnapshot {
        vin: None,
        dtcs: Vec::new(),
        freeze_frame: HashMap::new(),
        readiness: Vec::new(),
        supported_pids: Vec::new(),
        fetched_at: 0,
    })
}

#[tauri::command]
pub async fn clear_dtcs(confirm_token: String) -> Result<bool, String> {
    if confirm_token != "CONFIRM_CLEAR_DTCS" {
        return Err("Confirmation token mismatch".to_string());
    }
    Err("DTC clearing not yet ported to Rust backend".to_string())
}

#[tauri::command]
pub async fn read_uds_did(_header: String, _did_hex: String) -> Result<String, String> {
    Err("UDS DID reading not yet ported to Rust backend".to_string())
}
