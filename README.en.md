# LianShu · RelayHub

**A local control center for managing multiple AI API relay sites (new-api / one-api / sub2api).**
Single Go binary with an embedded web UI. On Windows it runs in a native WebView2 window; on Linux and macOS it serves over HTTP.

> Intended only for managing relay-site accounts that you own. Respect each site's terms of service. Do not use it for bulk registration, credential stuffing, or any unauthorized access.

English | [中文](README.md)

---

## Overview

RelayHub (联枢, "the pivot") ties several relay sites into one local dashboard: one place to see balances, usage, prices and health across every site, with all credentials encrypted at rest in a local SQLite database.

Everything ships as one binary (`CGO_ENABLED=0`). The web console, the model-square SPA and the static assets are embedded via `go:embed`, so end users never need Node or a C toolchain.

---

## Features

| Module | What it does |
| --- | --- |
| **Batch login** | Address + account + password. Auto-detects new-api / sub2api, reads site name, logo/favicon and account info. Supports single-line, CSV and JSON import. |
| **Balance & usage** | Syncs balance, today's spend, last 7 days and lifetime usage every 5 minutes; normalizes to one currency via per-site exchange rates. |
| **Call records** | Incremental pull of consumption logs into local storage; searchable by site / model / date. |
| **Check-in** | Detects whether a site offers daily check-in and whether it is already done; manual one-click check-in, optional automatic check-in. |
| **Models & pricing** | Fetched on login, refreshed daily at 01:00; cross-site price comparison. |
| **Model square** | Reuses the New API pricing front-end (standalone React page); aggregates quotes per model with filtering, sorting, card/table views and a per-site quote drawer. |
| **Dashboard** | Today's spend, total balance, 7-day trend, top-10 models, top-5 sites, check-in summary. |
| **Usage profile** | First 7 days form the baseline, weekday and weekend modeled separately; deviations within threshold are accepted into the profile, anomalous days are rejected. |
| **Batch password rotation** | Generates 20-character strong passwords and writes them back. Preview and multi-select. **Off by default, manual-trigger only — the scheduler never rotates passwords on its own.** |
| **Cloudflare** | Auto-detects local Chrome/Edge and uses Rod + stealth to pass Cloudflare / Turnstile, reusing cookies; tls-client emulates browser fingerprints; optional FlareSolverr acceleration; manual cookie / access-token fallback. |
| **Domain rules** | Per-domain-suffix overrides for API paths, HTTP methods, quota units, pricing modes and headers. All `disabled` by default. |

---

## Tech stack

- **Go 1.26+**, builds with `CGO_ENABLED=0`
- **net/http** with Go 1.22 routing patterns, REST API
- **modernc.org/sqlite** — pure-Go SQLite, no CGO
- **bogdanfinn/tls-client** — uTLS browser fingerprint emulation
- **go-rod/rod + stealth** — drives your local Chrome/Edge to solve Cloudflare / Turnstile and return tokens & cookies
- **jchv/go-webview2** — native Windows WebView2 window, pure Go
- Front-end: the console is plain HTML / CSS / JS with a local ECharts build; **the model square is a React / Tailwind sub-app derived from New API**, embedded as a build artifact
- Storage: SQLite (WAL) with AES-256-GCM encrypted credentials

### Model square front-end

`web/plaza/` is a local copy of New API's `features/pricing` model-square page, with its data layer migrated to RelayHub:

- Page: `/plaza/` (reachable from the console's "Model square" nav item)
- Data: `GET /api/plaza/pricing`, returning the same `PricingData` shape New API uses
- Build: `cd web/plaza && npm install && npm run build` → outputs to `web/plaza-dist/`, embedded by `go:embed`
- `build.ps1` / `build.sh` run this automatically. The shipped runtime is still a single Go binary.

---

## Quick start

### Windows (native window)

```powershell
.\build.ps1
.\dist\RelayHub.exe
```

Opens a native WebView2 window and serves HTTP on `127.0.0.1:8787`. WebView2 Runtime ships with Windows 10/11; if unavailable it falls back to the default browser.

### Linux / macOS (web service)

```bash
./build.sh
./relayhub -addr 127.0.0.1:8787
```

---

## Scheduling

| Task | Interval | Notes |
| --- | --- | --- |
| Balance & usage sync | 5 minutes | Per-site, with backoff on failure |
| Daily log sync | Daily, staggered | Incremental cursor per site |
| Model / price refresh | Daily 01:00 | One fetch per site |
| Check-in | Daily, per site | Only when enabled |
| Usage profile | Recompute on sync | Baseline + EWMA |
| Batch password rotation | **Never automatic** | Manual trigger only |

---

## Usage profile rules

- The first 7 days form the baseline; weekday and weekend are modeled separately.
- New samples update the expectation via EWMA; anomalous days (deviation beyond threshold) are excluded from updating the baseline.
- Recent events are retained for the console's profile panel.

---

## REST API

The console talks to a local REST API (see `internal/api/`). All endpoints are under `/api/`. Authentication is the responsibility of the deployment: by default the service binds `127.0.0.1` and has **no built-in login**, so do not expose the port to the internet.

---

## Security notes

- Default bind is `127.0.0.1` with no built-in authentication. **Never expose the port publicly.**
- For remote access use an SSH tunnel, or a reverse proxy with Basic Auth / OIDC.
- `secret.key` and `relayhub.db` are equally sensitive — back them up and protect them.
- Batch password rotation is irreversible; back up `data/` first and use "preview only" before applying.
- Importing a cookie / access token hands that session to this tool; only do it on a machine you trust.

---

## Known limitations

- Without a local Chrome/Edge and without FlareSolverr or a captcha fallback, Turnstile cannot be solved automatically — import a cookie or access token instead.
- A few sites present Turnstile challenges that require human interaction or escalate risk control; the automated browser may still fail.
- Sites using 2FA / Tencent captcha / Aliyun captcha require manual login followed by cookie import.
- Batch rotation fails explicitly on 2FA / passkey accounts; it does not attempt to bypass them.
- Some forked rotation endpoints require step-up verification; automated rotation will fail and prompt for manual handling.
- sub2api log fields differ from new-api; parsing follows public fields, and unusual forks can be handled via domain rules.
- Sites with logging disabled or very short log retention may produce incomplete history.
- macOS native window is not implemented; the web service works.

---

## License

Released under the **MIT License**. See [LICENSE](LICENSE).

Third-party components, their licenses, and required attributions are listed in [THIRD-PARTY.md](THIRD-PARTY.md). In particular:

- `web/plaza/` is derived from **New API** (`github.com/Calcium-Ion/new-api`, MIT). Original copyright belongs to the New API authors; redistributions must keep their notice.
- `tools/cfsolve/` ships a prebuilt Cloudflare challenge solver binary whose source and license are not included here; its terms remain with its original author.

---

## Acknowledgements & References

Built on the shoulders of the open-source relay ecosystem:

- **New API** — source of the model-square front-end, and the primary interface reference for the adapters.
- **one-api** — the origin of the relay-site API shape that the whole ecosystem inherits.
- **sub2api** — a second field dialect that made the adapter layer more general.
- **tls-client / utls / fhttp** (bogdanfinn) — browser-grade TLS in Go.
- **go-rod / stealth** — solving Turnstile with your own browser, without bundling Chromium.
- **modernc.org/sqlite** — pure-Go SQLite, which is what makes the `CGO_ENABLED=0` single binary possible.
- **go-webview2** — a native Windows window without Electron.
- **Cloudflare challenge solver & profile authors** — the `tools/cfsolve` profiles come from public work in that field.
- **ECharts, React, Tailwind, Vite and every open-source author** — the foundation this project stands on.

This project is **not affiliated with, endorsed by, or sponsored by** any of the upstream projects or relay providers named above.