---
name: athar
description: Find a person's online accounts across 1,000+ websites from a free-form description (name, known usernames, context), verify which ones really belong to them, and produce a self-contained HTML report in English, Arabic or Kurdish. Checks the Sherlock, WhatsMyName and Maigret site lists with a zero-dependency Node.js checker. Use when the user asks to find someone's social media or online accounts, search a username across sites, run OSINT on a person, check their own digital footprint, or mentions Athar, Sherlock, WhatsMyName or Maigret.
license: MIT
---

# Athar: find a person's accounts

Athar (Arabic أثر, "trace") turns a short brief such as "Bill Gates, the Microsoft co-founder; he uses `thisisbillgates`, maybe `billgates` elsewhere" into a verified list of accounts and a report. It reads three open site lists as data: [Sherlock](https://github.com/sherlock-project/sherlock), [WhatsMyName](https://github.com/WebBreacher/WhatsMyName) and [Maigret](https://github.com/soxoj/maigret). It needs only Node.js 18.3+, with no packages to install.

Phases: **brief → variants → bulk check → browser checks → identity verification → report**. Steps 1, 2 and 4 are gates: present your result, then **stop and wait for the user's answer**.

## Conventions

- `<SKILL_DIR>` is the folder that contains this `SKILL.md`. Scripts are in `<SKILL_DIR>/scripts`; details are in `<SKILL_DIR>/references`.
- `<OUT>` is `osint/<slug>` under the current directory. `<slug>` is a short ASCII name for the subject, for example `osint/bill-gates`.
- Write paths out in full in every command (nothing carries over between tool calls) and quote them. Commands are the same in bash and PowerShell unless two versions are shown. Write files such as lists and JSON with your file tool.

Outputs in `<OUT>`:

- `results.csv`: every request, with the variant, site, URL, status and source list.
- `check.log`: progress and findings.
- `report.json`: your findings.
- `report.html`: one self-contained page with every field copyable, a language switch, and JSON/CSV export.

## 1. Brief (gate)

1. Sort the user's description into **names** (native script plus any spellings given), **known usernames**, **platforms where the person was already seen**, and **other context** (city, job, age, school, photo).
2. If the brief is thin, do a quick draft search: web-search the name and each known username, open the profiles the user mentioned, and collect extra handles, links and facts.
   For a public figure, search the name on Wikidata (`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=NAME&language=en&type=item&format=json`) and read the matching person's item: its official accounts (X P2002, Instagram P2003, Facebook P2013, TikTok P7085, YouTube P11245, LinkedIn P6634, Reddit P4265, Threads P11892, Bluesky P12361, website P856 and more) are published, sourced handles. Make sure it is the right person (birth year, job, country) before you use them.
3. Write back a short understanding that separates what the user said from what you assume or found (with sources). Ask the questions that matter **one at a time**, for example "Is the Bill Gates in Seattle, the Microsoft co-founder, the right one?", and stop. Continue only once the user confirms the brief.

Check for Node.js 18.3 or newer:

```bash
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>18||(a===18&&b>=3)?0:1)" && node --version || echo "No Node.js 18.3+ found ($(node --version 2>/dev/null || echo 'not installed'))"
```

```powershell
$v = $null; try { $v = node --version 2>$null } catch {}
if ($v -match '^v(\d+)\.(\d+)' -and ([int]$Matches[1] -gt 18 -or ([int]$Matches[1] -eq 18 -and [int]$Matches[2] -ge 3))) { "node $v" } elseif ($v) { "No Node.js 18.3+ found (found: $v)" } else { "No Node.js 18.3+ found" }
```

If a version prints, create the output folder and record the start time, which the report uses for its duration:

    node "<SKILL_DIR>/scripts/check.mjs" --init "<OUT>"

If Node.js is missing or too old, never install it on your own. Offer the user two options:

- **Install it** (with their approval). Windows: `winget install -e --id OpenJS.NodeJS.LTS`, then open a new shell. macOS: `brew install node`. Debian 12 / Ubuntu 24.04: `sudo apt-get install -y nodejs`. Older Linux: [nvm](https://github.com/nvm-sh/nvm), then `nvm install --lts`.
- **Continue without Node.js.** Skip step 3, find accounts through web search and the browser checks in step 4, and build the report by hand as described in `references/report.md` under "Without Node.js". The report then says the bulk check was not run.

## 2. Variants (gate)

Generate username candidates by reasoning; the rules are in `references/variants.md`, including transliteration for Arabic, Kurdish and other non-Latin names. Rank them by likelihood with known handles first, present the top ~12 and stop. Each variant costs about 1,100 requests, so prune hard. Save the approved list to `<OUT>/usernames.txt`, one per line, with no leading `@`.

## 3. Bulk check

Skip this step when continuing without Node.js. It takes about 1.5 minutes per variant on a home connection (20–25 minutes for 12). Tell the user the estimate before you start, and offer `--source sherlock` (about twice as fast) for a quick first pass. That is longer than many tools' default timeout, so run it **in the background**:

    node "<SKILL_DIR>/scripts/check.mjs" --file "<OUT>/usernames.txt" --out "<OUT>/results.csv" --log "<OUT>/check.log"

Use `--log` rather than shell redirection. **Never kill the run** (no `kill`, `taskkill`, `Stop-Process` or tool-side stop); wait for it to finish. If the user wants to stop early, they press Ctrl-C themselves, and the finished rows are still written.

Read progress with `tail -n 3 "<OUT>/check.log"` (PowerShell: `Get-Content "<OUT>/check.log" -Tail 3`). The log shows `[?]` potential findings as they arrive, and every 5 s a line like `progress 4120/13400 (30%)  13 req/s  ETA 11m55s  potential findings 9`. Pass the ETA on to the user.

If the user would rather watch the search themselves in a browser, start `node "<SKILL_DIR>/scripts/serve.mjs"` in the background instead. It opens a local page (http://127.0.0.1:7117) where they type the name and what they know, and the same check runs with results arriving live. It does not write `results.csv`; the page offers JSON and CSV downloads.

Potential findings can still turn out `UNRELIABLE`. Use the final `[+]` list after "Findings (after calibration)". Hits that could not be fully verified (a blocked recheck, or a run stopped with Ctrl-C) move to `UNKNOWN`, and the header says how many. Only a stopped run is marked `PARTIAL`.

Options (`references/sources.md` has more on the lists):

- `--source sherlock,whatsmyname,maigret`: the site lists to use (default: all three, ~1,100 sites). `--source sherlock` gives the classic ~450-site run.
- `--top 2000`: how many Maigret sites to include, most popular first (default 500; `0` means all ~27,000, which takes hours).
- `--site GitHub --site Reddit`: only those sites. This also overrides the exclusion, NSFW and search-page filters for them.
- `--nsfw`: include adult sites, every one in the chosen lists (also past `--top`). Use it only when the user asks.
- `--proxy http://host:port`: route everything, site lists included, through a proxy.
- `--data list.json` (repeatable): an offline or pinned site list in any of the three formats.
- `--refresh`: download the site lists again even if a copy younger than 12 h is cached.
- `--workers 30`: more parallel requests (default 20). It helps a little on a fast connection; on a slow one it mostly adds timeouts.
- `--append`: add rows to an existing `--out` file. Use it to finish a partial run with the missing usernames, with its own `--log`; see `references/troubleshooting.md`.

| Status | Meaning |
|---|---|
| `CLAIMED` | a profile page answered |
| `AVAILABLE` | no profile |
| `ILLEGAL` | the site cannot have this username (its rules, or not a valid subdomain); not requested |
| `WAF` | blocked: a bot challenge, the site's own error page, or HTTP 403/429/5xx. Recheck in a browser. |
| `UNKNOWN` | network error or timeout |
| `UNRELIABLE` | the site also "found" a random username of the same shape, or the same first word with a random rest (`bill.qzwxvkpl`). Ignore its answer. |

`CLAIMED` means "the site answered differently than it does for a missing user", not "this is the person". Deciding that is step 5's job.

## 4. Browser checks (gate)

Plain HTTP misses login-walled platforms and anything that returned `WAF`. Treat **LinkedIn, Facebook, Instagram, X/Twitter, TikTok and Threads** as browser-only, whatever the CSV says, and use their **people search by name**, not only username URLs. Follow `references/browser.md`:

1. Find what browser tooling is available; look before you ask.
2. Present only what you found, with its trade-offs.
3. Warn that **signed-in visits can be visible to the person**.
4. Stop for the user's choice.

Never log in, enter credentials or solve CAPTCHAs on the user's behalf. Record each browser finding as an extra `CLAIMED` (site, URL, username).

## 5. Identity verification

Open **only `CLAIMED` profiles** (from the CSV and the browser). For each, read the display name, bio, location, links, follower count, photo, and any work or education. Without a browser, a page's `og:title`, `og:description` and `og:image` meta tags are often enough.

Score each profile against the confirmed brief:

- **high**: the name and at least one independent detail match (city, employer, a link to a known profile, the same photo)
- **medium**: the name or handle matches and nothing contradicts it
- **low**: the handle only, or details conflict

Give a one-line reason for every score. Collect public contact details (emails, phones, websites) **with their source URL**; never guess emails from name patterns.

If profiles reveal new handles (for example linked accounts), propose another round from step 2, with the user's approval.

## 6. Report

Write `<OUT>/report.json` as described in `references/report.md`. If the user wrote in Arabic or Kurdish, set `"lang"` to `"ar"` or `"ckb"` so the page opens in their language; readers can switch at any time. Then run:

    node "<SKILL_DIR>/scripts/render_report.mjs" "<OUT>"

The renderer checks the JSON, fills in the run details (date, duration, bulk check time, sites, variants and sites per list), embeds the photo and writes `<OUT>/report.html`. On `error: ...`, fix the named field and run it again. If the check ran through `--proxy`, pass the same `--proxy` here too; the photo download uses it.

Tell the user the full path to `report.html`, and summarize:

- the high-confidence profiles
- the contacts found
- what could not be verified
- how long it took, for the bulk check and in total

## 7. Clean up

Delete `<OUT>/.work` (`rm -rf "<OUT>/.work"`; in PowerShell `Remove-Item -Recurse -Force "<OUT>/.work"`).

For problems, see `references/troubleshooting.md`.

## Rules

- Only for lawful purposes: checking your own footprint, due diligence, or research with a legitimate reason. Decline requests that look like stalking or harassing a private individual.
- Report only what pages actually show, with a source for each fact. Never invent contact details, and never merge people without evidence.
- Keep `--workers` at 30 or lower: each run already sends thousands of requests from the user's IP.
- The site lists are refreshed at least every 12 hours, so fixes from the Sherlock, WhatsMyName and Maigret projects arrive on their own.
