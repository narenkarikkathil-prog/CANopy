use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum TransportKind {
    Ble,
    Classic,
    Usb,
    Simulator,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ConnectionState {
    Disconnected,
    Scanning,
    Connecting,
    Initializing,
    Connected,
    Reconnecting,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredDevice {
    pub id: String,
    pub name: String,
    pub transport: TransportKind,
    pub rssi: Option<i32>,
    pub address: Option<String>,
    pub port_path: Option<String>,
    pub baud_rate: Option<u32>,
    pub vendor_id: Option<String>,
    pub product_id: Option<String>,
    pub friendly_detail: Option<String>,
    pub is_bluetooth_classic: Option<bool>,
    pub bluetooth_direction_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdapterCapabilities {
    pub identity: String,
    pub device_description: Option<String>,
    #[serde(rename = "isSTN")]
    pub is_stn: bool,
    pub stn_version: Option<String>,
    pub protocol: String,
    pub baud_rate: Option<u32>,
    #[serde(rename = "supportsAT2")]
    pub supports_at2: bool,
    #[serde(rename = "supportsCRA")]
    pub supports_cra: bool,
    pub supports_l0: bool,
    pub supports_s0: bool,
    pub stage_timings: HashMap<String, f64>,
    pub total_init_time_ms: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransportError {
    pub code: String,
    pub message: String,
    pub suggestion: String,
    pub transport: TransportKind,
    pub recoverable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ATLogEntry {
    pub id: String,
    pub timestamp: String,
    pub direction: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataRateBenchmark {
    pub latency_ms: f64,
    pub min_latency_ms: f64,
    pub max_latency_ms: f64,
    pub max_rate_hz: f64,
    pub recommended_rate_hz: f64,
    pub sample_count: u32,
    pub tested_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimulatorConfig {
    pub error_rate: f64,
    pub timeout_rate: f64,
    pub base_latency_ms: u64,
    pub adapter_profile: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectRequest {
    pub device: DiscoveredDevice,
    pub profile_protocol: Option<String>,
    pub simulator_config: Option<SimulatorConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionStatusSnapshot {
    pub state: ConnectionState,
    pub device: Option<DiscoveredDevice>,
    pub capabilities: Option<AdapterCapabilities>,
    pub last_error: Option<TransportError>,
    pub remembered_device: Option<DiscoveredDevice>,
    pub ble_available: bool,
    pub ble_unavailable_reason: Option<String>,
}

impl Default for ConnectionStatusSnapshot {
    fn default() -> Self {
        Self {
            state: ConnectionState::Disconnected,
            device: None,
            capabilities: None,
            last_error: None,
            remembered_device: None,
            ble_available: false,
            ble_unavailable_reason: Some("BLE transport not yet ported to Rust".to_string()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignalFormatSpec {
    pub bix: Option<u32>,
    pub len: u32,
    pub blsb: Option<bool>,
    pub sign: Option<bool>,
    pub add: Option<f64>,
    pub mul: Option<f64>,
    pub map: Option<HashMap<String, String>>,
    pub div: Option<f64>,
    pub min: Option<f64>,
    pub max: Option<f64>,
    pub unit: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignalDefinition {
    pub id: String,
    pub vehicle_name: String,
    pub command_name: String,
    pub header: String,
    pub mode_pid: String,
    pub formula: String,
    pub units: String,
    pub min_val: f64,
    pub max_val: f64,
    pub category: Option<String>,
    pub description: Option<String>,
    pub is_custom: Option<bool>,
    pub obdb_fmt: Option<SignalFormatSpec>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DtcEntry {
    pub code: String,
    pub category: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadinessMonitor {
    pub name: String,
    pub supported: bool,
    pub complete: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsSnapshot {
    pub vin: Option<String>,
    pub dtcs: Vec<DtcEntry>,
    pub freeze_frame: HashMap<String, f64>,
    pub readiness: Vec<ReadinessMonitor>,
    pub supported_pids: Vec<String>,
    pub fetched_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertRule {
    pub id: String,
    pub signal_id: String,
    pub signal_name: String,
    pub operator: String,
    pub threshold: f64,
    pub sound_enabled: bool,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertEvent {
    pub rule_id: String,
    pub signal_id: String,
    pub signal_name: String,
    pub value: f64,
    pub threshold: f64,
    pub operator: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryBatch {
    pub timestamp: u64,
    pub values: HashMap<String, f64>,
    pub actual_rate_hz: f64,
    pub alerts: Vec<AlertEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartTrigger {
    pub signal_id: String,
    pub operator: String,
    pub threshold: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoggerConfig {
    pub output_dir: String,
    pub format: String,
    pub max_file_size_mb: u64,
    pub max_duration_min: u64,
    pub start_trigger: Option<StartTrigger>,
    pub stop_on_disconnect: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoggerMarker {
    pub timestamp: u64,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LoggerStatus {
    pub is_recording: bool,
    pub is_armed: bool,
    pub current_file_path: Option<String>,
    pub started_at: Option<u64>,
    pub sample_count: u64,
    pub bytes_written: u64,
    pub part_index: u32,
    pub markers: Vec<LoggerMarker>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamChannelMeta {
    pub id: String,
    pub name: String,
    pub units: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamConfig {
    pub ws_enabled: bool,
    pub ws_port: u16,
    pub udp_enabled: bool,
    pub udp_host: String,
    pub udp_port: u16,
    pub udp_format: String,
    pub udp_rate_hz: u32,
    pub http_enabled: bool,
    pub http_port: u16,
    pub vehicle_name: String,
    pub channel_ids: Vec<String>,
    pub channel_meta: Option<Vec<StreamChannelMeta>>,
}

impl Default for StreamConfig {
    fn default() -> Self {
        Self {
            ws_enabled: false,
            ws_port: 8765,
            udp_enabled: false,
            udp_host: "127.0.0.1".to_string(),
            udp_port: 8766,
            udp_format: "json".to_string(),
            udp_rate_hz: 20,
            http_enabled: false,
            http_port: 8767,
            vehicle_name: String::new(),
            channel_ids: Vec::new(),
            channel_meta: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct StreamMetricsSnapshot {
    pub packets_per_sec: f64,
    #[serde(rename = "throughputKBps")]
    pub throughput_kbps: f64,
    pub active_clients: u32,
    pub errors: u64,
    pub last_packet_at: Option<u64>,
    pub last_payload_preview: String,
    pub last_binary_floats: Option<Vec<f64>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionPermissions {
    pub signals: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionManifest {
    pub api_version: u32,
    pub id: String,
    pub name: String,
    pub version: String,
    pub author: Option<String>,
    #[serde(rename = "type")]
    pub ext_type: String,
    pub signals_file: Option<String>,
    pub widget_entry: Option<String>,
    pub permissions: Option<ExtensionPermissions>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedExtension {
    pub manifest: ExtensionManifest,
    pub signals: Vec<SignalDefinition>,
    pub widget_html: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentLogEntry {
    pub file_name: String,
    pub size_bytes: u64,
    pub modified_at: u64,
    pub duration_sec: Option<f64>,
    pub signal_count: Option<u32>,
}
