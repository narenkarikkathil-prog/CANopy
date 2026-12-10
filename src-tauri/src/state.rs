use crate::models::{
    AlertRule, ConnectionStatusSnapshot, LoggerStatus, StreamConfig, StreamMetricsSnapshot,
};
use tokio::sync::RwLock;

pub struct AppState {
    pub connection_status: RwLock<ConnectionStatusSnapshot>,
    pub polling_active: RwLock<bool>,
    pub polling_rate_hz: RwLock<f64>,
    pub alert_rules: RwLock<Vec<AlertRule>>,
    pub logger_status: RwLock<LoggerStatus>,
    pub stream_config: RwLock<StreamConfig>,
    pub stream_metrics: RwLock<StreamMetricsSnapshot>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            connection_status: RwLock::new(ConnectionStatusSnapshot::default()),
            polling_active: RwLock::new(false),
            polling_rate_hz: RwLock::new(10.0),
            alert_rules: RwLock::new(Vec::new()),
            logger_status: RwLock::new(LoggerStatus::default()),
            stream_config: RwLock::new(StreamConfig::default()),
            stream_metrics: RwLock::new(StreamMetricsSnapshot::default()),
        }
    }
}
