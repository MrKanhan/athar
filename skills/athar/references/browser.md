# Browser checks

A plain HTTP request cannot see behind login walls, and sites that answered `WAF` blocked it. Treat these as browser-only whatever the CSV says: **LinkedIn, Facebook, Instagram, X/Twitter, TikTok, Threads**. On these sites, use their **people search by name**, not only username URLs; LinkedIn slugs, for example, often look like `first-last-1a2b3c`.

## 1. Find what is available

Look before you ask the user anything.

bash:

```bash
for b in chromium chromium-browser google-chrome google-chrome-stable firefox msedge; do command -v "$b"; done
for p in "/c/Program Files/Google/Chrome/Application/chrome.exe" "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
         "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" "/c/Program Files/Mozilla Firefox/firefox.exe" \
         "/Applications/Google Chrome.app" "/Applications/Firefox.app" "/Applications/Microsoft Edge.app"; do
  [ -e "$p" ] && echo "$p"
done
npx --no-install playwright --version 2>/dev/null
```

PowerShell:

```powershell
'chrome', 'msedge', 'firefox', 'chromium' | ForEach-Object { (Get-Command $_ -ErrorAction SilentlyContinue).Source }
"$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
"$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
"$env:ProgramFiles\Mozilla Firefox\firefox.exe" | Where-Object { Test-Path $_ }
npx --no-install playwright --version 2>$null
```

Also check your own tool list for browser tools, with names containing `chrome`, `browser`, `playwright`, `puppeteer` or `browseros`. A desktop browser on its own cannot be automated. It matters only for extension-based tools and for Playwright's `chrome`/`msedge` channels.

## 2. Let the user choose

Present **only what you found**, with its trade-offs:

| Option | Signed in? | Trade-off |
|---|---|---|
| Browser extension tools in the user's own browser | yes, as the user | best coverage; lookups come from the user's real accounts |
| A dedicated agent browser (e.g. BrowserOS) | whatever the user signed into | separate profile; the same visibility caveat applies if signed in |
| Playwright or another headless browser | no, unless the user signs in once in a persistent profile | clean, but login walls stay closed |
| None / skip | — | the report lists these sites as unchecked |

Before they choose, tell them that **signed-in visits can be visible to the person**. Examples: LinkedIn's "Who viewed your profile" (unless private mode is on), and story or profile views elsewhere. Never sign in, enter credentials or solve CAPTCHAs for the user; ask them to do it.

## 3. Record

Record each browser finding as an extra `CLAIMED` (site, URL, username) for identity verification. Sites you could not open go into the report's `unchecked` list with status `LOGIN` or `WAF`.
