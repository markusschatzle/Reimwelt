"""
api.py — FastAPI REST server for Reimwelt.

Endpoints:
  POST /api/rhymes       — find rhymes via rhyme_engine.find_rhymes()
  GET  /api/word/{word}  — full word detail from the DB
  GET  /api/synonyms/{word} — German synonyms grouped by meaning
  POST /api/analyze      — syllables, stress and rhyme part for a batch of words
  POST /api/suggest      — "did you mean" for words that look misspelled

Run:
  uvicorn api:app --reload --port 8000

Environment (same as rhyme_engine, sourced from .env):
  DATABASE_URL      — psycopg2 connection string (required)
  ALLOWED_ORIGINS   — comma-separated CORS origins (default "*" for dev)
"""

from __future__ import annotations

import dataclasses
import json
import os
import re
import threading
from typing import Any

import psycopg2
import psycopg2.extras
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from meanings import find_meanings
from thesaurus import find_synonyms, plain_synonyms
from typos import suggest

load_dotenv()

# ---------------------------------------------------------------------------
# App + CORS
# ---------------------------------------------------------------------------

app = FastAPI(title="Reimwelt API", version="1.0.0")

_raw_origins = os.environ.get("ALLOWED_ORIGINS", "*")
_origins: list[str] = (
    ["*"] if _raw_origins.strip() == "*"
    else [o.strip() for o in _raw_origins.split(",") if o.strip()]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

# ---------------------------------------------------------------------------
# Lazy DB connection for word-detail queries (single connection, not pooled)
# We deliberately do NOT share the rhyme_engine pool here so that api.py
# can be imported independently for testing.
# ---------------------------------------------------------------------------

DATABASE_URL: str = os.environ.get("DATABASE_URL", "")

def _word_detail_conn() -> psycopg2.extensions.connection:
    if not DATABASE_URL:
        raise RuntimeError(
            "DATABASE_URL environment variable is not set. "
            "Create a .env file or export it before starting the server."
        )
    return psycopg2.connect(DATABASE_URL)


# ---------------------------------------------------------------------------
# Request / Response models
# ---------------------------------------------------------------------------

class RhymeRequest(BaseModel):
    word: str = Field(..., min_length=1, max_length=200)
    source_lang: str = Field(..., min_length=2, max_length=10)
    target_langs: list[str] = Field(..., min_length=1)
    sort_mode: str = Field("balanced", pattern="^(purity|usefulness|balanced)$")
    meter: str | None = Field(None)
    stress_pattern: str | None = Field(None)
    syllable_count: int | None = Field(None, ge=1, le=20)
    limit: int = Field(50, ge=1)
    # Rhyme from the last stress, primary or secondary (poem editor)
    verse: bool = False


class EndingsRequest(BaseModel):
    suffix: str = Field(..., min_length=1, max_length=100)
    lang: str = Field("de", min_length=2, max_length=10)
    anywhere: bool = False
    pos: str | None = Field(None)
    meter: str | None = Field(None)
    syllable_count: int | None = Field(None, ge=1, le=20)
    limit: int = Field(200, ge=1, le=1000)


# ---------------------------------------------------------------------------
# Helper — ensure RhymeResult dataclasses are JSON-serialisable
# ---------------------------------------------------------------------------

def _serialise_result(r: Any) -> dict[str, Any]:
    if dataclasses.is_dataclass(r) and not isinstance(r, type):
        return dataclasses.asdict(r)
    if isinstance(r, dict):
        return r
    return dict(r)


# Sense register tags marking non-standard usage. When reconstructing
# synonyms/antonyms from raw_kaikki senses we skip senses carrying these, so a
# dated/slang sense (e.g. "warm" → "schwul") doesn't pollute everyday results.
# Grammatical tags (masculine, strong, plural, …) are unaffected.
_NONSTANDARD_SENSE_TAGS = frozenset({
    "slang", "vulgar", "obscene", "offensive", "derogatory", "pejorative",
    "slur", "ethnic-slur", "dated", "obsolete", "archaic", "humorous",
})


def _is_standard_sense(sense: Any) -> bool:
    """True unless the sense is tagged with a non-standard register tag."""
    if not isinstance(sense, dict):
        return True
    return not (_NONSTANDARD_SENSE_TAGS & set(sense.get("tags") or []))


# ---------------------------------------------------------------------------
# POST /api/rhymes
# ---------------------------------------------------------------------------

@app.post("/api/rhymes")
def post_rhymes(req: RhymeRequest) -> dict[str, Any]:
    # Import here so DATABASE_URL is fully loaded before rhyme_engine
    # initialises its connection pool.
    from rhyme_engine import find_rhymes  # noqa: PLC0415

    try:
        raw = find_rhymes(
            word=req.word,
            source_lang=req.source_lang,
            target_langs=req.target_langs,
            sort_mode=req.sort_mode,
            meter=req.meter,
            stress_pattern=req.stress_pattern,
            syllable_count=req.syllable_count,
            limit=req.limit,
            verse=req.verse,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Search failed: {exc}") from exc

    return {
        "query": raw["query"],
        "results": [_serialise_result(r) for r in raw["results"]],
        "compounds": [_serialise_result(r) for r in raw["compounds"]],
        "near": [_serialise_result(r) for r in raw["near"]],
        "endings": [_serialise_result(r) for r in raw["endings"]],
        "meta": raw["meta"],
    }


# ---------------------------------------------------------------------------
# GET /api/word/{word}
# ---------------------------------------------------------------------------

_WORD_DETAIL_SQL = """
SELECT
    id, word, language, ipa_raw, ipa, ipa_source,
    rhyme_part, stress_pattern, meter, syllable_count,
    pos, gender, definitions, etymology,
    synonyms, antonyms, inflections, hyphenation, audio_url,
    frequency_score, is_inflected_form, is_multiword,
    is_abbreviation, is_ghost_word, raw_kaikki
FROM words
WHERE word = %(word)s AND language = %(lang)s
-- All entries of a word share one frequency: "Haus" is the noun, not the village.
ORDER BY frequency_score DESC, (pos IS NOT DISTINCT FROM 'name'), id
LIMIT 1
"""


def _base_forms(raw: Any) -> list[str]:
    """Words this entry is a form or spelling variant of ("Häuser", "Strauss")."""
    if isinstance(raw, str):
        raw = json.loads(raw)
    senses = (raw or {}).get("senses") or []
    refs = [f for key in ("form_of", "alt_of") for s in senses for f in s.get(key) or []]
    return [f["word"] for f in refs if f.get("word")]


@app.get("/api/word/{word}")
def get_word(word: str, lang: str = Query(..., min_length=2, max_length=10)) -> dict[str, Any]:
    try:
        conn = _word_detail_conn()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    try:
        with conn:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                cur.execute(_WORD_DETAIL_SQL, {"word": word, "lang": lang})
                row = cur.fetchone()
            german = row is not None and lang == "de"
            extra_synonyms = plain_synonyms(conn, word) if german else []
            meanings = (
                find_meanings(conn, word, row["pos"], _base_forms(row["raw_kaikki"]))
                if german else None
            )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"DB query failed: {exc}") from exc
    finally:
        conn.close()

    if row is None:
        raise HTTPException(status_code=404, detail=f"Word '{word}' not found in language '{lang}'")

    data = dict(row)

    # Decode JSONB fields that psycopg2 may return as strings in older drivers
    for field_name in ("definitions", "synonyms", "antonyms", "inflections", "raw_kaikki"):
        val = data.get(field_name)
        if isinstance(val, str):
            try:
                data[field_name] = json.loads(val)
            except (json.JSONDecodeError, TypeError):
                pass

    # Fall back to raw_kaikki senses when dedicated columns are empty
    raw = data.get("raw_kaikki") or {}
    if isinstance(raw, dict):
        senses = raw.get("senses") or []
        if not data.get("synonyms"):
            seen: set[str] = set()
            syns: list[str] = []
            for sense in senses:
                if not _is_standard_sense(sense):
                    continue
                for s in (sense.get("synonyms") or []):
                    w = s.get("word") if isinstance(s, dict) else str(s)
                    if w and w not in seen:
                        seen.add(w)
                        syns.append(w)
            if syns:
                data["synonyms"] = syns
        if not data.get("antonyms"):
            seen_a: set[str] = set()
            ants: list[str] = []
            for sense in senses:
                if not _is_standard_sense(sense):
                    continue
                for a in (sense.get("antonyms") or []):
                    w = a.get("word") if isinstance(a, dict) else str(a)
                    if w and w not in seen_a:
                        seen_a.add(w)
                        ants.append(w)
            if ants:
                data["antonyms"] = ants

    # Wiktionary's own synonyms first, then OpenThesaurus (German only).
    own = data.get("synonyms") or []
    known = {(s.get("word") if isinstance(s, dict) else s) for s in own}
    added = [w for w in extra_synonyms if w not in known]
    if added:
        data["synonyms"] = [*own, *added]
    data["uses_openthesaurus"] = bool(added)

    # `definitions` is always English; this is {word, glosses} in German, or None.
    data["meanings_de"] = meanings

    return data


# ---------------------------------------------------------------------------
# GET /api/synonyms/{word}: German synonyms grouped by meaning (poem editor)
# ---------------------------------------------------------------------------

@app.get("/api/synonyms/{word}")
def get_synonyms(word: str) -> dict[str, Any]:
    if len(word) > 60:
        raise HTTPException(status_code=422, detail="Word too long")
    from rhyme_engine import get_db  # noqa: PLC0415

    try:
        with get_db() as conn:
            return find_synonyms(conn, word)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"DB query failed: {exc}") from exc


# ---------------------------------------------------------------------------
# POST /api/analyze — batch lookup for the poem editor
# ---------------------------------------------------------------------------

_ANALYZE_LANGS = ("de", "en")
# eSpeak is one subprocess per word, so cap how many a single request can start.
_ANALYZE_MAX_ESPEAK = 12
# Below this a word found only in the other language is treated as unknown.
_ANALYZE_MIN_FOREIGN_FREQ = 1e-6
# Letters with inner/outer apostrophes only. Also keeps "-x" style tokens from
# ever reaching the eSpeak command line as options.
_RE_POEM_WORD = re.compile(r"['\u2019]?[^\W\d_]+(?:['\u2019][^\W\d_]*)*")


class AnalyzeRequest(BaseModel):
    words: list[str] = Field(..., min_length=1, max_length=300)
    # Words the lexicon doesn't know are transcribed by eSpeak in this language.
    fallback_lang: str | None = Field(None, pattern="^(de|en)$")


_ANALYZE_SQL = """
SELECT word, language, ipa, stress_pattern, syllable_count, rhyme_part,
       frequency_score, raw_kaikki->'hyphenations' AS hyphenations
FROM words
WHERE word = ANY(%(forms)s)
  AND language = ANY(%(langs)s)
  AND syllable_count > 0
  AND is_abbreviation = FALSE
"""


def _spellings(token: str) -> list[str]:
    """Spellings to try for a token, best first (verse capitalises freely)."""
    plain = token.replace("\u2019", "'")
    out: list[str] = []
    for base in (plain, plain.strip("'"), plain.replace("'", "")):
        for form in (base, base.lower(), base[:1].upper() + base[1:].lower()):
            if form and form not in out:
                out.append(form)
    return out


def _syllable_parts(hyphenations: Any, word: str, count: int) -> list[str] | None:
    """Wiktionary's syllable breaks, if they match the word and its count."""
    for h in hyphenations if isinstance(hyphenations, list) else []:
        parts = h.get("parts") if isinstance(h, dict) else None
        if parts and len(parts) == count and "".join(parts).lower() == word.lower():
            return parts
    return None


def _word_info(
    ipa: str, pattern: str, lang: str, rhyme: str | None, freq: float,
    parts: list[str] | None,
) -> dict[str, Any]:
    from phonetics import extract_rhyme_part, normalize_rhyme_ipa  # noqa: PLC0415

    # In verse "Voegelein" rhymes on its secondary stress ("-lein"), so also
    # return the part from the last stress of either kind.
    tail = extract_rhyme_part(ipa.replace("\u02cc", "\u02c8"), lang)
    return {
        "stress": pattern,
        "rhyme": normalize_rhyme_ipa(rhyme, lang) if rhyme else None,
        "tail": tail,
        "freq": freq,
        "parts": parts,
    }


@app.post("/api/analyze")
def post_analyze(req: AnalyzeRequest) -> dict[str, Any]:
    """
    Look up every word in both languages. The client detects the language from
    the whole first verse, because single words ("hat") exist in several.
    """
    from phonetics import (  # noqa: PLC0415
        call_espeak, extract_rhyme_part, extract_stress_pattern,
    )
    from rhyme_engine import get_db  # noqa: PLC0415

    tokens = [
        w for w in dict.fromkeys(req.words)
        if len(w) <= 60 and _RE_POEM_WORD.fullmatch(w)
    ]
    forms = {t: _spellings(t) for t in tokens}

    by_form: dict[tuple[str, str], dict[str, Any]] = {}
    if tokens:
        try:
            with get_db() as conn:
                with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                    cur.execute(_ANALYZE_SQL, {
                        "forms": sorted({f for fs in forms.values() for f in fs}),
                        "langs": list(_ANALYZE_LANGS),
                    })
                    for row in cur.fetchall():
                        key = (row["word"], row["language"])
                        best = by_form.get(key)
                        if best is None or (
                            (row["frequency_score"] or 0) > (best["frequency_score"] or 0)
                        ):
                            by_form[key] = dict(row)
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"DB query failed: {exc}") from exc

    out: dict[str, dict[str, Any]] = {}
    espeak_left = _ANALYZE_MAX_ESPEAK
    for token in tokens:
        entry: dict[str, Any] = {}
        for lang in _ANALYZE_LANGS:
            row = next(
                (by_form[(f, lang)] for f in forms[token] if (f, lang) in by_form), None
            )
            if row and row["ipa"] and row["stress_pattern"]:
                entry[lang] = _word_info(
                    row["ipa"], row["stress_pattern"], lang, row["rhyme_part"],
                    row["frequency_score"] or 0.0,
                    _syllable_parts(row["hyphenations"], token, row["syllable_count"]),
                )
        fallback = req.fallback_lang
        # "ohn" is a clipped German "ohne", not the rare English headword.
        known = fallback in entry or any(
            i["freq"] >= _ANALYZE_MIN_FOREIGN_FREQ for i in entry.values()
        )
        if fallback and not known and espeak_left > 0:
            espeak_left -= 1
            ipa = call_espeak(token.replace("\u2019", "'"), fallback)
            pattern, count = extract_stress_pattern(ipa, token, fallback) if ipa else (None, 0)
            if ipa and pattern and count:
                entry[fallback] = _word_info(
                    ipa, pattern, fallback,
                    extract_rhyme_part(ipa, fallback), 0.0, None,
                )
        out[token] = entry
    return {"words": out}


# ---------------------------------------------------------------------------
# POST /api/suggest: "did you mean" (search and poem editor)
# ---------------------------------------------------------------------------

class SuggestRequest(BaseModel):
    words: list[str] = Field(..., min_length=1, max_length=60)
    lang: str = Field("de", min_length=2, max_length=10)


@app.post("/api/suggest")
def post_suggest(req: SuggestRequest) -> dict[str, Any]:
    """Only words that look misspelled are in the answer, with 1 to 3 suggestions."""
    from rhyme_engine import get_db  # noqa: PLC0415

    try:
        with get_db() as conn:
            found = {w: suggest(conn, w, req.lang) for w in dict.fromkeys(req.words)}
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"DB query failed: {exc}") from exc
    return {"suggestions": {w: s for w, s in found.items() if s}}


# ---------------------------------------------------------------------------
# POST /api/endings
# ---------------------------------------------------------------------------

@app.post("/api/endings")
def post_endings(req: EndingsRequest) -> dict[str, Any]:
    # Build the LIKE pattern: suffix search or anywhere search
    suffix_lower = req.suffix.lower()
    if req.anywhere:
        pattern = f"%{suffix_lower}%"
    else:
        pattern = f"%{suffix_lower}"

    # Build WHERE clauses dynamically
    conditions = [
        "language = %(lang)s",
        "LOWER(word) LIKE %(pattern)s",
        "word NOT LIKE '%% %%'",
        "is_ghost_word = FALSE",
    ]
    params: dict[str, Any] = {
        "lang": req.lang,
        "pattern": pattern,
        "limit": req.limit,
    }

    if req.pos is not None:
        conditions.append("pos = %(pos)s")
        params["pos"] = req.pos
    if req.meter is not None:
        conditions.append("meter = %(meter)s")
        params["meter"] = req.meter
    if req.syllable_count is not None:
        conditions.append("syllable_count = %(syllable_count)s")
        params["syllable_count"] = req.syllable_count

    where = " AND ".join(conditions)

    sql = f"""
        SELECT
            word, language, ipa, rhyme_part, stress_pattern,
            meter, syllable_count, pos, gender, frequency_score
        FROM words
        WHERE {where}
        ORDER BY frequency_score DESC
        LIMIT %(limit)s
    """

    try:
        conn = _word_detail_conn()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    try:
        with conn:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                cur.execute(sql, params)
                rows = cur.fetchall()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"DB query failed: {exc}") from exc
    finally:
        conn.close()

    results = [
        {**dict(row), "purity_score": 1.0}
        for row in rows
    ]

    return {
        "results": results,
        "meta": {"total": len(results)},
    }


# ---------------------------------------------------------------------------
# GET /api/top-words/{lang}
# Frequency-ranked lemma list for programmatic-SEO static generation
# (Next.js generateStaticParams + sitemap). Words only, deduped across POS.
# ---------------------------------------------------------------------------

_DEFAULT_TOP_POS = ["noun", "verb", "adj", "adv"]

# Rows in frequency order (walks idx_frequency and stops at LIMIT); words are
# deduped in Python. First occurrence == MAX(frequency_score) per word, so this
# matches a GROUP BY word ORDER BY max DESC without aggregating the whole
# language (that took ~20 s and stalled builds/sitemaps).
_TOP_WORDS_SQL = """
SELECT word
FROM words
WHERE language = %(lang)s
  AND frequency_score > 0
  AND is_ghost_word = FALSE
  AND is_multiword = FALSE
  AND is_inflected_form = FALSE
  AND pos = ANY(%(pos)s)
ORDER BY frequency_score DESC
LIMIT %(fetch)s
"""


# Top lists only change with an ETL run, so cache them for the process
# lifetime. One lock per key: concurrent build workers wait for the single
# in-flight query instead of each starting their own.
_list_cache: dict[tuple, list[str]] = {}
_list_locks: dict[tuple, threading.Lock] = {}
_list_locks_guard = threading.Lock()


def _cached_list(key: tuple, compute) -> list[str]:
    if key in _list_cache:
        return _list_cache[key]
    with _list_locks_guard:
        lock = _list_locks.setdefault(key, threading.Lock())
    with lock:
        if key not in _list_cache:
            value = compute()
            if len(_list_cache) >= 64:  # arbitrary limit/pos combos from crawlers
                _list_cache.clear()
            _list_cache[key] = value
    return _list_cache[key]


def _query_top_words(lang: str, pos_list: list[str], limit: int) -> list[str]:
    conn = _word_detail_conn()
    try:
        with conn, conn.cursor() as cur:
            fetch = limit * 3
            while True:
                cur.execute(
                    _TOP_WORDS_SQL,
                    {"lang": lang, "pos": pos_list, "fetch": fetch},
                )
                rows = cur.fetchall()
                words = list(dict.fromkeys(r[0] for r in rows))
                if len(words) >= limit or len(rows) < fetch:
                    return words[:limit]
                fetch *= 2
    finally:
        conn.close()

@app.get("/api/top-words/{lang}")
def get_top_words(
    lang: str,
    limit: int = Query(1000, ge=1, le=100000),
    pos: str | None = Query(None, description="Comma-separated POS filter"),
) -> JSONResponse:
    pos_list = (
        [p.strip() for p in pos.split(",") if p.strip()] if pos else _DEFAULT_TOP_POS
    )

    try:
        words = _cached_list(
            ("words", lang, tuple(pos_list), limit),
            lambda: _query_top_words(lang, pos_list, limit),
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"DB query failed: {exc}") from exc

    return JSONResponse(
        content={"lang": lang, "count": len(words), "words": words},
        headers={"Cache-Control": "public, max-age=86400"},
    )


# ---------------------------------------------------------------------------
# GET /api/top-endings/{lang}
# Most common orthographic word-final suffixes (length 3–5), ranked by how many
# words share them. Feeds Next.js generateStaticParams + sitemap for the
# /[lang]/reimendung/{ending} pages.
# ---------------------------------------------------------------------------

_TOP_ENDINGS_SQL = """
WITH suffixes AS (
    SELECT lower(right(word, n)) AS ending
    FROM words
    CROSS JOIN (VALUES (3), (4), (5)) AS lens(n)
    WHERE language = %(lang)s
      AND is_ghost_word = FALSE
      AND is_multiword = FALSE
      AND is_inflected_form = FALSE
      AND char_length(word) > n
)
SELECT ending, count(*) AS n
FROM suffixes
WHERE ending ~ '^[a-zäöüß]+$'
GROUP BY ending
HAVING count(*) >= %(min_count)s
ORDER BY n DESC
LIMIT %(limit)s
"""

@app.get("/api/top-endings/{lang}")
def get_top_endings(
    lang: str,
    limit: int = Query(200, ge=1, le=5000),
    min_count: int = Query(15, ge=1),
) -> JSONResponse:
    def compute() -> list[str]:
        conn = _word_detail_conn()
        try:
            with conn, conn.cursor() as cur:
                cur.execute(
                    _TOP_ENDINGS_SQL,
                    {"lang": lang, "min_count": min_count, "limit": limit},
                )
                return [r[0] for r in cur.fetchall()]
        finally:
            conn.close()

    try:
        endings = _cached_list(("endings", lang, limit, min_count), compute)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"DB query failed: {exc}") from exc

    return JSONResponse(
        content={"lang": lang, "count": len(endings), "endings": endings},
        headers={"Cache-Control": "public, max-age=86400"},
    )

