<p align="center">
  <img src="public/icons/logo.svg" alt="isavailable logo" width="96" height="96" />
</p>

<h1 align="center">isavailable</h1>

<p align="center">
  <strong>An open-source, privacy-first browser extension to check project name availability across domains, code registries, Wikipedia, and social platforms in one place.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Manifest-V3-09090b?style=flat-square" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-09090b?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-6-09090b?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Vitest-Tested-09090b?style=flat-square&logo=vitest&logoColor=white" alt="Vitest" />
  <img src="https://img.shields.io/badge/Backend-None_(100%25_Client--Side)-09090b?style=flat-square" alt="No Backend" />
  <img src="https://img.shields.io/badge/License-MIT-09090b?style=flat-square" alt="MIT License" />
</p>

---

## Why `isavailable`?

Choosing a name for a startup, open-source package, or side project means checking domains, GitHub, npm, PyPI, Wikipedia, and social handles one by one. `isavailable` runs these checks concurrently from a lightweight browser popup and shows honest, verifiable results as each source responds.

---

## Result Classification & Transparency

`isavailable` never claims a name is definitively "Available" just because a lookup returned no match. Every platform reports one of three statuses:

| Status | Meaning |
| :--- | :--- |
| **Taken** | An existing domain registration, account, repository, package, or article was directly observed. |
| **Likely Available** | The lookup did not find an existing match (e.g., HTTP 404), though reserved, premium, or unindexed names may still be unavailable. |
| **Uncertain** | The platform could not be checked reliably (rate limit, missing RDAP bootstrap support, timeout, network error, or manual-only platform). |

Every result includes the **checking method** (`RDAP`, `Direct API`, `Search API`, or `Manual`), a **timestamp**, a short explanation, and a direct **Verify ↗** link.

---

## Supported Sources (Phase 1)

| Category | Source | Method | Notes |
| :--- | :--- | :--- | :--- |
| **Domains** | `.com`, `.org`, `.net`, `.dev`, `.io`, `.ai` | `RDAP` | Uses IANA RDAP bootstrap (`data.iana.org/rdap/dns.json`). Unsupported TLDs (such as `.io` when absent from bootstrap) report **Uncertain**. |
| **Code** | GitHub (users/orgs + repo search) | `Direct API` | Queries `api.github.com` unauthenticated; gracefully reports **Uncertain** if rate-limited (`403`/`429`). |
| **Packages** | npm (`registry.npmjs.org`) | `Direct API` | Validates unscoped package naming rules before querying. |
| **Packages** | PyPI (`pypi.org/pypi/<name>/json`) | `Direct API` | Applies PEP 503 normalization (`-`, `_`, `.` collapsed to `-`). |
| **Encyclopedia** | Wikipedia (`en.wikipedia.org`) | `Search API` | Checks exact article titles and search results via MediaWiki Action API. |
| **Social** | Reddit, Instagram, X (Twitter), TikTok | `Manual` | Unauthenticated automated checks are restricted/blocked; direct profile or search links are provided for one-click manual verification. |

---

## Quick Start: Install in Your Browser

`isavailable` targets **Chromium Manifest V3** browsers (Google Chrome, Microsoft Edge, Brave, Arc, Vivaldi).

### Option A: Download Pre-Built Extension (No Git / No Terminal)

1. Download the latest `isavailable-v*.zip` from the [**GitHub Releases**](https://github.com/AnshMNSoni/isavailable/releases/latest) page.
2. Unzip the downloaded file to a folder on your computer.
3. Open your browser's extensions page:
   - Chrome / Arc: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
4. Toggle **Developer mode** ON (top-right corner).
5. Click **Load unpacked** and select the unzipped folder.
6. Pin **isavailable** to your toolbar, click the icon, enter a project name (e.g. `askless`), and press **Check**.

### Option B: Build from Source

```bash
git clone https://github.com/AnshMNSoni/isavailable.git
cd isavailable
npm install
npm run build
```

Then follow steps 3–6 above and select the generated **`dist/`** directory.

> **Updating after code changes:** Run `npm run build` again and click the **Reload** (`↻`) button on the `isavailable` card in `chrome://extensions`.

---

## Use as a Claude Skill

You can use the exact same checker engine directly inside **Claude Code** (or any Agent Skills-compatible tool) without opening the browser popup. Requires **Node.js 18+** (no `npm install` needed).

### Install

- **From GitHub Releases (no Git needed):** Download `isavailable-skill-v*.zip` from [**GitHub Releases**](https://github.com/AnshMNSoni/isavailable/releases/latest) and unzip the `isavailable/` folder into:
  - Global (all projects): `~/.claude/skills/isavailable/`
  - Single project: `.claude/skills/isavailable/`
- **From source:** Copy `skills/isavailable/` from this repository into `~/.claude/skills/isavailable/` (or `.claude/skills/isavailable/`).

### Daily Usage

Ask Claude naturally (*"is the name `askless` available?"*) or invoke it directly:

```text
/isavailable askless asklessapp getaskless
```

You can also run the bundled script directly in your terminal:

```bash
node ~/.claude/skills/isavailable/scripts/check.mjs askless asklessapp
# Or structured JSON output:
node ~/.claude/skills/isavailable/scripts/check.mjs askless --json
```

---

## Developer Guide

### Scripts

| Command | Description |
| :--- | :--- |
| `npm test` | Run all Vitest unit tests (`tests/`). |
| `npm run test:watch` | Run Vitest in watch mode while developing. |
| `npm run typecheck` | Run strict TypeScript typechecking (`tsc --noEmit`). |
| `npm run build` | Typecheck and bundle the Manifest V3 extension into `dist/`. |
| `npm run build:skill` | Bundle the standalone Claude Skill script into `skills/isavailable/scripts/check.mjs`. |

### Project Architecture

The codebase is organized into four independent layers:

```text
src/
├── core/
│   ├── types.ts         # Standardized PlatformChecker & CheckResult contracts
│   ├── normalizer.ts    # Input slug normalization, URL sanitization, error mapping
│   └── orchestrator.ts  # Concurrent runner, AbortController cancellation, timeouts
├── checkers/
│   ├── rdap.ts          # IANA RDAP bootstrap + TLD domain checkers
│   ├── github.ts        # GitHub user/org + repo search checker
│   ├── npm.ts           # npm registry checker
│   ├── pypi.ts          # PyPI JSON API checker (PEP 503)
│   ├── wikipedia.ts     # MediaWiki Action API checker
│   ├── manual.ts        # Manual-verification social platform checkers
│   └── index.ts         # Phase 1 checker registry
└── popup/
    ├── popup.html       # Extension popup markup
    ├── popup.css        # Light/dark theme styles
    └── popup.ts         # Progressive result rendering & cancellation wiring
public/
├── manifest.json        # Chromium Manifest V3 configuration
└── icons/               # Extension logo (SVG + 16/48/128 PNGs)
```

### Adding a New Platform Checker

1. Create a new file in `src/checkers/` implementing `PlatformChecker` from `src/core/types.ts`.
2. Register an instance of your checker in `createPhase1Checkers()` inside `src/checkers/index.ts`.
3. If the checker queries a new external domain, add its origin to `host_permissions` in `public/manifest.json`.
4. Add unit tests under `tests/checkers/` covering `200`, `404`, rate limits (`403`/`429`), timeouts, malformed payloads, and name normalization.

---

## Privacy & Permissions

- **Zero backend & zero telemetry:** Your searched project names are never logged, stored, or sent to any third-party analytics service. Requests go directly from your browser to the checked platforms.
- **Minimal permissions:** `permissions` in `manifest.json` is empty (`[]`). Only `host_permissions` for the specific APIs queried are requested.

---

## License

MIT © 2026 [ansh.mn.soni](LICENSE)
