# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Project Is

**Reimmaschine v3** is a multilingual rhyme-search engine. Users enter a German (or other language) word and get back phonetically-ranked rhymes. The backend uses PostgreSQL + IPA phoneme feature vectors; the frontend is Next.js (App Router) and adds server-rendered, SEO-indexable pages per word, ending, and language-pair.

## Development Commands

### Backend
```powershell
# Activate virtual environment
.venv\Scripts\activate

# Start API server (port 8000)
uvicorn api:app --reload --port 8000

# CLI search (useful for quick testing without the UI)
python cli.py rhymes "Zeit" --source de --target de --sort balanced
python cli.py rhymes "Haus" --source de --target de,en

# Tests (test_rhymes.py runs against the local DB)
pip install -r requirements-dev.txt
python -m pytest -n 4 tests

# ETL: import/re-import linguistic data
python etl.py --input data/raw-wiktextract-data.jsonl.gz --db $env:DATABASE_URL --languages de en fr
```

### Frontend (Next.js — see [web/README.md](web/README.md))
```powershell
cd web
npm install
npm run dev      # Dev server → http://localhost:5173 (proxies /api to :8000)
npm run build    # Production build (prebuilds top-N SEO pages; rest via ISR)
npm run start    # Production server → http://localhost:3000
```

### Full stack: start backend in one terminal, frontend in another.

### PowerShell launcher (sets UTF-8 console encoding):
```powershell
.\reimmaschine.ps1
```

## Architecture

### Backend (`/`)
- **[api.py](api.py)** — FastAPI app. Main routes: `POST /api/rhymes`, `GET /api/word/{word}`, `POST /api/endings`, `POST /api/analyze` (batch syllables/stress for the poem editor), `POST /api/suggest` (typos). Lazy-imports `rhyme_engine` on first request.
- **[rhyme_engine.py](rhyme_engine.py)** — Core logic. Maintains a `ThreadedConnectionPool` (1–10 connections). `find_rhymes()` looks up the input word's IPA, extracts the rhyme part, queries DB for phonetically similar words, scores them via `PHONEME_FEATURES` articulatory distance, deduplicates, and sorts.
- **[phonetics.py](phonetics.py)** — IPA utilities: `extract_rhyme_part()`, `extract_stress_pattern()`, `classify_meter()`, optional eSpeak-ng wrapper (`call_espeak()`) for stress recovery in German/English. eSpeak is an optional system dependency.
- **[etl.py](etl.py)** — One-time/refresh import: reads gzipped Kaikki/Wiktextract JSONL, calls phonetics module, scores frequency via `wordfreq`, batch-inserts to PostgreSQL.
- **[cli.py](cli.py)** — Rich terminal UI for rhyme search (wraps `rhyme_engine` directly).
- **[thesaurus.py](thesaurus.py)** — German synonyms from OpenThesaurus (own `thesaurus` table, filled by `scripts/import_openthesaurus.py`, safe to re-run). The licence requires naming and linking openthesaurus.de wherever they are shown (`ThesaurusCredit.jsx`).
- **[meanings.py](meanings.py)** — German meanings from the German Wiktionary (own `meanings_de` table, filled by `scripts/import_dewiktionary.py`, safe to re-run). CC BY-SA: name and link the source wherever they are shown. `words.definitions` is English.
- **[scripts/](scripts/)** — one-time data-pipeline helpers (`fix_*`, `migrate_*`, `backfill_*`) already applied to the DB; not part of the running application.

### Frontend (`web/` — Next.js App Router)
The interactive rhyme tool plus programmatic-SEO pages (word, ending, and cross-language). Full structure, URL patterns, and "how to add a language" live in **[web/README.md](web/README.md)**. Key bits:
- **`web/src/views/`** — page bodies: `ReimePage.jsx` (the search island, reused by the landing and the SSR word/cross pages), `EndungenPage.jsx`, `DichtenPage.jsx` (poem editor; its analysis lives in `web/src/poem.js`), `wissenswelt/`.
- **`web/src/components/`** — UI components (`"use client"`): `SearchBar`, `FilterBar`, `WordChip`, `WordDetailPanel`, `RelatedWords`, `Breadcrumbs`, `Header`, `Footer`, …
- **`web/src/api.js`** (client `fetch`) vs **`web/src/server-api.js`** (server-side SSR/SSG/ISR fetching).
- **`web/src/{utils,constants,routes}.js`** — shared ranking/dedup (`sortResults`, `deduplicateResults`, `wordFormPenalty`, `freqNorm`), labels, and the localized route map (edit `routes.js` to add a language).
- **`web/src/ThemeContext.jsx`** — dark/light theme, persisted to `localStorage`. No Redux; local `useState` + Context.

### Database
PostgreSQL. The `words` table has columns: `word`, `language`, `ipa`, `ipa_raw`, `rhyme_part`, `stress_pattern`, `meter`, `syllable_count`, `pos`, `gender`, `frequency_score`, `definitions` (JSONB), `synonyms` (JSONB), `inflections` (JSONB), and boolean flags (`is_inflected_form`, `is_multiword`, `is_abbreviation`, `is_ghost_word`). All SQL in `rhyme_engine.py` uses parameterised queries.

### Environment
```
DATABASE_URL=postgresql://postgres:PASSWORD@localhost:5432/rhymes
ESPEAK_TIMEOUT=5        # optional
ESPEAK_CACHE_SIZE=50000 # optional
DEFAULT_LIMIT=50        # optional
DEFAULT_SORT_MODE=balanced # optional
```

## Key Design Decisions

- **Rhyme matching is phoneme-distance based**, not string-suffix based. `PHONEME_FEATURES` in `rhyme_engine.py` encodes articulatory features (manner, place, voicing) for every IPA symbol. This enables cross-language rhymes (e.g., German ↔ English).
- **Pure rhymes are never mixed with others.** `find_rhymes()` returns `results` (pure), `endings` (same last syllable, stressed elsewhere, "Diktator" for "Tor"), `compounds` of the search word ("Unglück" for "Glück") and `near` (other sounds, "Blick"); the UI shows them in this order, each in its own list (`RhymeGroup.jsx`). Which sounds count as near is the table in `near_rhymes.py`. Other compounds rhyme on their last word ("Frühstück" on "Glück"): the data marks that second stress only sometimes, so `_compound_head()` finds it by spelling and sound.
- **German IPA has one notation.** Wiktionary and eSpeak write the same sounds differently; `_DE_RHYME_RULES` in `phonetics.py` unifies them, and `correct_ipa()` replaces transcriptions known to be wrong, including the vowels eSpeak shortens before ß or st ("größte", "Fußball", "tröstet"). After changing either, run `scripts/migrate_german_rhyme_notation.py` (dry run by default) on every database.
- **Swiss and pre-1996 spellings are hidden.** "gross" and "Schluß" are in the dictionary next to "groß" and "Schluss"; `spelling.py` finds them (and leaves real pairs like Masse/Maße alone), `scripts/migrate_german_spelling_variants.py` sets `is_ghost_word` and gives them the sound of the standard spelling. Run it on every database, and again after an ETL import.
- **Typos get a hint, never a correction.** `typos.py` (`POST /api/suggest`) finds a much more common word one slip away. A false hint is worse than none, so compounds ("Nebelmeer") and clipped verse forms ("ziehn") must stay silent: add such words to `tests/test_typos.py` when changing it. Shown as "Meintest du …?" in both rhyme searches and as a wavy line in the poem editor (toggle "Rechtschreibung").
- **Keyboard and screen readers:** use `Listbox.jsx` for every dropdown and `WordList.jsx` around every group of `WordChip`s (one Tab stop, arrow keys inside). Results and loading are announced by one short `sr-only` `role="status"` line, not by `aria-live` on the content. When a click removes its own button, put the focus somewhere (`focus.js`).
- **Scoring uses two modes:** "purity" (85% phoneme quality + 15% frequency) vs "usefulness" (15% + 85%). `sortMode` is passed through from the frontend filter.
- **Deduplication runs on the frontend** in `web/src/utils.js`—`deduplicateResults()` keeps one canonical form per lemma (prefers uppercase initials). The backend returns all variants.
- **eSpeak is optional.** If not installed, stress and meter fields may be null; the UI handles this gracefully.
- **API proxy** — `web/next.config.js` rewrites `/api/*` → the FastAPI backend (`INTERNAL_API_URL`, default `http://127.0.0.1:8000`) in dev and prod, so client code uses relative `/api` URLs. Server components fetch the backend directly for SSR/SSG/ISR.

## Product Principles (from PRODUCT.md)

- Content is the UI — the word list is the product, chrome must recede.
- One action at a time: search → results → detail panel.
- Restrained accent color; readable contrast (WCAG 2.1 AA minimum, 4.5:1).
- Animations confirm state changes only — no decorative motion.
- Respect `prefers-reduced-motion`.
