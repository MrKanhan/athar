# Site lists

`check.mjs` downloads up to three community-maintained site lists, converts them to one format, and checks each platform once.

| List | Sites | How it detects a profile | License |
|---|---|---|---|
| [Sherlock](https://github.com/sherlock-project/sherlock) | ~480 | HTTP status, an error text, or a redirect; plus Sherlock's false-positive exclusions | MIT |
| [WhatsMyName](https://github.com/WebBreacher/WhatsMyName) | ~690 | an exact status code **and** a marker text on the profile page | CC BY-SA 4.0 |
| [Maigret](https://github.com/soxoj/maigret) | ~28,000 (mostly small forums) | presence and absence texts, status codes and redirects, with forum-engine templates (XenForo, Discourse, phpBB, …) | MIT |

The lists are read as data at run time; none of their code is used. They are cached for 12 hours in the system temp folder (`ATHAR_CACHE` overrides the location; `--refresh` downloads them again).

## Merging

The lists are merged in priority order: Sherlock, then WhatsMyName, then Maigret. A platform already covered by an earlier list (same profile host, ignoring `www.`) is not checked again. With the default `--top 500` for Maigret, a run covers about **1,100 sites**:

| Choice | Sites (after merging, adult sites excluded) | Time for 12 variants (home connection) |
|---|---|---|
| `--source sherlock` | ~450 | ~9 min |
| `--source sherlock,whatsmyname` | ~870 | ~15 min |
| default (all three, `--top 500`) | ~1,090 | ~20–25 min |
| `--top 2000` | ~2,450 | ~50 min |
| `--top 0` (every Maigret site) | ~27,000 | hours; only for one or two variants |

`--nsfw` adds every adult site in the chosen lists, about 420 across all three (Maigret's are kept even past `--top`): the default run becomes about 1,480 sites.

Each row in `results.csv` names its list in the `source` column, and the report shows how many sites came from each.

## Rules the checker applies

Every list's rules are honoured:

- WhatsMyName's `strip_bad_char` and POST bodies
- Maigret's `ignore403`, custom headers and site-specific error pages, which count as `WAF`
- regex limits on valid usernames from all three lists

Sites that need tokens or session activation, sites that take numeric IDs instead of usernames, Tor/I2P sites, and disabled entries are skipped. So are general search pages from WhatsMyName and Maigret (archive.org search, Zenodo, OP.GG summoner search and about 30 others): a hit there means the name appears somewhere, not that an account exists. Forum author and member searches are account checks and are kept. `--site` brings a skipped search page back.

Calibration works the same for every list. For each site and username shape, a random username of the same shape is probed. If the site "finds" it too, every answer from that site for that shape is `UNRELIABLE`. Separated hits such as `bill.gates` are also rechecked with the first word kept and the rest random, which catches sites that resolve `bill.<anything>` to `bill`.

## Offline and pinned lists

`--data file.json` (repeatable) uses local copies instead of downloading. The format of each file (Sherlock, WhatsMyName or Maigret) is detected automatically, and Sherlock's exclusions are not applied offline. To pin today's lists:

```bash
curl -L -o sherlock.json https://data.sherlockproject.xyz
curl -L -o wmn.json https://raw.githubusercontent.com/WebBreacher/WhatsMyName/main/wmn-data.json
curl -L -o maigret.json https://raw.githubusercontent.com/soxoj/maigret/main/maigret/resources/data.json
```
