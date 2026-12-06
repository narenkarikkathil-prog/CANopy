# Changelog

All notable changes to CANopy for Windows will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-06 (Quality Overhaul)

### Changed & Restructured
- **Clean Architecture (`src/main`, `src/preload`, `src/shared`, `src/renderer`)**: Consolidated Electron main process, sandbox-safe preload bridge, `zod`-validated IPC schemas, shared pure decoders, and feature-based React renderer folders.
- **Dead-Code Removal**: Removed ~4,500+ lines of unused legacy Web Bluetooth, Web Serial, Capacitor, and old mobile dashboard code.
- **UI/UX Redesign (`src/renderer/styles/tokens.css`)**: Added consolidated design tokens (Warm Cream, Espresso Dark, High-Contrast, System), `ToastHost` notifications, hover/focus widget card controls, `Edit Layout` toggle, 2-step Connection flow, collapsible AT/STN console drawer with Copy/Clear, and designed empty states.
- **Performance**: Added `React.lazy()` code-splitting for secondary views (main JS chunk reduced from 626.49 kB to 555.68 kB) and in-place bounded ring buffers (300 ticks × 12 signals processed in 100.7 ms).

### Fixed
- Fixed polling rate pacing and separated `Target Hz` vs `Measured Hz` readouts in `TelemetryEngine` and `DesktopDashboardView`.
- Fixed `DEFAULT_LAYOUTS` duplicate `std-010c` widgets, raw signal ID titles, `"Waiting for data…"` placeholders, and uniform card heights/bar labels.
- Fixed `CommandLibraryTable` "+ Card" wiring (`useWorkspaceStore`) and applied active `unitSystem` conversions (`Metric` / `Imperial`) across Signals.
- Fixed `TopHeader` to show the actual connected adapter name and moved `Search (Ctrl+K)` into the top header so it never overlaps content.
- Fixed responsive layout below `1000px` (icon-only sidebar collapse) and distinct `.nav-item.active` / `:focus-visible` states.
- Fixed truncated alert signal `<select>`, CAN ID filter input, and `Range` cell wrapping.
- Rewrote `HelpView` exclusively for Windows 10/11 desktop.
- Fixed `TelemetryEngine.pollLoop()` generation token race and `BleTransport` reconnect timer cleanup.

## [0.1.0] - 2026-12-06

### Added
- Initial Windows desktop release with BLE (`@stoprocent/noble`), Classic SPP & USB (`serialport`), Simulator, ELM/STN client, `uPlot` dashboard, Raw CAN Monitor + DBC, Diagnostics, Crash-Safe CSV/JSONL Logger, Replay, Alerts, WebSocket/UDP streams, CLI, and `electron-builder` packaging.
