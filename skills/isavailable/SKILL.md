---
name: isavailable
description: Check project, startup, package, or repository name availability across domains (RDAP + .io DNS fallback), GitHub, npm, PyPI, Wikipedia, and social platforms (manual links). Use whenever the user asks if a name is available, taken, or free, or wants to compare candidate project names.
---

# isavailable

Check whether one or more proposed project names are already in use across domains, code registries, Wikipedia, and social media — powered by the open-source [isavailable](https://github.com/AnshMNSoni/isavailable) checker engine with no backend or API keys required.

## Running Checks

Run the bundled standalone script (requires Node.js 18+; no `npm install` needed) from this skill's directory:

```bash
node <skill-dir>/scripts/check.mjs <name> [name2 ...] --json
```

Replace `<skill-dir>` with the actual path to this `isavailable` skill folder (for example `~/.claude/skills/isavailable` or `.claude/skills/isavailable`).

Pass multiple candidate names in a single command when the user wants to compare options:

```bash
node ~/.claude/skills/isavailable/scripts/check.mjs askless asklessapp getaskless --json
```

For human-readable Markdown output instead of JSON, omit `--json`. You can also adjust the per-checker timeout with `--timeout <ms>` (default: `10000`).

## Output & Honesty Rules

Follow these rules strictly when presenting results to the user:

1. **Never claim a name is definitively "Available".** Always preserve the exact three classifications returned by the checker:
   - **Taken**: An existing domain, account, repository, package, article, or active DNS record was directly observed.
   - **Likely Available**: No existing match was found (e.g., HTTP 404), but reserved, premium, or unindexed names may still be unavailable.
   - **Uncertain**: The source could not be checked reliably (rate limit, network error, missing RDAP support, or manual-only platform).
2. **Always include transparency details**: show the platform name, status, checking method (`rdap`, `dns`, `direct_api`, `search_api`, or `manual_only`), short explanation, and direct verification URL.
3. **Call out manual verification**: remind the user that Reddit, Instagram, X (Twitter), and TikTok are returned as `manual_only` (`Uncertain`) with direct links because unauthenticated automated checks are restricted.
4. **No legal claims**: never present results as trademark or legal clearance. Recommend checking official trademark registries before commercial launches.
5. **Privacy**: only send the candidate name(s) to the script. Do not send unrelated user context or secrets.

## Example Response Format

Present results as a concise Markdown table per candidate name, followed by a brief recommendation:

- Highlight which candidates have the fewest conflicts across `.com`/`.dev`/`.ai`, GitHub, npm, and PyPI.
- If a candidate is taken on key platforms, offer to check a few variations (e.g., hyphenated or prefixed names) in a follow-up run.
