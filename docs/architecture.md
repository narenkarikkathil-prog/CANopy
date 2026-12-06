# CANopy Windows Architecture

CANopy is an Electron + React + TypeScript desktop application designed for Windows 10/11 (x64, with ARM64 support).

## Process Isolation & Security

* **Renderer (`src/`)**: Runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and a strict Content-Security-Policy (`default-src 'self'`). The renderer has **zero** direct access to Node.js, serial ports, Bluetooth, or the filesystem.
* **Typed Preload (`electron/preload.ts`)**: Exposes a minimal, strongly-typed `window.canopy` bridge (`CanopyBridgeAPI`).
* **Main Process (`electron/`)**: Owns all hardware I/O, ELM/STN command queueing, OBD/OBDb/DBC decoding, crash-safe logging, and optional local WebSocket/UDP streaming.

## Transport Layer (`electron/transports/`)

All adapters implement the unified `Transport` interface:
* **BLE (`bleTransport.ts`)**: `@stoprocent/noble` (WinRT N-API), OBD-II service UUID filtering, MTU-aware chunked writes, auto-reconnect.
* **Bluetooth Classic SPP (`serialTransport.ts`)**: `serialport` over Windows paired virtual COM ports (`BTHENUM` / `"Standard Serial over Bluetooth"`), Outgoing/Incoming detection.
* **USB Serial (`serialTransport.ts`)**: `serialport` with baud auto-detection (`115200`–`1000000`) and STN `STBR` high-speed switching.
* **Simulator (`simulatorTransport.ts`)**: Offline STN2255 / ELM327 emulator with configurable latency, error rate, and timeout injection.

## Privacy

CANopy collects **zero telemetry** and requires **no accounts**. All vehicle profiles, logs, and settings remain local in `%APPDATA%/CANopy/`.
