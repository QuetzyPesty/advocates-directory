# Advocates directory

A directory and screener of Indian advocates, their courts, firms and relationships.

## Stack
Node 22.5+ (built-in `node:sqlite`), no runtime dependencies. Playwright for tests.

## Where to look
- `db/` – schema (`01-schema.sql`) and taxonomy; `directory.sqlite` is generated
- `data/` – committed JSON datasets; `data/private/` is gitignored
- `scripts/` – build, import, converters, cause-list scraper, static export
- `src/` – local server (`server.js`) and views
- `tests/` – Playwright smoke tests
- `.github/workflows/` – cause list, AoR roll, Pages deploy

## Commands
- `npm run build` (destructive rebuild), `npm start`, `npm run export`, `npm run serve` (dist with live-saved notes/links), `npm test`, `npm run test:unit`
- `npm run scrape:hc` (Delhi and Karnataka lists), `npm run derive:causelist`, `npm run duplicates`

## Gotchas
- The repo and its Pages site are public: nothing from `data/private/` may be committed.
- Files with `"_merge": true` are overlays, loaded after all datasets.
- A local `dist/` export includes private-dataset people; the Pages build does not.

- Karnataka lists need the causelist checker folder (`KARHC_TOOLS`) and run locally only.
- `person_activity` is a hidden score: do not display or export it.
- `db/review/` (gitignored) holds unmatched names and possible duplicates.

## Docs
`SPEC.md`, `README.md`, `docs/DATA-DICTIONARY.md`, `ROADMAP.md`, `STATE.md`
