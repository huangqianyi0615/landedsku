---
repo_name: landedsku
main_branch: main
staging_branch: ai-staging
verify_cmd: python3 -m compileall -q landedsku tests && python3 -m unittest discover -s tests -q
concurrency_cap: 2
max_review_rounds: 2
forbidden_paths:
  - .github
  - WORKFLOW.md
  - web/desktop-shell.js
  - web/desktop-shell.css
  - src-tauri
extra_path:
  - /opt/homebrew/bin
  - /opt/homebrew/sbin
---

# LandedSKU Autonomous Workflow Rules

- Preserve 100% zero-dependency Python 3.14 stdlib backend and pure static `web/` frontend (NO Node.js, NO npm, NO external CDN `<link>`/`<script>` tags).
- `web/index.html` MUST work seamlessly offline via `file://` as well as hosted on Cloudflare Pages / Vercel.
- NEVER require buyers to run Python locally; NEVER include banned domestic marketplace keywords (`CDK`, `激活码`, `卡密`) in UI copy.
- Always keep all platform fee/tariff defaults editable by the user and preserve the explicit `"Reference defaults as of 2026-11"` + non-tax/non-customs/non-legal disclaimer.
- Keep Python golden formulas (`landedsku/calculator.py`) and browser JS formulas (`web/app.js`) mathematically aligned to $0.01.
- Every change must include automated unit tests and pass `python3 -m compileall -q landedsku tests && python3 -m unittest discover -s tests -q`.
