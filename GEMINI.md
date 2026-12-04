# CANopy Cross-Platform Agent Guide

CANopy uses a shared React + TypeScript + Vite codebase (`src/`) packaged for **iOS** (Capacitor + Xcode in `ios/`) and **Windows** (Electron in `electron/`).

## Rules
- Apply Swift/iOS rules in `.agent/rules/` when editing native iOS Swift files under `ios/` or preparing App Store builds.
- Apply Windows Fluent Design & packaging skills (`winui-design`, `winappcli`) when editing Windows UI or packaging under `electron/`.

## Skills
Skills in `.agents/skills/` — each has a `SKILL.md` with instructions (including `app-store-preflight`, `ui-ux-pro-max`, `accessibility`, `asc-*`, `winui-design`, and `winappcli`).

## MCP Servers
Configure `apple-auth` MCP server from `scripts/apple-auth-mcp-server.py` for Apple Developer Portal authentication.
