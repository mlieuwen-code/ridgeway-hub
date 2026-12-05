# Ridgeway Hub: handoff

Last updated: 2026-12-04

## What it is
A shared hub for Matt and Josh Mulder (Ridgeway Aluminum): per-jobsite messages, floors and units (Measured / Fabricated / Installed / Glass / Need to fix), contacts, photos, site plan details, deficiencies and files, plus an All messages view.

## Two versions
| Version | Where | Status |
|---|---|---|
| Claude artifact | https://claude.ai/artifact/NGokLykSmArGhdFYyxyyLk (slug `ac44e0a1-c1d2-4312-ae90-9045b9764349`) | Live, holds all the data today (collections `jobs`, `items`, `floors`) |
| Standalone (GitHub Pages + Google Apps Script) | Planned repo `mlieuwen-code/ridgeway-hub` | Code written and tested against a simulated backend on Dec 4. **Not deployed yet.** |

## Standalone: what is left to do
1. **Repo.** Matt creates an empty public repo `ridgeway-hub` (this session could not create repos). Then add it with push access, push `index.html`, `shim.js`, `config.js`, `ra-light.png`, `apps-script/Code.gs`, and turn on GitHub Pages (branch `main`, root).
2. **Backend.** In Matt's work Google account (matt@ridgewayaluminum.com), create an Apps Script project "Ridgeway Hub", paste `apps-script/Code.gs`, set script property `HUB_CODE` (ask Matt, never commit it), deploy as web app (Execute as Me, access Anyone). Put the web app URL in `config.js` as `window.HUB_API`.
3. **Move the data.** Export the artifact's `jobs`, `items` and `floors` collections into one JSON file shaped `{jobs:{id:doc}, items:{id:doc}, floors:{id:doc}}`, named `Ridgeway Hub - data.json`, in Matt's Drive before the backend first runs (it picks the file up by name). Change `by` values that are Claude user ids to "Matt" or "Josh". Uploaded photos/files in the artifact (if any by then) need re-uploading.
4. **Drive folder.** The backend creates `Ridgeway Hub Files`. Share it with Josh so file links open for him.
5. Give Matt and Josh the link with the code once: `…/ridgeway-hub/#code-THECODE` saves it on the phone.

## How the standalone works
- `index.html` is the artifact page with small changes: loads `config.js` and `shim.js`, file links go through `HUB_LINK`, images through `HUB_BLOB`, any file type allowed (`HUB_ANYTYPE`).
- `shim.js` provides `window.claude.use("db" | "assets" | "user")` over the Apps Script API, so the page code is the same in both versions. It shows the hub-code screen, then "Who is using this phone?" (name kept on the phone). It polls for changes every 15 seconds.
- `Code.gs` actions (all POST, all need the hub code): `rev`, `load`, `write` (ops set / merge / delete on `jobs/…`, `items/…`, `floors/…`), `upload`, `file`, `delfile` (moves to Drive trash). 8 wrong codes locks for 15 minutes.
- Data lives in `Ridgeway Hub - data.json`; uploads live in the `Ridgeway Hub Files` Drive folder. Nothing private is in the repo.

## Rules
- Keep the hub code and any PIN out of the public repo.
- Matt is not a developer: explain in shop terms. He likes to see it first, then says "push it".
