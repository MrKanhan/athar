# Troubleshooting

| Symptom | Check / fix |
|---|---|
| No working Node.js | You need Node.js 18.3+. Offer to install it (with the user's approval) or continue without it; see step 1. Nothing else needs installing: no npm packages. |
| `node` works in one shell but not another | Node was installed while the shell was open. Open a new shell, or use the full path (`"C:\Program Files\nodejs\node.exe"`). |
| Files land in the wrong folder | Use the full `<OUT>` path in every command, and quote paths that contain spaces. |
| `check.log` is unreadable or empty in PowerShell | Use `--log "<OUT>/check.log"` instead of `>` redirection (PowerShell writes UTF-16). |
| The check stopped early (`PARTIAL` in the log) | `results.csv` holds the finished rows. Usernames are checked one after another, so the missing ones are those with no rows (or fewer rows than the rest). Put only those in `<OUT>/usernames-rest.txt` and run `--file "<OUT>/usernames-rest.txt" --out "<OUT>/results.csv" --append --log "<OUT>/check-rest.log"` in the background. The report reads only `check.log`, so set `method.bulk_check` yourself (both run times). |
| `warning: ... site list unavailable` | That list is skipped and the others are used. If every list fails: you are offline or GitHub is blocked. Use `--proxy`, or pass saved copies with `--data` (`references/sources.md`). |
| The run takes too long | Fewer variants; `--source sherlock` (about twice as fast); or a smaller `--top`. |
| Many `UNKNOWN` (timeouts) | The network is slow: `--timeout 40`, and lower `--workers`. |
| Many `WAF` (403/429) | Rate limits or bot blocking: lower `--workers` (e.g. 5), wait, or use `--proxy`. Recheck the important ones in a browser. |
| An obvious false positive | The site changed its error page. Mark it low or ignore it. Calibration (`UNRELIABLE`) only catches sites that claim *any* name of that shape. |
| The browser lands on a login wall | Ask the user to sign in themselves, or list the site under `unchecked` with status `LOGIN`. |
| `render_report.mjs` prints `error: ...` | The message names the field. Fix `report.json` against `references/report.md` and run it again. |
| `report.html` opens blank | Open the browser console; usually a field has an unexpected shape. Fix `report.json` against the schema. |
| The report shows the wrong language | Set `"lang"` in `report.json`, or open the page with `?lang=en`, `?lang=ar` or `?lang=ckb`. A language chosen with the header buttons is remembered in that browser. |
