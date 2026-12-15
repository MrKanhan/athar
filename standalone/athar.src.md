# Athar: find a person's accounts (standalone guide)

This guide lets an AI agent run Athar without installing anything first. Athar (Arabic أثر, "trace") starts from a free-form brief such as "Bill Gates, the Microsoft co-founder; he uses `thisisbillgates`, maybe `billgates` elsewhere". It checks the names on 1,000+ websites, verifies which accounts really belong to the person, and writes a self-contained HTML report in English, Arabic or Kurdish. It reads the [Sherlock](https://github.com/sherlock-project/sherlock), [WhatsMyName](https://github.com/WebBreacher/WhatsMyName) and [Maigret](https://github.com/soxoj/maigret) site lists as data. The checker needs only Node.js 18.3 or newer, with no npm packages. Project: https://github.com/MrKanhan/athar

Snippets are bash. On Windows, use Git Bash or WSL if available; otherwise translate them to PowerShell, writing the heredoc files with your file tool.

Phases: **brief → variants → bulk check → browser checks → identity verification → report**. Steps 1, 2 and 4 are gates: present your result, then **stop and wait for the user's answer**.

Outputs, in `"$OUT"` = `osint/<subject>` under the current directory:

- `results.csv`: every request, with the variant, site, URL, status and source list
- `check.log`: progress and findings
- `report.json`: your findings (shape in step 6)
- `report.html`: one self-contained page with every field copyable, a language switch, and JSON/CSV export

## 1. Brief (gate)

1. Sort the user's description into **names** (native script plus any spellings given), **known usernames**, **platforms where the person was already seen**, and **other context** (city, job, age, school, photo).
2. If the brief is thin, do a quick draft search: web-search the name and each known username, open the profiles the user mentioned, and collect extra handles, links and facts.
3. Write back a short understanding that separates what the user said from what you assume or found (with sources). Ask the questions that matter **one at a time**, for example "Is the Bill Gates in Seattle, the Microsoft co-founder, the right one?", and stop. Continue only once the user confirms the brief.

Set the output folder (a short ASCII slug of the subject), record the start time, and check for Node.js:

```bash
OUT="osint/bill-gates"; WORK="$OUT/.work"; mkdir -p "$WORK"
[ -f "$WORK/started" ] || date +%s > "$WORK/started"   # for the total duration in the report
node -e 'const [a,b]=process.versions.node.split(`.`).map(Number);process.exit(a>18||(a===18&&b>=3)?0:1)' 2>/dev/null \
  && node --version || echo "No Node.js 18.3+ found ($(node --version 2>/dev/null || echo not installed))"
```

**Shell variables do not survive between tool calls.** Every later snippet therefore starts by setting them again. Keep that first line, and run every snippet from the same directory, because the paths are relative to it.

If Node.js is missing or too old, never install it on your own. Offer the user two options:

- **Install it** (with their approval). Windows: `winget install -e --id OpenJS.NodeJS.LTS`, then open a new shell. macOS: `brew install node`. Debian 12 / Ubuntu 24.04: `sudo apt-get install -y nodejs`. Older Linux: [nvm](https://github.com/nvm-sh/nvm), then `nvm install --lts`.
- **Continue without Node.js.** Skip step 3, find accounts through web search and the browser checks in step 4, and build the report by hand as described at the end of step 6. The report then says the bulk check was not run.

## 2. Variants (gate)

Build candidates by reasoning about how this person would pick a handle. Don't brute-force.

| Source | How to vary it |
|---|---|
| Known username | as-is, then: separators `_` `.` `-` or none between word parts; common affixes (`real`, `the`, `official`, `its`, `iam`, `thisis`, a `_` prefix or suffix, `1`); a year only if one is known (birth, graduation) |
| Full name | first+last, last+first, initial+last, first+initial, first+father's name (common in Arabic and Kurdish naming), each with `_` `.` `-` or none; nicknames and formal forms (William → bill, will, billy; Muhammad → mo, moh; Abdullah → abdul) |
| Non-Latin names | every plausible romanisation a native speaker would type, plus the English form of the name; people often romanise their own name differently on each site |

Romanisation hints:

- **Arabic**: ث th/s/t · ج j/g · ح h/7 · خ kh/x/5 · ذ dh/z/d · ش sh/ch · ع a/e/3 or dropped · غ gh/g · ق q/k/g/8 · و w/o/u/ou/oo · ي y/i/ee · final ة a/ah/eh · ال al/el or dropped. محمد → mohammed, muhammad, mohamed, mohammad, mhmd; حسين → hussein, hussain, hossein. Arabizi digits (`3li`, `7assan`) only for young people or chat-style handles.
- **Kurdish** (Sorani script / Kurmanji Latin): چ ç → ch/c · ش ş → sh/s · ژ → zh/j · خ x → kh/x · ێ ê → e/ee/ey · وو û → u/oo · ە → a/e · ڕ → r/rr · ڵ → l/ll · ڤ → v/f/w. Sorani skips the short *i*, so try both: `dlshad`/`dilshad`, `shwan`/`shiwan`. ڕێبوار → rebwar; هەڤاڵ → haval, heval; ژیار → zhyar, jiyar.
- **Greek**: β v/b · η i/h/e · ω o/w · υ y/i · ου ou/u · χ ch/h/x · θ th · φ f/ph · ψ ps · ξ x/ks · γγ ng/gg · μπ b/mp · ντ d/nt. Γιώργος → giorgos, george.

Rank by likelihood with known handles first, and present the top ~12 for approval. Each variant costs about 1,100 requests (around 1.5 minutes), so prune hard. Save the approved list, one per line, without a leading `@`:

```bash
OUT="osint/bill-gates"
printf '%s\n' thisisbillgates billgates bill.gates bill_gates williamgates bgates > "$OUT/usernames.txt"
```

## 3. Bulk check

Needs Node.js; skip it if the user chose to continue without.

Each file this guide writes is followed by a check line. It proves the file is exactly the code this guide shipped with (SHA-256). If it prints `error: ... was not written verbatim`, write that file again exactly as shown and rerun the snippet.

Write the checker once:

```bash
OUT="osint/bill-gates"; WORK="$OUT/.work"
cat > "$WORK/check.mjs" <<'EOF'
{{file:skills/athar/scripts/check.mjs}}
EOF
```

Run it. With the default lists it takes about 1.5 minutes per variant on a home connection (roughly 20 minutes for 12). Tell the user the estimate before you start, and offer `--source sherlock` (~450 sites, about twice as fast) for a quick first pass. That is longer than many shell tools' default timeout, so run it **in the background** and read progress from the log. **Never kill it** (no `kill`, `taskkill` or tool-side stop); wait for it to finish. If the user wants to stop early, they press Ctrl-C themselves, and the finished rows are still written.

```bash
OUT="osint/bill-gates"; WORK="$OUT/.work"
node "$WORK/check.mjs" --file "$OUT/usernames.txt" --out "$OUT/results.csv" --log "$OUT/check.log"
```

Use `--log`, not shell redirection. Read progress with:

```bash
OUT="osint/bill-gates"; tail -n 3 "$OUT/check.log"
```

The log shows `[?]` potential findings as they arrive, and every 5 s a line like `progress 4120/13400 (30%)  13 req/s  ETA 11m55s  potential findings 9`. Pass the ETA on to the user. Potential findings can still turn out `UNRELIABLE`; use the final `[+]` list after "Findings (after calibration)". Hits that could not be fully verified (a blocked recheck, or a run stopped with Ctrl-C) move to `UNKNOWN`, and the header says how many. Only a stopped run is marked `PARTIAL`.

Options:

- `--source sherlock,whatsmyname,maigret`: the site lists to use (default: all three, ~1,100 sites). `--source sherlock` (~450 sites) is the quickest.
- `--top 2000`: how many Maigret sites to include, most popular first (default 500; `0` means all ~27,000, which takes hours).
- `--site GitHub --site Reddit`: only those sites. This also overrides the exclusion, NSFW and search-page filters for them.
- `--nsfw`: include adult sites. Use it only when the user asks.
- `--proxy http://host:port`: route everything, site lists included, through a proxy.
- `--data list.json` (repeatable): an offline or pinned site list in any of the three formats.
- `--workers 30`: more parallel requests (default 20). Helps a little on a fast connection; on a slow one it mostly adds timeouts.
- `--append`: add rows to an existing `--out` file, to finish a stopped run with the missing usernames (see Troubleshooting).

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

Plain HTTP misses login-walled platforms and anything that returned `WAF`. Treat **LinkedIn, Facebook, Instagram, X/Twitter, TikTok and Threads** as browser-only, whatever the CSV says, and use their **people search by name**, not only username URLs (LinkedIn slugs often look like `first-last-1a2b3c`).

First find what is available; look before you ask:

```bash
for b in chromium chromium-browser google-chrome google-chrome-stable firefox msedge; do command -v "$b"; done
for p in "/c/Program Files/Google/Chrome/Application/chrome.exe" "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
         "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" "/c/Program Files/Mozilla Firefox/firefox.exe" \
         "/Applications/Google Chrome.app" "/Applications/Firefox.app" "/Applications/Microsoft Edge.app"; do
  [ -e "$p" ] && echo "$p"
done
npx --no-install playwright --version 2>/dev/null
```

Also check your own tool list for browser tools, with names containing `chrome`, `browser`, `playwright`, `puppeteer` or `browseros`. A desktop browser on its own cannot be automated; it matters only for extension-based tools and for Playwright's `chrome`/`msedge` channels.

Present **only what you found**, with its trade-offs, and let the user choose:

| Option | Signed in? | Trade-off |
|---|---|---|
| Browser extension tools in the user's own browser | yes, as the user | best coverage; lookups come from the user's real accounts |
| A dedicated agent browser (e.g. BrowserOS) | whatever the user signed into | separate profile; the same visibility caveat applies if signed in |
| Playwright or another headless browser | no, unless the user signs in once in a persistent profile | clean, but login walls stay closed |
| None / skip | — | the report lists these sites as unchecked |

Before they choose, tell them that **signed-in visits can be visible to the person**: LinkedIn's "Who viewed your profile" (unless private mode is on), and story or profile views elsewhere. Never sign in, enter credentials or solve CAPTCHAs for the user; ask them to do it.

Record each browser finding as an extra `CLAIMED` (site, URL, username) for step 5.

## 5. Identity verification

Open **only `CLAIMED` profiles** (from the CSV and the browser). For each, read the display name, bio, location, links, follower count, photo, and any work or education. Without a browser, a page's `og:title`, `og:description` and `og:image` meta tags are often enough.

Score each profile against the confirmed brief:

- **high**: the name and at least one independent detail match (city, employer, a link to a known profile, the same photo)
- **medium**: the name or handle matches and nothing contradicts it
- **low**: the handle only, or details conflict

Give a one-line reason for every score. Collect public contact details (emails, phones, websites) **with their source URL**; never guess emails from name patterns.

If profiles reveal new handles (for example linked accounts), propose another round from step 2, with the user's approval.

## 6. Report

Write `"$OUT/report.json"` in this shape. Omit what you don't have; arrays may be empty; values are strings unless shown as numbers.

```json
{
  "lang": "en",
  "subject": {"name": "", "aliases": [], "headline": "", "location": "", "photo": "https://...", "photo_credit": "", "summary": ""},
  "contacts": [{"type": "email|phone|website", "value": "", "source": "https://..."}],
  "profiles": [{"site": "", "url": "", "username": "", "confidence": "high|medium|low", "reason": "",
                "name": "", "bio": "", "location": "", "followers": ""}],
  "experience": [{"title": "", "org": "", "period": "", "source": ""}],
  "education": [{"school": "", "degree": "", "period": "", "source": ""}],
  "variants": [{"username": "", "found": 0}],
  "unchecked": [{"site": "", "username": "", "status": "WAF|UNKNOWN|UNRELIABLE|LOGIN", "url": ""}],
  "method": {"brief": "", "browser": ""}
}
```

- `lang`: the language the page opens in: `en` (default), `ar` (Arabic) or `ckb` (Kurdish Sorani). Use the user's language. Readers can switch at any time.
- `method`: write `brief` and `browser` yourself. The renderer fills in `date`, `duration` (from `$WORK/started`), `bulk_check` (from `check.log`), and `sites`, `variants` and `sources` (from `results.csv`) unless you set them.
- `subject.photo`: the image URL from the most confident profile that has a real photo (an avatar or `og:image`). Skip generated placeholders such as GitHub identicons, Gravatar defaults or initials avatars. The render step downloads it once and embeds it, so the report keeps its photo offline; the URL is kept as `photo_source`. `photo_credit` is optional text shown under the photo.
- `unchecked`: one entry per site, not per row. Blocked sites usually block every variant, so list them together (`"username": "billgates, bill.gates"`, with `"url"` set to the site's main URL).

Write the template and the renderer:

```bash
OUT="osint/bill-gates"; WORK="$OUT/.work"
cat > "$WORK/template.html" <<'EOF'
{{file:skills/athar/assets/template.html}}
EOF

cat > "$WORK/render_report.mjs" <<'EOF'
{{file:skills/athar/scripts/render_report.mjs}}
EOF
```

Render only if every check line printed nothing. The renderer needs `check.mjs` from step 3 next to it; write that file first if you skipped step 3. If the check ran through `--proxy`, pass the same `--proxy` here, because the photo download uses it.

```bash
OUT="osint/bill-gates"; WORK="$OUT/.work"
node "$WORK/render_report.mjs" "$OUT" --template "$WORK/template.html"
```

On `error: ...`, fix the named field in `report.json` and run it again.

Without Node.js: write `template.html` as above with your file tool, then create `report.html` from it yourself. Replace `__REPORT_DATA__` with the `report.json` content, with every `<` written as `\u003c` (backslash, u, 0, 0, 3, c). Embed the photo as a `data:image/...;base64,` URI if you have a base64 tool (`base64 -w0`, or PowerShell `[Convert]::ToBase64String`); otherwise keep the link. Set `"method": {"bulk_check": "not run (no Node.js)", ...}` so the report says so.

Tell the user the full path to `report.html`, and summarize:

- the high-confidence profiles
- the contacts found
- what could not be verified
- how long it took, for the bulk check and in total

The page makes no external requests. It works on phones and desktops, has a light/dark theme, and a language switch for English, العربية and کوردی. The layout stays left-to-right in every language; readers who prefer a mirrored layout can switch to right-to-left in the ⋯ menu.

## 7. Clean up

```bash
OUT="osint/bill-gates"; rm -rf "$OUT/.work"
```

## Troubleshooting

| Symptom | Check / fix |
|---|---|
| No Node.js 18.3+ | Offer to install it (with approval) or continue without it; see step 1. No npm packages are needed. |
| `node` works in one shell but not another | Node was installed while the shell was open. Open a new shell, or use the full path. |
| `$WORK` / `$OUT` empty, files written to `/` | The snippet ran without its first line; shell variables don't persist between tool calls. Run it again with that line. |
| `mkdir`, `<<'EOF'` or `command -v` fail | Not a bash shell (PowerShell or cmd). Use Git Bash or WSL, or translate; see the top of this guide. |
| `check.log` unreadable or empty in PowerShell | Use `--log "$OUT/check.log"` instead of `>` redirection (PowerShell writes UTF-16). |
| The check stopped early (`PARTIAL` in the log) | `results.csv` holds the finished rows. Usernames are checked one after another, so the missing ones are those with no rows (or fewer rows than the rest). Put only those in `"$OUT/usernames-rest.txt"` and run `--file "$OUT/usernames-rest.txt" --out "$OUT/results.csv" --append --log "$OUT/check-rest.log"` in the background. The report reads only `check.log`, so set `method.bulk_check` yourself (both run times). |
| `warning: ... site list unavailable` | That list is skipped and the others are used. If every list fails, you are offline or GitHub is blocked: use `--proxy`, or pass saved copies with `--data`. |
| The run takes too long | Fewer variants; `--source sherlock` (about twice as fast); or a smaller `--top`. |
| Many `UNKNOWN` (timeouts) | Slow network: `--timeout 40`, and lower `--workers`. |
| Many `WAF` (403/429) | Rate limits or bot blocking: lower `--workers` (e.g. 5), wait, or use `--proxy`. Recheck the important ones in a browser. |
| An obvious false positive | The site changed its error page. Mark it low or ignore it. Calibration (`UNRELIABLE`) only catches sites that claim *any* name of that shape. |
| The browser lands on a login wall | Ask the user to sign in themselves, or list the site under `unchecked` with status `LOGIN`. |
| `report.html` opens blank | Open the browser console; usually a field has an unexpected shape. Fix `report.json` against the shape in step 6. |

## Rules

- Only for lawful purposes: checking your own footprint, due diligence, or research with a legitimate reason. Decline requests that look like stalking or harassing a private individual.
- Report only what pages actually show, with a source for each fact. Never invent contact details, and never merge people without evidence.
- Keep `--workers` at 30 or lower: each run already sends thousands of requests from the user's IP.
- The site lists are downloaded at least every 12 hours, so fixes from the Sherlock, WhatsMyName and Maigret projects arrive on their own.
