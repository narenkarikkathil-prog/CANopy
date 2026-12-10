pub mod commands;
pub mod models;
pub mod state;

use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            commands::connection::scan_devices,
            commands::connection::connect,
            commands::connection::disconnect,
            commands::connection::reconnect_last,
            commands::connection::get_status,
            commands::connection::send_command,
            commands::connection::run_benchmark,
            commands::connection::forget_remembered_device,
            commands::connection::open_windows_bluetooth_settings,
            commands::telemetry::start_polling,
            commands::telemetry::stop_polling,
            commands::telemetry::set_polling_rate,
            commands::telemetry::set_alert_rules,
            commands::diagnostics::run_diagnostics,
            commands::diagnostics::clear_dtcs,
            commands::diagnostics::read_uds_did,
            commands::logger::start_recording,
            commands::logger::stop_recording,
            commands::logger::add_log_marker,
            commands::logger::get_logger_status,
            commands::logger::open_logs_folder,
            commands::logger::list_recent_logs,
            commands::logger::read_log_file,
            commands::stream::set_stream_config,
            commands::stream::get_stream_config,
            commands::stream::get_stream_metrics,
            commands::stream::send_test_packet,
            commands::app::open_popout_window,
            commands::app::list_extensions,
            commands::app::open_extensions_folder,
            commands::app::report_problem,
        ])
        .run(tauri::generate_context!())
        .expect("error while running CANopy Tauri application");
}
