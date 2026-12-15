# Changelog

## 1.2.0 (2026-12-15)

Adult sites, all of them, and a search of every site on your computer.

### Adult sites

- **Include adult sites** on the live search page. When ticked, every adult site in the Sherlock, WhatsMyName and Maigret lists (about 420) is added to whichever sites you chose, even in quick mode. Hits on them carry an **18+** tag, and the JSON download marks them. It is off unless you tick it.
- `check.mjs --nsfw` now means every adult site in the chosen lists. Before, Maigret's adult sites were cut with the rest at `--top`, so only the most popular few were checked. Standard lists with `--nsfw` check about 1,480 sites instead of 1,110.
- Maigret's `webcam` sites (LiveJasmin, BongaCams, Stripchat, CamSoda and others) count as adult sites. They are left out unless you ask for adult sites.
- `serve.mjs --nsfw` ticks the box when the page opens.
- On the website, where no adult site can be reached, the box explains this and adds `--nsfw` and "Include adult sites" to the ready-made commands and agent prompt.

### More sites on your computer

- **Everything** mode on the live search page checks Maigret's full list too: about 27,000 sites per username (about 20 minutes each).
- The website's "Go deeper" section now points to 1,000 to 27,000 sites.

### Fixes

- A word from your description now only counts where the person wrote about themselves (bio, location, organization, links), not in the display name, which is already scored. A blog titled after its username with the default tagline was rated **high**; it is now **medium**.

## 1.1.0 (2026-12-15)

Live search: type a name and what you know, and watch the accounts come in.

### Live search on the website

- A search section on https://mrkanhan.github.io/athar/: a name, a description and any known usernames become likely usernames (with Latin spellings for Arabic and Kurdish names), which you can edit before you search.
- Your browser asks 28 sites whose public APIs answer web pages (GitHub, GitLab, Bluesky, four Mastodon servers, Hugging Face, Gravatar, Keybase, Hacker News, Lichess and more), and searches 6 sites by name. There is no server in between, and nothing is stored.
- Each profile shows its photo, name, bio and links, with a **high**, **medium** or **low** score and the reasons: the name matches, a word from your description appears, or it is a username you gave.
- Links for the networks that hide profiles from automated checks (Instagram, X, TikTok, Facebook, LinkedIn and more), by username and by name.
- JSON and CSV downloads, and a ready-made command and agent prompt for the full check.

### Live search on your computer (`serve.mjs`)

- `node skills/athar/scripts/serve.mjs` opens the same page on http://127.0.0.1:7117 and runs the full check behind it: the Sherlock, WhatsMyName and Maigret lists with calibration, about 1,100 sites per username. Possible hits appear as they are found and are confirmed or dropped once calibration ends.
- Quick (Sherlock only), standard and deep (about 2,400 sites) modes. Sites with a public API are filled in with the profile's photo and details.
- Only the page it serves can start a search: other websites, other host names (DNS rebinding) and form posts are refused.
- Zero dependencies, like the rest of Athar.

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

- Install prompt (`install.md`) for Codex, Gemini CLI, GitHub Copilot, Cursor, OpenCode and other agents that read `SKILL.md` skills.
- Standalone guide (`athar.md`) that runs without installing anything. Every script is inlined and checked with SHA-256.
- Website in English, Arabic and Kurdish, with a live demo report: https://mrkanhan.github.io/athar/
