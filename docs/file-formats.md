# CANopy File Formats

## 1. Telemetry Session Logs (CSV)

Written incrementally by `SessionLogger` in `%APPDATA%/CANopy/logs/`:
```csv
Timestamp (ISO),Elapsed Time (s),Timestamp (ms),Marker,std-010c,std-010d
2026-12-06T16:45:01.120Z,0.000,1796575501120,,1500,45
2026-12-06T16:45:01.220Z,0.100,1796575501220,"WOT Pull",4200,80
```
* **Auto-split**: Large sessions roll into `-part2.csv`, `-part3.csv`, etc.
* **Markers**: Saved both inline in the `Marker` column and in `<logfile>.markers.json`.

## 2. Telemetry Session Logs (JSONL)

One JSON object per line:
```json
{"timestamp":1796575501120,"iso":"2026-12-06T16:45:01.120Z","elapsedSec":0.1,"marker":"WOT Pull","values":{"std-010c":4200}}
```

## 3. Signal Pack JSON (`signals.json`)

Validated against [`schemas/signal-pack.v1.schema.json`](schemas/signal-pack.v1.schema.json). Only read-only services (`01`, `02`, `09`, `19`, `21`, `22`) are permitted.

## 4. Dashboard Layouts (`localStorage: canopy_desktop_layouts`)

Array of `DashboardLayout` objects:
```json
[
  {
    "id": "default-street",
    "name": "Street / Daily",
    "widgets": [
      { "id": "w-rpm", "type": "gauge", "signalId": "std-010c", "colSpan": 1, "min": 0, "max": 7000 }
    ]
  }
]
```

## 5. DBC Files (`.dbc`)

Standard Vector CAN database text format (`BO_` message definitions and `SG_` signal bit-field definitions supporting Intel `@1` and Motorola `@0` byte order).
