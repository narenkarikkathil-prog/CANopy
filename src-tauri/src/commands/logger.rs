use crate::models::{LoggerConfig, LoggerMarker, LoggerStatus, RecentLogEntry};
use crate::state::AppState;
use tauri::{AppHandle, Emitter, State};

#[tauri::command]
pub async fn start_recording(
    app: AppHandle,
    state: State<'_, AppState>,
    _config: Option<serde_json::Value>,
) -> Result<LoggerStatus, String> {
    let mut logger = state.logger_status.write().await;
    logger.is_recording = true;
    let _ = app.emit("canopy:logger-status", &*logger);
    Ok(logger.clone())
}

#[tauri::command]
pub async fn stop_recording(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<LoggerStatus, String> {
    let mut logger = state.logger_status.write().await;
    logger.is_recording = false;
    logger.is_armed = false;
    let _ = app.emit("canopy:logger-status", &*logger);
    Ok(logger.clone())
}

#[tauri::command]
pub async fn add_log_marker(
    app: AppHandle,
    state: State<'_, AppState>,
    label: String,
) -> Result<LoggerStatus, String> {
    let mut logger = state.logger_status.write().await;
    logger.markers.push(LoggerMarker {
        timestamp: 0,
        label,
    });
    let _ = app.emit("canopy:logger-status", &*logger);
    Ok(logger.clone())
}

#[tauri::command]
pub async fn get_logger_status(state: State<'_, AppState>) -> Result<LoggerStatus, String> {
    Ok(state.logger_status.read().await.clone())
}

#[tauri::command]
pub async fn open_logs_folder() -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub async fn list_recent_logs() -> Result<Vec<RecentLogEntry>, String> {
    Ok(Vec::new())
}

#[tauri::command]
pub async fn read_log_file(_file_name: String) -> Result<String, String> {
    Err("Log file reading not yet ported to Rust backend".to_string())
}

#[allow(dead_code)]
fn _keep_logger_config(_cfg: LoggerConfig) {}
