use crate::models::{
    AdapterCapabilities, ConnectRequest, ConnectionState, ConnectionStatusSnapshot,
    DataRateBenchmark, DiscoveredDevice, TransportKind,
};
use crate::state::AppState;
use std::collections::HashMap;
use tauri::{AppHandle, Emitter, State};

#[tauri::command]
pub async fn scan_devices(
    app: AppHandle,
    transports: Option<Vec<TransportKind>>,
) -> Result<Vec<DiscoveredDevice>, String> {
    let include_sim = transports
        .as_ref()
        .map(|t| t.contains(&TransportKind::Simulator))
        .unwrap_or(true);

    let mut devices = Vec::new();
    if include_sim {
        devices.push(DiscoveredDevice {
            id: "simulator-default".to_string(),
            name: "CANopy Virtual OBD-II Simulator".to_string(),
            transport: TransportKind::Simulator,
            rssi: None,
            address: None,
            port_path: None,
            baud_rate: None,
            vendor_id: None,
            product_id: None,
            friendly_detail: Some("Built-in Rust simulator (stub)".to_string()),
            is_bluetooth_classic: Some(false),
            bluetooth_direction_hint: None,
        });
    }

    let _ = app.emit("canopy:devices", &devices);
    Ok(devices)
}

#[tauri::command]
pub async fn connect(
    app: AppHandle,
    state: State<'_, AppState>,
    req: ConnectRequest,
) -> Result<AdapterCapabilities, String> {
    let caps = AdapterCapabilities {
        identity: "ELM327 v2.3 (Tauri Rust Stub)".to_string(),
        device_description: Some(req.device.name.clone()),
        is_stn: false,
        stn_version: None,
        protocol: req
            .profile_protocol
            .unwrap_or_else(|| "ISO 15765-4 (CAN 11/500)".to_string()),
        baud_rate: req.device.baud_rate,
        supports_at2: true,
        supports_cra: false,
        supports_l0: true,
        supports_s0: true,
        stage_timings: HashMap::new(),
        total_init_time_ms: 12.0,
    };

    {
        let mut status = state.connection_status.write().await;
        status.state = ConnectionState::Connected;
        status.device = Some(req.device.clone());
        status.remembered_device = Some(req.device);
        status.capabilities = Some(caps.clone());
        status.last_error = None;
        let _ = app.emit("canopy:status", &*status);
    }

    Ok(caps)
}

#[tauri::command]
pub async fn disconnect(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let mut status = state.connection_status.write().await;
    status.state = ConnectionState::Disconnected;
    status.device = None;
    status.capabilities = None;
    let _ = app.emit("canopy:status", &*status);
    Ok(())
}

#[tauri::command]
pub async fn reconnect_last(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<AdapterCapabilities, String> {
    let remembered = {
        let status = state.connection_status.read().await;
        status.remembered_device.clone()
    };

    match remembered {
        Some(device) => {
            connect(
                app,
                state,
                ConnectRequest {
                    device,
                    profile_protocol: None,
                    simulator_config: None,
                },
            )
            .await
        }
        None => Err("No remembered device to reconnect".to_string()),
    }
}

#[tauri::command]
pub async fn get_status(state: State<'_, AppState>) -> Result<ConnectionStatusSnapshot, String> {
    Ok(state.connection_status.read().await.clone())
}

#[tauri::command]
pub async fn send_command(cmd: String, _timeout_ms: Option<u64>) -> Result<String, String> {
    Err(format!(
        "ELM327 command '{cmd}' not yet wired in Rust backend"
    ))
}

#[tauri::command]
pub async fn run_benchmark(_sample_count: Option<u32>) -> Result<DataRateBenchmark, String> {
    Err("Benchmark not yet ported to Rust backend".to_string())
}

#[tauri::command]
pub async fn forget_remembered_device(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut status = state.connection_status.write().await;
    status.remembered_device = None;
    let _ = app.emit("canopy:status", &*status);
    Ok(())
}

#[tauri::command]
pub async fn open_windows_bluetooth_settings(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use tauri_plugin_opener::OpenerExt;
        app.opener()
            .open_url("ms-settings:bluetooth", None::<&str>)
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
    }
    Ok(())
}
