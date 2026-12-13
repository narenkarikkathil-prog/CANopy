export const IPC_CHANNELS = {
  SCAN: 'canopy:scan',
  CONNECT: 'canopy:connect',
  DISCONNECT: 'canopy:disconnect',
  RECONNECT_LAST: 'canopy:reconnect-last',
  STATUS: 'canopy:status',
  SEND_COMMAND: 'canopy:send-command',
  BENCHMARK: 'canopy:benchmark',
  FORGET_DEVICE: 'canopy:forget-device',
  OPEN_BT_SETTINGS: 'canopy:open-bt-settings',

  START_POLLING: 'canopy:start-polling',
  STOP_POLLING: 'canopy:stop-polling',
  SET_POLLING_RATE: 'canopy:set-polling-rate',
  SET_ALERT_RULES: 'canopy:set-alert-rules',

  RUN_DIAGNOSTICS: 'canopy:run-diagnostics',
  CLEAR_DTCS: 'canopy:clear-dtcs',
  READ_UDS_DID: 'canopy:read-uds-did',

  START_RECORDING: 'canopy:start-recording',
  STOP_RECORDING: 'canopy:stop-recording',
  ADD_LOG_MARKER: 'canopy:add-log-marker',
  LOGGER_STATUS: 'canopy:logger-status',
  OPEN_LOGS_FOLDER: 'canopy:open-logs-folder',
  GET_LOGS_DIR: 'canopy:get-logs-dir',
  SELECT_LOGS_DIR: 'canopy:select-logs-dir',
  RESET_LOGS_DIR: 'canopy:reset-logs-dir',
  LIST_LOGS: 'canopy:list-logs',
  READ_LOG: 'canopy:read-log',

  SET_STREAM_CONFIG: 'canopy:set-stream-config',
  GET_STREAM_CONFIG: 'canopy:get-stream-config',
  GET_STREAM_METRICS: 'canopy:get-stream-metrics',
  SEND_TEST_PACKET: 'canopy:send-test-packet',

  OPEN_POPOUT: 'canopy:open-popout',
  LIST_EXTENSIONS: 'canopy:list-extensions',
  OPEN_EXTENSIONS_FOLDER: 'canopy:open-extensions-folder',

  // Events (main -> renderer)
  EVENT_STATUS: 'canopy:status',
  EVENT_DEVICES: 'canopy:devices',
  EVENT_LOG: 'canopy:log',
  EVENT_ERROR: 'canopy:error',
  EVENT_TELEMETRY_BATCH: 'canopy:telemetry-batch',
  EVENT_LOGGER_STATUS: 'canopy:logger-status',
} as const;
