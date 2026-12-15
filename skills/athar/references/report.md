# Report

Write `<OUT>/report.json` in this shape. Omit what you don't have; arrays may be empty; values are strings unless shown as numbers.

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

- `lang`: the language the page opens in: `en` (default), `ar` (Arabic) or `ckb` (Kurdish Sorani; `ku` is accepted too). Use the user's language. Readers can switch with the buttons in the header, and the choice is remembered.
- `method`: write `brief` and `browser` yourself. `render_report.mjs` fills in the rest unless you set it:
  - `date`
  - `duration`, from the start time recorded in step 1
  - `bulk_check`, from `check.log`
  - `sites`, `variants` and `sources` (sites per list), from `results.csv`
- `subject.photo`: the image URL from the most confident profile that has a real photo (an avatar or `og:image`). Skip generated placeholders such as GitHub identicons, Gravatar defaults or initials avatars. The render step downloads the photo once (through `--proxy` if given) and embeds it, so the report keeps its photo offline and after the link expires; the original URL is kept as `photo_source`. `photo_credit` is optional text shown under the photo (author or license).
- `unchecked`: one entry per site, not per row. Blocked sites usually block every variant, so list them together (`"username": "billgates, bill.gates"`, with `"url"` set to the site's main URL).
- `demo` (top level, optional): text for a banner at the top of the page. Use it only for published examples.

Render:

    node "<SKILL_DIR>/scripts/render_report.mjs" "<OUT>"

Options: `--lang ar` sets the page language when `report.json` has none; `--output <file>` writes the page somewhere else; `--proxy` is for the photo download. On `error: ...`, fix the named field and run it again.

## The page

`report.html` is a single file with no external requests: no fonts, scripts, images or analytics load from anywhere, so opening it never tells anyone it was opened. It has:

- a language switch (English, العربية, کوردی) and a light/dark/system theme
- profile search, confidence filters and sorting
- copy buttons on every field
- JSON and CSV downloads, and a print or PDF layout

It works on phones and desktops. In Arabic and Kurdish the layout stays left-to-right, with each text block keeping its natural direction; readers who prefer a mirrored layout can switch to right-to-left in the ⋯ menu. URL parameters `?lang=ar`, `?theme=dark` and `?dir=rtl` open the page in that state.

## Without Node.js

Create `<OUT>/report.html` yourself from `<SKILL_DIR>/assets/template.html`. Replace `__REPORT_DATA__` with the `report.json` content, with every `<` written as `\u003c` (backslash, u, 0, 0, 3, c). Embed the photo as a `data:image/...;base64,` URI if you have a base64 tool (`base64 -w0`, or PowerShell `[Convert]::ToBase64String`); otherwise keep the link. Fill in `method` yourself, with `"bulk_check": "not run (no Node.js)"`.
