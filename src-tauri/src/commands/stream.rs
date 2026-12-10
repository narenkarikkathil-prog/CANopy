use crate::models::{StreamConfig, StreamMetricsSnapshot};
use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub async fn set_stream_config(
    state: State<'_, AppState>,
    config: StreamConfig,
) -> Result<StreamConfig, String> {
    let mut cfg = state.stream_config.write().await;
    *cfg = config.clone();
    Ok(config)
}

#[tauri::command]
pub async fn get_stream_config(state: State<'_, AppState>) -> Result<StreamConfig, String> {
    Ok(state.stream_config.read().await.clone())
}

#[tauri::command]
pub async fn get_stream_metrics(
    state: State<'_, AppState>,
) -> Result<StreamMetricsSnapshot, String> {
    Ok(state.stream_metrics.read().await.clone())
}

#[tauri::command]
pub async fn send_test_packet(
    state: State<'_, AppState>,
) -> Result<StreamMetricsSnapshot, String> {
    Ok(state.stream_metrics.read().await.clone())
}
