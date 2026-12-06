# Changelog

All notable changes to CANopy for Windows will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-06

### Added
- **Unified Transport Layer (`electron/transports/`)**: Main-process `Transport` interface with BLE (`@stoprocent/noble` WinRT), Bluetooth Classic SPP & USB (`serialport` with baud auto-detect & STN `STBR`), and offline STN2255/ELM327 Simulator.
- **ELM/STN Client (`electron/elm/elmClient.ts`)**: Serialized command queue, `>` prompt framing, `ATI`-first init sequence, STN detection, and built-in requests/second benchmark.
- **Professional Telemetry & Diagnostics**:
  - Customizable multi-layout Dashboard with `uPlot` canvas charts, ring buffers, fullscreen Dash (`F11`), and multi-monitor pop-out windows.
  - Raw CAN Monitor with changing-byte highlights and `.dbc` file signal decoding.
  - Diagnostics view (VIN, Stored/Pending/Permanent DTCs, Readiness Monitors, Supported PIDs, Read-Only UDS `0x22`, and safety-confirmed Mode `04` Clear DTCs).
  - Crash-safe incremental CSV/JSONL logging with auto-split, start triggers, and markers, plus Replay & PNG export.
  - Threshold alarms with sound, local WebSocket/UDP live stream, headless CLI logger, `Ctrl+K` Command Palette, and Light/Dark/System/High-Contrast themes.
- **Openness & Packaging**: MIT license, `/docs` format specs & JSON schema, sandboxed `<iframe>` extension host (`apiVersion: 1`), ESLint/Prettier, Vitest + Playwright Electron smoke tests, and Windows NSIS/Portable + `electron-updater` release workflow.
