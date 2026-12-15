# Changelog

## 1.0.0 (2026-12-15)

The first release of Athar: a skill that lets an AI agent find a person's accounts across 1,000+ websites, verify which ones are really theirs, and write a report in English, Arabic or Kurdish.

**Download:** `athar-skill.zip` holds the `athar` skill folder. Unzip it into your agent's skills folder, or paste this into your agent: *Install the Athar skill: read https://mrkanhan.github.io/athar/install.md and follow it.*

### Checker (`check.mjs`)

- Zero dependencies: only Node.js 18.3 or newer.
- Three open site lists, merged and de-duplicated: Sherlock (~480 sites), WhatsMyName (~690) and Maigret (~28,000, the 500 most popular by default). About 1,100 sites per username.
- Calibration against a random username of the same shape, plus a prefix recheck for names like `bill.gates`, so sites that "find" any name are marked `UNRELIABLE` instead of reported.
- General search pages are skipped (archive.org search, Zenodo, OP.GG summoner search and about 30 more), because a hit there is not an account.
- Live progress with an ETA. Ctrl-C writes the finished rows and marks the run `PARTIAL`; on Linux and macOS, so does a killed parent process.
- A bigger DNS thread pool, so dead domains no longer stall other requests (a full run of one username: 3m56s → 2m59s).
- Proxy support (`--proxy`, `HTTPS_PROXY`, `NO_PROXY`), offline lists (`--data`), a 12-hour cache, and UTF-8 logs that agents can read in the background.

### Report (`render_report.mjs`)

- One self-contained HTML file that makes no network requests, with the photo embedded.
- English, Arabic and Kurdish (Sorani). The layout stays left-to-right, with an optional right-to-left switch.
- Light, dark and system themes; made for phones and desktops.
- Profile search, confidence filters and sorting; copy buttons; JSON and CSV export (CSV guarded against formula injection); print and PDF layout.

### Agents and website

- Install prompt (`install.md`) for Codex, Gemini CLI, Claude Code, GitHub Copilot, Cursor, OpenCode and other agents that read `SKILL.md` skills.
- Standalone guide (`athar.md`) that runs without installing anything. Every script is inlined and checked with SHA-256.
- Website in English, Arabic and Kurdish, with a live demo report: https://mrkanhan.github.io/athar/
