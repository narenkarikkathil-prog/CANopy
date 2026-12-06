# CANopy Extension API (`apiVersion: 1`)

Extensions live in `%APPDATA%/CANopy/extensions/<extension-id>/`.

## Manifest (`canopy-extension.json`)

```json
{
  "apiVersion": 1,
  "id": "example-boost-gauge",
  "name": "Boost Gauge & Signals",
  "version": "1.0.0",
  "author": "Community Contributor",
  "type": "hybrid",
  "signalsFile": "signals.json",
  "widgetEntry": "widget/index.html",
  "permissions": {
    "signals": ["std-010c", "std-010b"]
  }
}
```

## Security Model

1. **No Node.js or IPC Access**: Custom widgets render inside `<iframe sandbox="allow-scripts">` (without `allow-same-origin`) and a strict CSP (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'`).
2. **Read-Only Telemetry Push**: The host sends `postMessage` frames to the widget at ~30 fps containing only the signals listed in `permissions.signals`:
   ```json
   {
     "apiVersion": 1,
     "type": "telemetry",
     "timestamp": 1796575501120,
     "unitSystem": "metric",
     "values": { "std-010c": 2450 }
   }
   ```
3. **Read-Only Signal Packs**: Signal packs are validated against `docs/schemas/signal-pack.v1.schema.json` and rejected if any command uses a non-read-only service ID.
