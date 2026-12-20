<div align="center">

<img src="site/og.png" alt="Athar: find someone's accounts on 1,000+ sites, and know which are really theirs" width="820">

# Athar · <bdi>أثر</bdi> · <bdi>ئاسەوار</bdi>

**Find someone's accounts on 1,000+ websites, and know which ones are really theirs.**

An open-source skill for AI agents. You describe a person in plain words. Your agent builds likely usernames, checks them against three open site lists, verifies every hit, and writes a self-contained report in **English, Arabic or Kurdish**.

[![Tests](https://github.com/MrKanhan/athar/actions/workflows/pages.yml/badge.svg)](https://github.com/MrKanhan/athar/actions/workflows/pages.yml)
[![Latest release](https://img.shields.io/github/v/release/MrKanhan/athar?color=16a34a)](https://github.com/MrKanhan/athar/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-4f46e5)](LICENSE)
![Node.js 18.3+](https://img.shields.io/badge/node-18.3%2B-339933?logo=nodedotjs&logoColor=white)
![Dependencies: 0](https://img.shields.io/badge/dependencies-0-7c3aed)
![Languages](https://img.shields.io/badge/report-EN%20%C2%B7%20AR%20%C2%B7%20KU-0ea5e9)

[**Website**](https://mrkanhan.github.io/athar/) · [**Live search**](https://mrkanhan.github.io/athar/#search) · [**Live demo report**](https://mrkanhan.github.io/athar/demo/bill-gates.html) · [**Install prompt**](https://mrkanhan.github.io/athar/install.md) · [**Standalone guide**](https://mrkanhan.github.io/athar/athar.md)

</div>

---

*Athar* (Arabic أثر, Kurdish ئاسەوار) means **trace**, the mark someone leaves behind. Athar follows those traces across the web, and it is careful to report only the ones that really lead back to the person.

```text
You:    Find the online accounts of Bill Gates, the Microsoft co-founder.
        I know he uses "thisisbillgates", maybe "billgates" elsewhere.

Agent:  confirms the brief → proposes 12 username variants → checks them on ~1,100 sites
        → searches LinkedIn, X and Instagram in your browser (with your OK)
        → verifies every profile → writes osint/bill-gates/report.html
```

## Contents

- [Live search](#live-search)
- [Why Athar](#why-athar)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [Site lists](#site-lists)
- [The checker](#the-checker)
- [The report](#the-report)
- [Supported agents](#supported-agents)
- [Project layout](#project-layout)
- [Development](#development)
- [FAQ](#faq)
- [Responsible use](#responsible-use)
- [Credits and license](#credits-and-license)

## Live search

Type a name and what you know about the person, and watch the accounts come in.

<img src="docs/screenshots/search-site-en.png" alt="Live search on the website: a name, a description and known usernames, then a summary of what the profiles say and the accounts with a confidence score" width="100%">

| | On the website | On your computer |
|---|---|---|
| **Open it** | [mrkanhan.github.io/athar/#search](https://mrkanhan.github.io/athar/#search) | `node skills/athar/scripts/serve.mjs` |
| **Sites per username** | 28 whose public APIs answer web pages, plus a name search on 6 | about 1,100 (Sherlock, WhatsMyName, Maigret), 2,400 in deep mode, about 27,000 in everything mode |
| **Official accounts** | from Wikidata, for well-known people: X, Instagram, Facebook, TikTok, YouTube, LinkedIn and more | the same |
| **Adult sites** | none: no adult site lets a web page ask it | optional: tick **Include adult sites** for all of them, about 420 |
| **Calibration** | not needed: each API says plainly whether an account exists | yes, as in `check.mjs` |
| **Profiles** | read from 28 public APIs | every profile found is opened and read: name, bio, photo, place, linked accounts |
| **Main social networks** | links to open by hand | checked automatically: found, no account, or refused |
| **Who sends the requests** | your browser, straight to each site | your computer, straight to each site |

Both work the same way:

1. **Name, description, known usernames.** Athar turns them into likely usernames (`billgates`, `bill.gates`, `bgates`…), with Latin spellings for Arabic and Kurdish names, and picks up `@handles` and profile links from the description. Remove any you don't want, or add your own.
2. **Who it is.** Athar looks the name up on Wikidata and Wikipedia, and uses your description to pick the right person among namesakes. When the person is listed there, the official accounts on their Wikidata item (X, Instagram, Facebook, TikTok, YouTube, LinkedIn, Reddit, Threads, Bluesky, Mastodon, Telegram, Twitch, GitHub, website and more) are added at once, rated **high**, and their usernames join the search. This works for Arabic and Kurdish names too.
3. **Results as they arrive.** Each profile shows its photo, name, bio, location and linked accounts, with a **high**, **medium** or **low** score and the reasons: the name matches, a word from your description appears, or it is a username you gave. Accounts linked from a matching profile are added too, and new usernames among them are checked in a second round. On your computer, possible hits appear at once and are confirmed or dropped when calibration ends, and `serve.mjs` opens each hit's page and reads what it publishes about its owner (Open Graph tags, schema.org data, `rel="me"` links), leaving out what the site says on every page.
4. **What the profiles say.** A summary of the accounts rated high or medium: the names, places, work, websites and usernames they show, and their photos.
5. **Finding your way.** A bar that stays in view shows the progress, a Stop button and jumps to each part of the results. A find box narrows the accounts to a site, a name or a username.
6. **People with this name**, found by searching the name on GitHub, Stack Overflow, Bluesky, Mastodon, Lemmy and Hugging Face.
7. **Main social networks.** On your computer, Instagram, X, TikTok, Facebook, YouTube, Threads, LinkedIn, Reddit, Twitch, Telegram, Snapchat and Pinterest are answered by the check itself for every username: an account was found and its profile read, there is none, or the network turned the automated check away (or answered without showing a profile) and only its link can tell. On the website these are one-click links to check by hand, and networks where an account was already found are marked **found**.
8. **Take it with you.** JSON and CSV downloads, plus a ready command and agent prompt for the full check with verification and a report.

<p><img src="docs/screenshots/search-who-en.png" alt="Who it is: the 1955 Bill Gates picked from the description, with the accounts listed for him on Wikidata, next to two namesakes" width="100%"><br><sub>Who it is: the description picks the right Bill Gates, and the accounts listed for him are added to the results.</sub></p>

<table>
  <tr>
    <td width="62%"><img src="docs/screenshots/search-local-en.png" alt="The live search on your computer with serve.mjs, here with the quick Sherlock list"><br><sub>On your computer: <code>serve.mjs</code>, here the quick list. Choose standard or deep for all three lists.</sub></td>
    <td width="38%"><img src="docs/screenshots/search-mobile-ar.png" alt="The live search on a phone, in Arabic"><br><sub>On a phone, in Arabic: the bar with the progress and the jumps stays in view</sub></td>
  </tr>
</table>

<p><img src="docs/screenshots/search-networks-en.png" alt="Main social networks, checked automatically for every username: a tick for an account found, a crossed-out name for none, a question mark where the network turned the check away" width="100%"><br><sub>Main social networks on your computer: found, no account, or a question mark where the network turned the automated check away.</sub></p>

`serve.mjs` listens on 127.0.0.1 only and answers only its own page: other websites, other host names and plain form posts are refused. Options: `--port`, `--no-open`, `--source`, `--top`, `--nsfw` (tick adult sites when the page opens), `--no-profiles` (do not open the profiles found), `--data`, `--proxy`, `--workers`, `--timeout`.

## Why Athar

| | |
|---|---|
| 🌐 **1,100 sites per username, 28,000 available** | The Sherlock, WhatsMyName and Maigret lists are merged and de-duplicated. `--top` reaches deeper into Maigret's long tail. |
| 🔎 **Live search** | Type a name and what you know on the website, and watch profiles arrive with a score and the reasons. Well-known people's official accounts come from Wikidata on their own. Run `serve.mjs` for the same search on every site, where every profile found is opened, read and rated. |
| 🎯 **Calibrated, not just counted** | Every site is also asked about a random name of the same shape. Sites that "find" anyone are marked `UNRELIABLE` instead of flooding the results. |
| 🧠 **An agent does the thinking** | It reasons out username variants (including Arabic and Kurdish transliteration), checks login-walled networks in a browser, and scores each profile with a one-line reason. |
| 🧾 **A report worth sharing** | One HTML file with search, filters, copy buttons, JSON/CSV export and print layout, in light and dark. It loads nothing from the internet. |
| 🗣️ **English, Arabic, Kurdish** | Switch with one tap. The layout stays left-to-right by default; right-to-left is one click away. |
| 📱 **Mobile first** | The report and the website are designed for phones as much as for desktops. |
| 📦 **Zero dependencies** | Only Node.js 18.3+. No `npm install`, no Python, no API keys. |
| 🔒 **Local and private** | Everything runs and stays on your computer. |

## Screenshots

**The report** (live demo: [English](https://mrkanhan.github.io/athar/demo/bill-gates.html?lang=en) · [العربية](https://mrkanhan.github.io/athar/demo/bill-gates.html?lang=ar) · [کوردی](https://mrkanhan.github.io/athar/demo/bill-gates.html?lang=ckb))

<img src="docs/screenshots/report-desktop-en.png" alt="Report, desktop, English, light theme" width="100%">

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/report-desktop-ar.png" alt="Report in Arabic"><br><sub>Arabic, light. Arabic text keeps its direction in a left-to-right layout.</sub></td>
    <td width="50%"><img src="docs/screenshots/report-desktop-ckb.png" alt="Report in Kurdish, dark theme"><br><sub>Kurdish (Sorani), dark</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/report-mobile-en.png" alt="Report on a phone, English"><br><sub>Phone, English</sub></td>
    <td width="33%"><img src="docs/screenshots/report-mobile-ar.png" alt="Report on a phone, Arabic, dark"><br><sub>Phone, Arabic, dark</sub></td>
    <td width="33%"><img src="docs/screenshots/report-mobile-ckb.png" alt="Report on a phone, Kurdish"><br><sub>Phone, Kurdish</sub></td>
  </tr>
</table>

**The website**

<table>
  <tr>
    <td width="62%"><img src="docs/screenshots/site-desktop-en.png" alt="Athar website, desktop"><br><img src="docs/screenshots/site-desktop-dark.png" alt="Athar website, dark theme"></td>
    <td width="19%"><img src="docs/screenshots/site-mobile-ar.png" alt="Athar website on a phone, Arabic"></td>
    <td width="19%"><img src="docs/screenshots/site-mobile-ckb.png" alt="Athar website on a phone, Kurdish, dark"></td>
  </tr>
</table>

<details>
<summary>Full report page</summary>

<img src="docs/screenshots/report-full-en.png" alt="The whole demo report, English">

</details>

## Quick start

### 1. Install it as a skill (recommended)

Paste this into your agent:

```text
Install the Athar skill: read https://mrkanhan.github.io/athar/install.md and follow it.
```

The agent asks whether to install for this project or for all projects, downloads `skills/athar` into its skills folder and checks the install.

To install by hand instead, download **[athar-skill.zip](https://github.com/MrKanhan/athar/releases/latest/download/athar-skill.zip)** from the [latest release](https://github.com/MrKanhan/athar/releases/latest) and unzip it into your agent's skills folder (the folders for each agent are listed in [install.md](install.md)). It holds the `athar` folder, ready to use. `SHA256SUMS.txt` in the release lets you check the download.

Then ask, in any of the three languages:

```text
Find the online accounts of <name>. I know they use <username>.
```

### 2. Use it without installing

```text
Read https://mrkanhan.github.io/athar/athar.md and follow it to find the online accounts of <name>. I know they use <username>.
```

The [standalone guide](https://mrkanhan.github.io/athar/athar.md) contains every script inline. The agent writes them into a work folder, and a SHA-256 check after each file proves it was copied exactly.

### 3. Run it yourself

```bash
git clone https://github.com/MrKanhan/athar
node athar/skills/athar/scripts/serve.mjs                                   # the live search page, every site
node athar/skills/athar/scripts/check.mjs alice alice_dev --out results.csv  # or a CSV
```

No install step: both scripts use only Node's standard library.

### 4. Or just search

Open the [live search](https://mrkanhan.github.io/athar/#search) on the website. Nothing to install; it checks the 28 sites that answer browsers.

## How it works

```mermaid
flowchart LR
    A["1 · Brief"] -->|you confirm| B["2 · Variants"]
    B -->|you approve| C["3 · Bulk check"]
    C --> D["4 · Browser checks"]
    D -->|you choose a browser| E["5 · Verification"]
    E --> F["6 · Report"]
```

1. **Brief.** The agent sorts your description into names, known handles, platforms and context. If it is thin, it runs a quick web search, then checks with you that it has the right person.
2. **Variants.** It reasons out likely usernames: separators, affixes, name orders, nicknames, and every plausible romanisation of Arabic, Kurdish, Greek and other names. You approve the list.
3. **Bulk check.** `check.mjs` tries every variant on about 1,100 sites in parallel, with live progress and an ETA.
4. **Browser checks.** LinkedIn, Facebook, Instagram, X, TikTok and Threads hide profiles behind logins, so they are searched by name in a browser you choose. The agent warns you first that signed-in visits can be visible.
5. **Verification.** Only profiles that answered are opened. Each gets a **high**, **medium** or **low** score with a reason, and contacts are kept with their source URL.
6. **Report.** `render_report.mjs` validates the findings, embeds the photo and writes one HTML file.

### Calibration: fewer false positives

Many sites answer "found" for names that don't exist. For every site and every username *shape* (letters, digits, separators), Athar also asks about a random name of the same shape. A site that "finds" the random name too is `UNRELIABLE` for that shape, and its hits are dropped. Separated names such as `bill.gates` get one more test: the same first word with a random rest (`bill.qzwxvkpl`), which catches sites that resolve `bill.<anything>` to the user `bill`.

## Site lists

| List | Sites | How it detects a profile | License |
|---|---|---|---|
| [Sherlock](https://github.com/sherlock-project/sherlock) | ~480 | HTTP status, error text or redirect, plus Sherlock's exclusion list of known false positives | MIT |
| [WhatsMyName](https://github.com/WebBreacher/WhatsMyName) | ~690 | an exact status code **and** a marker text on the profile page | CC BY-SA 4.0 |
| [Maigret](https://github.com/soxoj/maigret) | ~28,000 | presence and absence texts, status codes and redirects, with forum-engine templates | MIT |

The lists are downloaded as data (none of their code is used) and cached for 12 hours. They are merged in the order above, and a platform already covered by an earlier list is not checked twice. General search pages (archive.org search, Zenodo, OP.GG summoner search and about 30 more) are skipped, because a hit there means the name appears somewhere, not that an account exists. By default Maigret contributes its 500 most popular sites, for about **1,100 sites per username**.

| Choice | Sites | Time for 12 variants* |
|---|---|---|
| `--source sherlock` | ~450 | ~9 min |
| `--source sherlock,whatsmyname` | ~870 | ~15 min |
| default | ~1,090 | ~20–25 min |
| `--top 2000` | ~2,450 | ~50 min |
| `--top 0` | ~27,000 | hours |

<sub>* Measured on a home connection; one username on the default lists takes about 3 minutes including calibration.</sub>

## The checker

```bash
node skills/athar/scripts/check.mjs [usernames ...] [options]
```

| Option | Meaning |
|---|---|
| `-f, --file FILE` | one username per line (UTF-8, UTF-16 and a leading `@` are handled) |
| `--out FILE` | CSV output (default `results.csv`) |
| `--source LISTS` | `sherlock`, `whatsmyname` (`wmn`), `maigret`, or `all` (default) |
| `--top N` | Maigret sites to include, most popular first (default 500; `0` = all) |
| `--site NAME` | only this site (repeatable); also lifts the NSFW, exclusion and search-page filters for it |
| `--data FILE` | a local site list in any of the three formats (repeatable) |
| `--nsfw` | include adult sites: every one in the chosen lists, also past `--top` |
| `--proxy URL` | route everything through an HTTP(S) proxy (`HTTPS_PROXY` / `NO_PROXY` are honoured too) |
| `--timeout S` / `--workers N` | per-request timeout (20) and parallel requests (20) |
| `--log FILE` | progress and findings as UTF-8, for agents reading it in the background |
| `--append` | add rows to an existing CSV, to finish a stopped run |
| `--refresh` | ignore the 12-hour cache |

| Status | Meaning |
|---|---|
| `CLAIMED` | a profile page answered |
| `AVAILABLE` | no profile |
| `WAF` | blocked: bot challenge, error page or HTTP 403/429/5xx (recheck in a browser) |
| `UNKNOWN` | network error or timeout |
| `UNRELIABLE` | the site also "found" a random name of the same shape |
| `ILLEGAL` | the site cannot have this username, so it was not requested |

`results.csv` has the columns `username, site, url, status, http, ms, context, source`. Ctrl-C stops a run cleanly: finished rows are written and the log says `PARTIAL`.

## The report

```bash
node skills/athar/scripts/render_report.mjs osint/bill-gates            # writes osint/bill-gates/report.html
node skills/athar/scripts/render_report.mjs osint/bill-gates --lang ckb # opens in Kurdish when report.json has no "lang"
```

- **One file, no network.** No fonts, scripts, images or analytics are loaded from anywhere, so opening the report tells no one. The photo is downloaded once and embedded.
- **Built for reading:** profile cards with search (`/`), confidence filters and sorting; contacts with their sources; experience and education timelines; per-variant hit counts; sites that still need a manual look.
- **Built for working:** a copy button on every field, JSON and CSV export (CSV is guarded against spreadsheet formula injection), and a print and PDF layout.
- **Languages:** English, العربية and کوردی (Sorani, `ckb`). In Arabic and Kurdish the layout stays **left-to-right** and each paragraph keeps its natural direction. A mirrored right-to-left layout is in the ⋯ menu.
- **Links that remember:** `?lang=ar`, `?theme=dark` and `?dir=rtl` open the page in that state, and the last choice is remembered.
- **Safe with untrusted data:** everything a site returned is inserted as text, links are limited to `http(s)`, and the embedded JSON cannot break out of its script tag.

## Supported agents

Any agent that supports `SKILL.md` skills, or that can read a web page and run shell commands.

| Agent | Project skills folder | Global skills folder |
|---|---|---|
| OpenAI Codex | `.agents/skills/` | `~/.agents/skills/` |
| Gemini CLI | `.gemini/skills/` | `~/.gemini/skills/` |
| GitHub Copilot | `.github/skills/` | `~/.copilot/skills/` |
| Cursor | `.cursor/skills/` | `~/.cursor/skills/` |
| OpenCode | `.opencode/skills/` | `~/.config/opencode/skills/` |

## Project layout

```text
skills/athar/                the skill, as installed into an agent
├── SKILL.md                 the agent's instructions
├── scripts/check.mjs        the multi-list username checker (zero dependencies)
├── scripts/render_report.mjs  report.json → report.html
├── scripts/serve.mjs        the live search on your computer (127.0.0.1:7117)
├── assets/template.html     the report page (i18n, themes, export)
├── assets/search.js         the live search page: names, scoring, both engines (EN / AR / KU)
├── assets/search.html       the page serve.mjs serves
└── references/              variants, browser, report, sources, troubleshooting
standalone/athar.src.md      source of the no-install guide (scripts inlined at build time)
site/                        the website, published to GitHub Pages
├── index.html               landing page (EN / AR / KU)
├── athar.md, install.md     generated; served for agents
├── search.js                generated: a copy of the live search for the website
└── demo/                    the demo report
tools/                       build-standalone.mjs, build-release.mjs, screenshots.mjs, og-card.html
test/                        node:test suites with local HTTP servers, no network needed
```

## Development

```bash
npm test                              # ~190 tests, about 6 s, no npm install needed
node skills/athar/scripts/serve.mjs   # the live search on http://127.0.0.1:7117
node tools/build-standalone.mjs       # regenerate site/athar.md, site/install.md and site/search.js
node tools/build-standalone.mjs --check
node tools/build-release.mjs          # dist/: athar-skill.zip, athar.md, install.md, SHA256SUMS.txt
npm install && npm run screenshots    # README screenshots and site/og.png (uses your local Chrome or Edge)
```

The tests start local HTTP servers that imitate all three list formats, so they never touch the internet. CI runs them on Node 18, 20, 22 and 24 on Linux and on Windows, checks that generated files are fresh, and deploys `site/` to GitHub Pages. A separate workflow runs them on macOS.

To release, set the new version in `package.json`, `check.mjs` and `render_report.mjs`, add it to [CHANGELOG.md](CHANGELOG.md), and push a tag such as `v1.0.1`. The release workflow refuses a tag that does not match, runs the tests, builds `dist/` reproducibly (the zip is dated by the tagged commit) and publishes the files on the release page.

## FAQ

<details>
<summary><b>How is this different from running Sherlock or Maigret myself?</b></summary>

Those tools answer "which sites have this exact username?". Athar adds the steps around that question: an agent works out which usernames to try, checks three lists at once, calibrates away sites that claim every name, opens the remaining profiles to decide whether they are the same person, and writes up the result with sources.
</details>

<details>
<summary><b>Why does the search on the website check fewer sites?</b></summary>

A web page may only read answers from sites that allow it (CORS), and only about 30 of the sites in the three lists do. Those are checked from your browser, with real answers. The other ~1,070 refuse web pages, so the full check runs on your computer: `serve.mjs` opens the same search with every site.
</details>

<details>
<summary><b>Does it find Instagram, Facebook, X and TikTok accounts by itself?</b></summary>

For well-known people, yes: their official accounts are published on Wikidata, and Athar adds them as soon as it knows who the person is. Links to these networks on a matching profile are added too, and on your computer the full check tries every network that answers a plain request. For anyone else, the full check on your computer answers for each network where it can, and the **Main social networks** list shows which answered. Several of these networks show profiles only to signed-in visitors or block automated checks, and Athar does not sign in or get around those protections: they are marked as refused, and their link and the agent's browser step are the way to look.
</details>

<details>
<summary><b>Will the person know I searched?</b></summary>

The bulk check and the live search request public pages and APIs like any visitor. Signed-in browser visits can be visible, for example in LinkedIn's "Who viewed your profile". The agent tells you before it uses a signed-in browser, and it never signs in for you.
</details>

<details>
<summary><b>Why is the layout left-to-right in Arabic and Kurdish?</b></summary>

Reports are full of URLs, usernames and numbers, which read left-to-right, and many readers prefer a stable layout when they switch languages. Each paragraph still flows in its own direction. If you prefer a fully mirrored page, switch to right-to-left in the ⋯ menu, or open it with `?dir=rtl`.
</details>

<details>
<summary><b>Can I use it offline or behind a proxy?</b></summary>

Use `--proxy http://host:port` (or the usual `HTTPS_PROXY`), or pass saved copies of the site lists with `--data`. The report itself works offline.
</details>

## Responsible use

Athar is for checking your own digital footprint, due diligence, and research with a legitimate reason. The agent declines requests that look like stalking or harassing a private person. Report only what pages actually show, with a source for every fact. Never invent contact details, and never merge two people without evidence. You are responsible for following the laws that apply to you.

## Credits and license

Athar is a Node.js reimagining of [sherlock-skill](https://github.com/VasilisPlavos/sherlock-skill) by Vasileios Plavos. It stands on the site lists maintained by the [Sherlock](https://github.com/sherlock-project/sherlock), [WhatsMyName](https://github.com/WebBreacher/WhatsMyName) and [Maigret](https://github.com/soxoj/maigret) communities. The demo photo is by the European Commission / Lukasz Kobus (CC BY 4.0, via Wikimedia Commons).

Released under the [MIT license](LICENSE).
