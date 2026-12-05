# CANopy iOS Design System (MASTER)

> **Source of Truth** for the standalone native SwiftUI iOS app (`ios/CANopy`).
> Product: A precise, calm, minimal OBD-II / CAN telemetry tool for car enthusiasts and engineers on iPhone.
> Minimum Target: **iOS 17.0** (SwiftUI, SF Pro, SF Symbols, Swift Charts).

---

## 1. Visual Identity & Principles

- **Native First**: SF Pro system typography, SF Symbols, native `TabView`, native `NavigationStack` with `.searchable`, standard sheets and context menus.
- **Calm Precision**: Warm off-white paper canvas in Light Mode, warm deep charcoal in Dark Mode. No heavy drop shadows, no hairline borders around every card—group content with spacing, typography, and soft filled surfaces.
- **One Accent Color**: High-contrast warm bronze/amber tuned for ≥ 4.5:1 contrast in both Light and Dark modes.
- **Never Color Alone**: Every status (OK, Warning, Critical, Offline, Recording) pairs color with an explicit SF Symbol icon and/or text label.

---

## 2. Color Tokens (`AppTheme.Colors`)

| Token | Light | Dark | Purpose & Contrast |
|---|---|---|---|
| `background` | `#FAF9F6` | `#141210` | Primary canvas |
| `card` | `#FFFFFF` | `#1F1C19` | Primary grouped surface (no border) |
| `elevated` | `#F3EFE7` | `#2A2622` | Secondary surface / chips / nested rows |
| `track` | `#E8E2D7` | `#36312C` | Gauge tracks, dividers, progress bars |
| `textPrimary` | `#1F1B18` | `#F4F1EC` | Primary labels & live values (≥ 14:1) |
| `textMuted` | `#615B54` | `#A8A198` | Secondary labels, units, captions (≥ 6:1) |
| `accent` | `#7D4E12` | `#E0A958` | Single primary accent (≥ 6.4:1 on card) |
| `accentForeground` | `#FFFFFF` | `#141210` | Text/icon on `accent` filled controls (≥ 6.7:1) |
| `accentSoft` | `#7D4E12` @ 12% | `#E0A958` @ 16% | Soft pill/tag background |
| `ok` (`success`) | `#2D6A42` | `#52B778` | Live connected, on dashboard, normal range |
| `warning` | `#9A5B00` | `#F0A83C` | Connecting, high/low caution |
| `critical` (`error`) | `#B3261E` | `#F26B63` | Recording active, critical alert, blocked |
| `offline` | `#6B655E` | `#9E978E` | Disconnected / stale state |

---

## 3. Typography (`AppTheme.Fonts`)

- **System Font Family**: SF Pro (`.default`), SF Mono (`.monospaced`) for PIDs, headers, and hex/AT logs.
- **Dynamic Type**: Use semantic text styles (`.largeTitle`, `.title2`, `.headline`, `.body`, `.subheadline`, `.caption`, `.caption2`) so all text scales cleanly up to `accessibilityExtraExtraExtraLarge`.
- **Tabular Figures**: All live telemetry values, timers, and rates use `.monospacedDigit()` so numbers never jitter at 20 Hz.
- **No Truncated Titles**: Signal names allow up to 2 lines (`lineLimit(2)`) with `.fixedSize(horizontal: false, vertical: true)` where needed, rather than single-line ellipsis truncation.

---

## 4. Spacing & Radius Scale (8pt Grid)

### Spacing (`AppTheme.Spacing`)
- `xs`: `4` pt (tight icon-to-label gaps)
- `sm`: `8` pt (grid/row internal spacing)
- `md`: `16` pt (card padding, inter-card spacing)
- `lg`: `24` pt (section spacing, horizontal margins where appropriate)
- `xl`: `32` pt (major vertical separation)

### Corner Radii (`AppTheme.Radius`) — Continuous Curves (`.continuous`)
- `chip`: `10` pt (tags, compact pills, small buttons)
- `tile`: `16` pt (dashboard widgets, list cards)
- `card`: `20` pt (hero status cards, sheets)

---

## 5. Motion & Haptics

- **Subtle Springs**: `.spring(response: 0.3, dampingFraction: 0.82)` for adding, removing, reordering widgets, and state transitions.
- **Reduce Motion**: Check `@Environment(\.accessibilityReduceMotion)`; when enabled, use instant or simple `.opacity` transitions and disable spring movement.
- **Haptics**:
  - `Haptics.impact(.light)` / `.medium` on Connect/Disconnect, Record start/stop, Delete.
  - `Haptics.notify(.success)` on Add Signal, CSV Import success.
  - `Haptics.selection()` on vehicle/year/category/preset selection and widget reorder.

---

## 6. Layout, Navigation & Accessibility

- **Tab Bar**: Native `TabView` with 4 tabs (`Dashboard`, `Commands`, `Connection`, `Help`). All scrollable views use native `ScrollView` / `List` / `Form` so iOS automatically manages safe areas and bottom tab bar insets.
- **Touch Targets**: Minimum `44 × 44` pt on all interactive buttons and chips.
- **VoiceOver**: Every widget combines its children into a single accessible summary (`"<Name>, <Value> <Unit>, <State>"`), and icon-only buttons have explicit `.accessibilityLabel`.
- **Performance (20 Hz)**: Each widget tile only reads its own signal's value/history (isolated per-widget view) so unrelated tiles don't needlessly redraw.
