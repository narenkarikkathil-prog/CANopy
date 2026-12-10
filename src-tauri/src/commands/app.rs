use crate::models::LoadedExtension;
use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};

#[tauri::command]
pub async fn open_popout_window(
    app: AppHandle,
    layout_id: Option<String>,
) -> Result<(), String> {
    let label = format!(
        "popout-{}",
        layout_id.as_deref().unwrap_or("default")
    );
    let url = match layout_id {
        Some(id) => format!("index.html?popout=1&layout={id}"),
        None => "index.html?popout=1".to_string(),
    };

    WebviewWindowBuilder::new(&app, label, WebviewUrl::App(url.into()))
        .title("CANopy — Popout Dash")
        .inner_size(960.0, 640.0)
        .min_inner_size(480.0, 360.0)
        .build()
        .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub async fn list_extensions() -> Result<Vec<LoadedExtension>, String> {
    Ok(Vec::new())
}

#[tauri::command]
pub async fn open_extensions_folder() -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub async fn report_problem(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url("https://github.com/NarenKarthikBM/CANopy/issues", None::<&str>)
        .map_err(|e| e.to_string())
}
