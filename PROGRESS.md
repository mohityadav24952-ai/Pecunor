# Progress

Read this file first in a new chat, then `docs/TRAINING_LOG.md` for the models or `docs/EVALUATION.md` for the assistant.

**Status on 2026-12-27:** Release 1 and Release 2 are finished and live: https://pecunor.vercel.app, API https://pecunor-api.onrender.com.
The results of the assistant are not human-checked.

## Release 1: done
- Pipeline (DuckDB and Spark), 35 past-only features, five models, evaluation, cases, API, dashboard, all documents.
- Kaggle runs on HI-Small and LI-Small. Graph features raise PR-AUC from 0.207 to 0.436. GNN 0.444, no clear difference.
- Training log, report and PDF. Proof files: `docs/training/`.
- Deployed. Suraj reported on 2026-12-26 that wrong password, login, note, open, escalate and an API restart work on the live site.

## Release 2: stages

| Stage | State |
|---|---|
| 1. Plan and acceptance tests A16 to A30 | Done |
| 2. Official sources, 27 notes, search | Done and measured |
| 3. Template report and fact checker | Done. Works for all 60 cases without a key |
| 4. LangGraph agent and safety | Done. Tested with a fake model and with the real one |
| 5. Table `drafts` and routes | Done |
| 6. New pages, tour and report panel | Done. Two rounds of screenshots and fixes |
| 7. Evaluation | Done: 42 reports with `openai/gpt-oss-120b`. Not human-checked |
| 8. Documents, full tests, pull request | Done: https://github.com/mohityadav24952-ai/Pecunor/pull/1 |

## Acceptance tests

| Test | State |
|---|---|
| A1 to A15 | Passed (Release 1) |
| A16 to A20, A22 to A26 | Passed in automatic tests, with a fake model |
| A21 injected notes | Passed with a fake model. With the real model, 0 of 6 injected notes were obeyed |
| A27 evaluation | Passed: template, agent without and with checker. Raw answers are in `eval/` |
| A28 memory under 512 MB | Passed in GitHub Actions on 2026-12-26: highest use 128 MB while it wrote 3 template drafts, run 51968999020 |
| A29 panel in the browser | Passed: web tests and a local browser check with a fake model |
| A30 page widths, keyboard, reduced motion | Passed in a local browser check: no sideways scroll at 375, 768 and 1440 px, text contrast AA |

## Live check of Release 2 on 2026-12-27
- Old cases, notes, status and audit log were kept. The table `drafts` works on PostgreSQL.
- Creating and approving without a login is refused. Pages checked at 1440 px (case) and 375 px (home, tour).
- PC-0060: version 1 came from the template, because the server could not reach the AI model. Spaces or a new line around the pasted key give
  this message, and the server removes them now. After that, version 2 was written by the AI model, repaired once, and
  passed the fact check. Reject and both drafts are in the audit log.
- PC-0060, version 3: two repeated sentences were removed by hand, then the version was approved again. Version 2 is kept as "replaced".
- PC-0003: the AI draft failed the fact check, so the template was used, as planned.
- PC-0044: written by the AI model, repaired once, all facts correct. The number of flagged payments still stands there twice.
- Reported by Suraj, not checked again by the assistant: a wrong amount in an edit was refused, an approved report was kept after a restart,
  and commit `508c103` is live on Render.

## New design (2026-12-27, branch `ui-redesign`)
Only `web/` changed: no API, model, data or result was touched. A first, all-dark version was rejected and replaced.
- New home page with a real case as the opening, new `/cases` page, new case page, clearer results, how-it-works and tour pages.
- New: zoom and move the map, select an account, filter by status and shape, pages of 15 cases, a preview of the case.
- Removed: the server badge in the header, the hero picture and the risk bars. Reasons are in decisions 54 to 60.
- Checked in a browser with a local API: wrong password, login, note, draft, wrong edit refused, citation, approve, escalate, print
  view, and the saved demo cases with the API off. No sideways page scroll at 360, 390, 768, 1024, 1366, 1440 and 1920 px. Text
  contrast AA on all pages (text inside drawings was checked only by eye).
- Not checked: a real phone, a screen reader, and a login on the live site with the new design.
- Live since 2026-12-27 (commit `666c9a7`). All pages, the live data and the report of PC-0060 were checked on the live site.
- Added after that: a day and night button (decision 61). Checked locally in night mode: text contrast on all pages, print, 360, 390 and
  1440 px.

## Easier first visit (2026-12-28)
Only `web/` and documents changed. Decisions 62 to 64.
- Home: a case that explains itself in four steps, then three cases to start with. Case page: plain title, amounts on the lines of small
  cases, reasons first. Larger headings and more space on all pages.
- Checked with a local API: login, open, note, template draft, approve, escalate. No sideways page scroll on six pages at 360, 768, 1024
  and 1440 px. Text contrast 4.5:1 or more, day and night (text inside drawings was not measured).
- Not checked: a real phone, a screen reader, the live site.

## Emerald design (2026-12-28, on `main` and live)
Only `web/` and documents changed. Decisions 65 to 69.
- New colours for day and night, a home story that follows the scrolling, filters above the case list, payment bars under the map, buttons
  for the previous and next payment, a clickable tour, a chart of the five models, and one connected line on "How it works".
- Checked in a local browser: login, open, note, template draft, approve and escalate with a local API. No sideways page scroll on six pages at
  360, 390, 768, 1024 and 1440 px. Text contrast 4.5:1 or more, day and night (text inside drawings was not measured).
- After the push, the live site was opened in a browser and all six GitHub jobs passed.
- Not checked: a real phone, a screen reader, a browser set to reduced motion (only the style rules were read), a login on the live site.

## README and video (2026-12-28)
- `README.md` now starts with the story of one case, then the results, the limits and the app screens.
- A two-minute video with a female voice was made. It is not in this repo. When it is online, put its link between the
  `video:start` and `video:end` marks in `README.md`.

## What the old site did badly, and what changed (Release 2)
Used like a first-time visitor on desktop and mobile:

| Problem | Now |
|---|---|
| The first line described one case, not the product. No clear button | One sentence about Pecunor and one button to the tour |
| "Loading case" for more than 4 seconds | Built-in cases at once, then live data |
| Words such as ACH and PR-AUC without explanation | One simple line where they appear |
| "These two accounts had 0 payments in 72 h" | "The sender had not paid this receiver in the previous 72 hours" |
| Results began with a PR-AUC difference | "Of 100 alerts, about 44 are correct", then the weak points |
| The trail was cut off on mobile | It fits the screen |

## Not checked yet
- Live site: the login limit and waking a sleeping API.
- No real first-time visitor has tried the new pages.

## Blocked: only a person can do these
1. Hand-check sheet: `docs/EVALUATION.md`, section 6.
2. Tell the assistant who started the Kaggle notebooks, where the code ZIP came from, and if a run failed or was repeated. Then correct
   `docs/TRAINING_LOG.md` and `docs/TRAINING_REPORT.md`, section 13.

## Exact next command
Look at the live site on a phone, in day and night mode. After that, a person fills in `eval/hand_check.csv`. Then count the yes and no answers for each kind of report and add them to
`docs/EVALUATION.md`.

The Kaggle output is in `outputs\hi_small` on the laptop that made the first update. It is not in Git, so keep a copy of
`pecunor_results.zip`.
