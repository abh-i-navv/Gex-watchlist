# Gex Watchlist

<p align="center">
  <img src="build/appicon.png" alt="Gex Watchlist Logo" width="96" />
</p>

A desktop options gamma exposure (GEX) and key-levels terminal built with **Wails (Go)** and **React + TypeScript**, powered by the [TanukiTrade Gamma API](https://tanukitrade.com/docs/api/gamma).

## Features

- **0DTE Standard Watchlist**: Concurrently tracks `/ES1`, `/NQ1`, `QQQ`, and `SPY` (`0DTE`) with both **Refresh All** and per-card **↻** refresh controls.
- **Custom Symbol & Expiry Lookup**: Query any ticker or mapped future (`/ES1`, `SPX`, `NVDA`, `TSLA`, etc.) using expiry aliases (`0`, `w1`–`w4`, `M1`–`M3`, `1`, `ALL`) or a specific `YYYY-MM-DD` date, with 1-click quick symbol chips.
- **Primary & Secondary Key Levels**:
  - Displays `P1`, `pT`, `HVL` (Gamma Flip), `cT`, and `C1` with strike, point & percentage distance from spot, and GEX weight.
  - Expandable **Secondary Levels** drawer (`P2`, `P3`, `C2`, `C3`, tail labels, etc.).
  - **Click-to-copy** on any strike price.
- **Gamma Profile & Visual Ladder**:
  - Shows classified profile state (`POS` / `NEG`), polarity, OI share %, and confluence strikes.
  - Multi-marker gamma ladder plotting `P1`–`C1` and live `Spot` position, plus an `Above HVL` / `Below HVL` indicator.
- **Calculation Mode & Auto-Refresh**:
  - Toggle between `Standalone` (default) and `Cumulative` calculation methods.
  - Optional auto-refresh with a customizable interval in seconds (default `5s`).
- **SQLite Preference Persistence**: Automatically saves your calculation mode, auto-refresh toggle & interval, and pinned custom lookups to `%AppData%\gex-watchlist\preferences.db` (pure-Go `modernc.org/sqlite`, no CGO required).

## Prerequisites

- [Go](https://go.dev/dl/) (1.23+)
- [Node.js](https://nodejs.org/) (18+) & npm
- [Wails CLI v2](https://wails.io/docs/gettingstarted/installation):
  ```powershell
  go install github.com/wailsapp/wails/v2/cmd/wails@latest
  ```
- A TanukiTrade API key

## Setup

1. Clone the repository:
   ```powershell
   git clone https://github.com/abh-i-navv/Gex-watchlist.git
   cd Gex-watchlist
   ```

2. Create a `.env` file in the project root from `.env.example` and add your API key:
   ```env
   TANUKI_API=your_api_key_here
   ```
   *(`.env` is gitignored and never committed.)*

3. Ensure Go's `bin` directory is in your `PATH` (Windows PowerShell):
   ```powershell
   $env:PATH += ";$(go env GOPATH)\bin"
   ```

## Running & Building

- **Live Development** (hot reload):
  ```powershell
  wails dev
  ```

- **Production Build**:
  ```powershell
  wails build
  ```
  Outputs `build/bin/gex-watchlist.exe`. The app automatically searches parent directories for `.env`, so it can be launched directly from `build/bin/`.

- **Run Tests**:
  ```powershell
  go test -v ./...
  ```

## Project Structure

```text
├── app.go                  # Wails backend bindings & .env discovery
├── main.go                 # Wails app entrypoint & window configuration
├── tanuki/
│   ├── client.go           # TanukiTrade REST API client (/gamma/*)
│   └── client_test.go      # API client unit tests
├── storage/
│   ├── prefs.go            # SQLite preferences store (modernc.org/sqlite)
│   └── prefs_test.go       # Preferences persistence tests
├── frontend/
│   └── src/
│       ├── App.tsx         # Main dashboard, controls, watchlist & lookups
│       ├── App.css         # Dark terminal styling
│       └── components/
│           └── GammaCard.tsx
└── build/
    └── appicon.png         # Application icon
```
