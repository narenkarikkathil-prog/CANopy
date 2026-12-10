# Changelog

All notable changes to CANopy for Windows will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.0] - 2026-12-09 (Phases 0–5 Overhaul)

### Added
- **First-Class Developer & Stream Hub**: UDP Binary (`float64`/`float32` LE) & JSON streaming, Local WebSocket server, Local REST HTTP API (`/api/v1/status`, `/signals`, `/latest`), drag-and-drop Channel Mapper, Live Payload Inspector, and dynamic Python & MATLAB/Simulink code generators.
- **12-Column Grid & Widget System**: Drag-to-swap/move, resize handles (`-W/+W`, `1R/2R`), collision avoidance, Undo/Redo (`Ctrl+Z`/`Ctrl+Y`), per-vehicle presets (`EV Telemetry`, `Tires`, `Charging`, `Minimal`), layout Duplicate/Rename/Delete/Export/Import JSON, and 10 widget types (`Big Number`, `Arc Gauge`, `SOC Ring`, `Bar`, `Sparkline`, `Multi-Series Line Chart`, `Status Pill`, `Tire Car Diagram`, `Min/Max/Avg`, `Multi-Signal Table`).
- **Widget Editor Drawer**: Right-side live-preview editor with per-widget Title/Description, Signal Binding, Style, Accent Color, Unit override, Precision (`auto`/`fixed`/`sigfig`/`scientific`), Range & Clamp, Color Zones/Thresholds, Display Smoothing (`None`/`SMA`/`EMA`), Chart options, Stale-data dimming, and Enum/Boolean value mapping.
- **Central SI Units & Precision Module (`src/shared/unitConverter.ts`)**: Internal SI/base storage with display-time conversion across 14 categories, temperature offsets, `widget > signal > custom > global` precedence, and unit tests (`tests/units.test.ts`).
- **Global AT/STN Console Drawer (`Ctrl+J`)**, **Keyboard Shortcuts Overlay (`?`)**, **UI Zoom (`Ctrl +`/`-`/`0`)**, **Window Bounds Persistence**, **First-Run Onboarding + Try Simulator**, **rAF Telemetry Batching**, and **Layout Schema Migration (`v3`/`v4` → `v5`)**.

### Changed & Removed
- Removed Raw CAN Monitor & DBC decoder.
- Replaced warm-cream/blue styles with warm near-black (`#121110`) + warm tan/amber (`#D9A55B`) design system, `lucide-react` 1.5px stroke icons, slim 64px hover/pin icon rail, custom `titleBarOverlay` header with iOS-style connection pill popover, and Comfortable/Compact density toggle.
- Consolidated 8 pages: `Dashboard`, `Signals` (4-column sticky table + detail side panel + formula tester), `Record & Replay` (playback 0.25×–8×, multi-signal overlay, load into dashboard), `Connection` (3-step stepper), `Diagnostics` (collapsible PIDs), `Developer`, `Settings`, and `Help` (searchable).

### Fixed
- Fixed `uPlot` time-series x-axis (`-30s ... now` relative time + Y-axis autoscale), widget signal binding, boolean/enum status rendering, `Aux 12V battery age` (`224027`) simulation & humanized duration formatting, bottom-right auto-dismissing toasts, alarm threshold defaults, duplicate AT/STN console logs, and widget drag-swap return behavior.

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
