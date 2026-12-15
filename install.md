# Install Athar

You are an AI agent, and these steps are for you. They install the **athar** skill for your user. Athar looks for a person's accounts on 1,000+ websites, using the Sherlock, WhatsMyName and Maigret site lists. It then helps you verify which accounts really belong to the person, and writes a self-contained HTML report in English, Arabic or Kurdish. Source: https://github.com/MrKanhan/athar

## 1. Ask where to install

Ask the user this one question, then wait for the answer:

> Where should I install Athar?
> 1. **This project.** Only the current folder gets it, and it can be committed with the project.
> 2. **Everywhere.** It becomes available in all your projects.
> 3. **Nowhere.** I'll read https://mrkanhan.github.io/athar/athar.md and follow it each time you need it.

If they choose 3, stop and remember the link.

## 2. Find the skills folder

Use your agent's own skills folder. If you are not sure which one that is, check your documentation or ask the user.

| Agent | This project | Everywhere |
|---|---|---|
| OpenAI Codex | `.agents/skills/` | `~/.agents/skills/` |
| Gemini CLI | `.gemini/skills/` | `~/.gemini/skills/` |
| GitHub Copilot | `.github/skills/` | `~/.copilot/skills/` |
| Cursor | `.cursor/skills/` | `~/.cursor/skills/` |
| OpenCode | `.opencode/skills/` | `~/.config/opencode/skills/` |

Many other agents that support `SKILL.md` skills read `.agents/skills/`. If your agent has no skills support, offer option 3 instead.

The skill goes into `<skills folder>/athar/`. If that folder already exists, ask the user whether to update it (replace it) or stop.

## 3. Download

Use whichever method works for you, in this order of preference.

**a) Sparse git clone** into a temporary folder:

```bash
git clone --depth 1 --filter=blob:none --sparse https://github.com/MrKanhan/athar.git <tmp>/athar
git -C <tmp>/athar sparse-checkout set skills/athar
```

Copy `<tmp>/athar/skills/athar` to `<skills folder>/athar`, then delete `<tmp>/athar`.

**b) Zip:** download https://github.com/MrKanhan/athar/releases/latest/download/athar-skill.zip and extract it into `<skills folder>`: it holds the `athar` folder. If that link fails, use https://github.com/MrKanhan/athar/archive/refs/heads/main.zip and extract `athar-main/skills/athar` to `<skills folder>/athar`.

**c) File by file:** download each file below from `https://raw.githubusercontent.com/MrKanhan/athar/main/skills/athar/<file>` to `<skills folder>/athar/<file>`.

### Files

- `SKILL.md`
- `scripts/check.mjs`
- `scripts/render_report.mjs`
- `scripts/serve.mjs`
- `assets/template.html`
- `assets/search.html`
- `assets/search.js`
- `references/variants.md`
- `references/browser.md`
- `references/report.md`
- `references/sources.md`
- `references/troubleshooting.md`

## 4. Verify

- `<skills folder>/athar/SKILL.md` exists, and its frontmatter starts with `name: athar`.
- If Node.js 18.3 or newer is available, `node "<skills folder>/athar/scripts/check.mjs" --version` prints `check.mjs 1.2.0` or newer. Missing Node.js is fine: the skill explains the options when it runs. Athar has no npm packages to install.
- If your agent loads skills only at startup, tell the user to restart it.

## 5. Tell the user

- It is installed at `<full path>`.
- Example request: "Find the online accounts of <name>. I know they use <username>." Requests in Arabic or Kurdish get the report in that language.
- To update, run this install prompt again. To uninstall, delete `<skills folder>/athar`.
- Use it lawfully only: your own footprint, due diligence or legitimate research. Never for stalking or harassment.
