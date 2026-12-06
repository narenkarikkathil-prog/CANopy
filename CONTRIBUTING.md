# Contributing to CANopy

Thank you for helping make CANopy a better open-source OBD-II & CAN diagnostic tool for Windows!

## Development Setup (Windows 10/11)

1. Install **Node.js 22+** and **Visual Studio Build Tools** (Desktop development with C++ — required only if building native serial/BLE bindings from source).
2. Clone the repository and switch to the `windows` branch:
   ```bash
   npm ci
   npm run electron:dev
   ```
3. Run checks before opening a PR:
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```

## Safety & Read-Only Policy

* **Never** enable ECU-writing, flashing, or actuator-control UDS services (`0x2E`, `0x2F`, `0x31`, `0x11`, `0x27`) by default.
* Any diagnostic action that modifies vehicle state (e.g., Mode `04` Clear DTCs) must require an explicit user confirmation flow.
* **No telemetry or accounts.** All vehicle data, logs, and settings stay local on the user's machine.

## Contributing Signal Packs

Community vehicle signal packs should validate against [`docs/schemas/signal-pack.v1.schema.json`](docs/schemas/signal-pack.v1.schema.json) and only use read-only services (`01`, `02`, `09`, `19`, `21`, `22`).
