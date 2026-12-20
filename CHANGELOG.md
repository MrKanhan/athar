# Changelog

## 1.4.0 (2026-12-20)

On your computer, the live search now opens every profile it finds and reads it, so each account is rated instead of only listed.

### Every profile is read

- `serve.mjs` opens the page of each hit while the check runs and reads what the page publishes about its owner: Open Graph and Twitter card tags, schema.org JSON-LD, and `rel="me"` links. The card gets the **name, bio, photo, place and work**, and the account is rated **high**, **medium** or **low** like the ones read from a public API. Before, a hit outside those 28 sites was only "not verified".
- What a site says on every page is not the person: the title, description and picture of the site's home page are read once per site and dropped from its profiles, as are login walls, error pages, stock images and titles that only repeat the username.
- Words read from a page count for less than words from a site's API when matching your description.
- **Linked accounts.** Accounts a profile declares as the same person (`sameAs`, `rel="me"`) become results, rated by how well that profile matches. Other links on a page are kept only when they carry a username being searched.
- **Second round** on your computer too: usernames learned from linked accounts are checked on every site (up to 3).
- Pages in other encodings (windows-1251 and the like) are read correctly. Sites already known to "find" made-up names are not opened.
- `--no-profiles` turns the reading off. Nothing is signed in to, and no block is worked around: a page that refuses a plain request is left alone.

### What the profiles say

- A summary above the results puts the accounts rated high or medium side by side: the names, places, work, websites and usernames they show, with counts, and their photos.
- The JSON download carries each profile's work, website and linked accounts.

### Main social networks, checked automatically

- On your computer, **Check these by hand** is now **Main social networks**: for every username, Instagram, X, TikTok, Facebook, YouTube, Threads, LinkedIn, Reddit, Twitch, Telegram, Snapchat and Pinterest show a tick, a crossed-out name (no such account) or a question mark (only its link can tell). A tick needs a profile that was read, or an account published for the person: a page that merely answered is not enough, because some networks answer the same for every name. A question mark means the network turned the automated check away or answered without showing a profile. The JSON download lists these results.
- Pictures from adult sites are not loaded into the page.

### Easier to use, especially on a phone

- The **status bar** stays in view while you scroll: progress, a **Stop** button, and jumps to each part of the results (summary, accounts, who it is, people, networks) with their counts. It is a slim bar now, not a card that covers a fifth of a phone screen.
- A **find box** above the accounts narrows them to a site, a name, a username or a word of a bio.
- The confidence filters scroll sideways instead of wrapping. Network results and linked accounts are chips large enough to tap. On a phone the Search button spans the form, card buttons share the row, and a long bio is cut at four lines.
- When a search starts on a phone, the page moves to the results.
- The local page no longer shows "nullnull" under the results.
- On the website, the parts of the results no longer sit a screen apart: the page's section spacing was being added to each of them.

## 1.3.1 (2026-12-15)

### Fixes

- When the person is picked only for being the best-known namesake (no description, or one that fits several people), the usernames listed for them on Wikidata are now checked after the usernames worked out from the name, not before. On the website, they could push those past the limit of 12 when you were looking for someone else with the same name.

## 1.3.0 (2026-12-15)

The live search now works out who the person is and finds their social media accounts by itself.

### Who it is

- Before checking usernames, the live search looks the name up on **Wikidata** and reads each person's **Wikipedia** summary. Your description picks the right one among namesakes. "Bill Gates, Microsoft co-founder" is the 1955 businessman, not his father or the footballer. People whose name is exactly the one typed come first.
- A **Who this may be** section shows the people found, each with a photo, years, description, the matching words and the accounts listed for them, plus links to Wikipedia and Wikidata. When the description fits more than one person, or there is no description, the best-known person is picked and the page says to make sure. If nobody stands out, nobody is picked.
- Arabic and Kurdish names are looked up in their own language and in Latin letters, so "محمد صلاح" finds the footballer.
- Only people are kept: no namesake companies, films or places.

### Social media accounts, found automatically

- The picked person's **official accounts** from Wikidata are added at once and rated **high**, with the source: X, Instagram, Facebook, TikTok, YouTube, LinkedIn, Reddit, Threads, Bluesky, Mastodon, Telegram, Twitch, GitHub, Snapchat, Pinterest, VK, SoundCloud, Medium, Tumblr, Patreon, Linktree, Truth Social, Spotify, IMDb, their website and more. Only current values are used: none marked deprecated or ended.
- Their usernames become search chips (marked "From Wikidata"), so every other site is checked for them too.
- **Linked accounts:** links on a matching profile to X, Instagram, TikTok, Facebook, YouTube, Threads, LinkedIn, Reddit, Twitch, Telegram, GitHub, Bluesky, Mastodon and others become results, rated by how well the profile that links to them matches.
- **Second round** on the website: new usernames found in linked accounts are checked too.
- **Check by hand** marks the networks where an account was already found and links to it.
- The JSON download records who was identified, and how certain that is.
- OnlyFans accounts listed on Wikidata appear only when **Include adult sites** is ticked.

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
