use crate::models::{AlertRule, SignalDefinition};
use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub async fn start_polling(
    state: State<'_, AppState>,
    _signals: Vec<SignalDefinition>,
    rate_hz: f64,
) -> Result<(), String> {
    *state.polling_active.write().await = true;
    *state.polling_rate_hz.write().await = rate_hz;
    Ok(())
}

#[tauri::command]
pub async fn stop_polling(state: State<'_, AppState>) -> Result<(), String> {
    *state.polling_active.write().await = false;
    Ok(())
}

#[tauri::command]
pub async fn set_polling_rate(state: State<'_, AppState>, rate_hz: f64) -> Result<(), String> {
    *state.polling_rate_hz.write().await = rate_hz;
    Ok(())
}

#[tauri::command]
pub async fn set_alert_rules(
    state: State<'_, AppState>,
    rules: Vec<AlertRule>,
) -> Result<(), String> {
    *state.alert_rules.write().await = rules;
    Ok(())
}
