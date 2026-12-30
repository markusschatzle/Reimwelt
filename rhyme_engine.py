"""
rhyme_engine.py — Core rhyme-search backend for the Reimmaschine app.

Provides:
  - ThreadedConnectionPool-backed DB access via get_db() context manager
  - PHONEME_FEATURES module-level constant (IPA → articulatory feature vector)
  - phoneme_distance() / rhyme_part_similarity() cross-language purity scoring
  - find_rhymes()       — main search entry point
  - RhymeResult         — result dataclass
  - get_word_data()     — word inspection
  - update_word_field() — single-field DB update with whitelist guard
  - reprocess_ipa()     — re-run full IPA pipeline for a stored word
  - find_data_issues()  — data-quality audit report

All DB queries use parameterised queries exclusively; no SQL string
formatting is performed anywhere in this module.

Configuration (environment variables):
  DATABASE_URL        — required psycopg2 connection string
  ESPEAK_TIMEOUT      — default 5 (seconds)
  ESPEAK_CACHE_SIZE   — default 50000
  DEFAULT_LIMIT       — default 50
  DEFAULT_SORT_MODE   — default 'balanced'
"""

from __future__ import annotations

import contextlib
import json
import logging
import math
import os
import re
import threading
from dataclasses import dataclass, field
from typing import Any, Generator

import psycopg2
import psycopg2.extras
import psycopg2.pool

from near_rhymes import near_variants
from phonetics import (
    ESPEAK_USEFUL_LANGS,
    call_espeak,
    classify_meter,
    clean_ipa,
    correct_ipa,
    extract_rhyme_part,
    extract_stress_pattern,
    get_authoritative_ipa,
    is_vowel_at,
    normalize_rhyme_ipa,
)
from spelling import fold

log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

DATABASE_URL: str = os.environ.get("DATABASE_URL", "")
DEFAULT_LIMIT: int = int(os.environ.get("DEFAULT_LIMIT", "50"))
DEFAULT_SORT_MODE: str = os.environ.get("DEFAULT_SORT_MODE", "balanced")

# ---------------------------------------------------------------------------
# Connection pool
# ---------------------------------------------------------------------------

_POOL_MAX = 10
_pool: psycopg2.pool.ThreadedConnectionPool | None = None
_pool_lock = threading.Lock()
# FastAPI runs sync handlers in a 40-thread pool; getconn() raises PoolError
# instead of waiting when all connections are out, so gate checkouts.
_pool_slots = threading.BoundedSemaphore(_POOL_MAX)


def _get_pool() -> psycopg2.pool.ThreadedConnectionPool:
    """
    Lazily initialise and return the module-level ThreadedConnectionPool.

    The pool is created on the first call using DATABASE_URL from the
    environment.  Raises RuntimeError if DATABASE_URL is not set.

    Returns
    -------
    The module-level ThreadedConnectionPool instance.
    """
    global _pool
    with _pool_lock:
        if _pool is None:
            if not DATABASE_URL:
                raise RuntimeError(
                    "DATABASE_URL environment variable is not set.  "
                    "Export it before importing rhyme_engine."
                )
            _pool = psycopg2.pool.ThreadedConnectionPool(
                minconn=1,
                maxconn=_POOL_MAX,
                dsn=DATABASE_URL,
            )
            log.debug("Connection pool created (min=1, max=%d).", _POOL_MAX)
    return _pool


@contextlib.contextmanager
def get_db() -> Generator[psycopg2.extensions.connection, None, None]:
    """
    Context manager that checks out a connection from the pool, yields it,
    and returns it cleanly on exit (rolling back any uncommitted transaction
    so the connection is always in a clean state when returned).

    Usage::

        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
    """
    pool = _get_pool()
    with _pool_slots:
        conn = pool.getconn()
        try:
            yield conn
        except Exception:
            conn.rollback()
            raise
        finally:
            pool.putconn(conn)

# ---------------------------------------------------------------------------
# Phoneme feature vectors
#
# Vowels  — 5 features: [height, backness, roundedness, length, nasality]
#   height:      0.0 = open (a)  →  1.0 = close (i/u)
#   backness:    0.0 = front     →  0.5 = central  →  1.0 = back
#   roundedness: 0.0 = unrounded →  1.0 = rounded
#   length:      0.0 = short     →  1.0 = long
#   nasality:    0.0 = oral      →  1.0 = nasal
#
# Consonants — 6 features: [place, manner, voiced, nasal, lateral, continuant]
#   place:       0.0 = bilabial  →  1.0 = glottal   (see scale below)
#   manner:      0.0 = stop      →  1.0 = approximant
#   voiced:      0.0 = voiceless →  1.0 = voiced
#   nasal:       0.0 = non-nasal →  1.0 = nasal
#   lateral:     0.0 = non-lat.  →  1.0 = lateral
#   continuant:  0.0 = non-cont. →  1.0 = continuant
#
# Place scale (approximate):
#   bilabial=0.00  labiodental=0.10  dental=0.20  alveolar=0.30
#   post-alveolar=0.40  palatal=0.50  velar=0.70  uvular=0.85  glottal=1.00
#
# Manner scale:
#   stop=0.00  affricate=0.25  fricative=0.50  nasal=0.60
#   trill=0.70  tap=0.75  lateral=0.85  approximant=1.00
# ---------------------------------------------------------------------------

PHONEME_FEATURES: dict[str, list[float]] = {
    # ------------------------------------------------------------------
    # VOWELS  [height, backness, roundedness, length, nasality, diphthong]
    #   diphthong: 0.0 = monophthong, 1.0 = diphthong
    # ------------------------------------------------------------------

    # --- Open / low vowels ---
    "a":  [0.00, 0.30, 0.0, 0.0, 0.0, 0.0],
    "aː": [0.00, 0.30, 0.0, 1.0, 0.0, 0.0],
    "ɑ":  [0.00, 1.00, 0.0, 0.0, 0.0, 0.0],
    "ɑː": [0.00, 1.00, 0.0, 1.0, 0.0, 0.0],
    "ɒ":  [0.00, 1.00, 1.0, 0.0, 0.0, 0.0],

    # --- Near-open ---
    "æ":  [0.20, 0.00, 0.0, 0.0, 0.0, 0.0],
    # ɐ (near-open central) is the German/Dutch vocalized-r and serves as
    # an unstressed central vowel essentially equivalent to ə in cross-language
    # contexts.  Height moved from 0.15 → 0.40 so that distance(ɐ, ə) ≈ 0.04
    # (was 0.14), reflecting the fact that the two symbols are freely
    # interchangeable between transcription traditions.
    "ɐ":  [0.40, 0.50, 0.0, 0.0, 0.0, 0.0],

    # --- Open-mid ---
    "ɛ":  [0.40, 0.00, 0.0, 0.0, 0.0, 0.0],
    "ɛː": [0.40, 0.00, 0.0, 1.0, 0.0, 0.0],
    "œ":  [0.40, 0.00, 1.0, 0.0, 0.0, 0.0],
    "ɜ":  [0.40, 0.50, 0.0, 0.0, 0.0, 0.0],
    "ɜː": [0.40, 0.50, 0.0, 1.0, 0.0, 0.0],
    "ɔ":  [0.40, 1.00, 1.0, 0.0, 0.0, 0.0],
    "ɔː": [0.40, 1.00, 1.0, 1.0, 0.0, 0.0],
    "ʌ":  [0.40, 0.70, 0.0, 0.0, 0.0, 0.0],

    # Rhotic schwas — American English 'er' (unstressed) / 'ɜr' (stressed).
    # The rhotic quality is not captured in the current 6-feature scheme;
    # we approximate them as plain central vowels so cross-dialect scoring
    # (EN 'fire' /faɪɚ/ vs DE 'Eier') works naturally.
    "ɚ":  [0.50, 0.50, 0.0, 0.0, 0.0, 0.0],  # unstressed rhotic schwa (≈ ə)
    "ɝ":  [0.40, 0.50, 0.0, 0.0, 0.0, 0.0],  # stressed rhotic schwa  (≈ ɜ)

    # --- Mid ---
    "e":  [0.70, 0.00, 0.0, 0.0, 0.0, 0.0],
    "eː": [0.70, 0.00, 0.0, 1.0, 0.0, 0.0],
    "ø":  [0.70, 0.00, 1.0, 0.0, 0.0, 0.0],
    "øː": [0.70, 0.00, 1.0, 1.0, 0.0, 0.0],
    "o":  [0.70, 1.00, 1.0, 0.0, 0.0, 0.0],
    "oː": [0.70, 1.00, 1.0, 1.0, 0.0, 0.0],
    "ə":  [0.50, 0.50, 0.0, 0.0, 0.0, 0.0],

    # --- Near-close ---
    "ɪ":  [0.85, 0.10, 0.0, 0.0, 0.0, 0.0],
    "ʊ":  [0.85, 0.90, 1.0, 0.0, 0.0, 0.0],
    "ʏ":  [0.85, 0.10, 1.0, 0.0, 0.0, 0.0],

    # --- Close ---
    "i":  [1.00, 0.00, 0.0, 0.0, 0.0, 0.0],
    "iː": [1.00, 0.00, 0.0, 1.0, 0.0, 0.0],
    "y":  [1.00, 0.00, 1.0, 0.0, 0.0, 0.0],
    "yː": [1.00, 0.00, 1.0, 1.0, 0.0, 0.0],
    "u":  [1.00, 1.00, 1.0, 0.0, 0.0, 0.0],
    "uː": [1.00, 1.00, 1.0, 1.0, 0.0, 0.0],

    # ------------------------------------------------------------------
    # DIPHTHONGS  [height, backness, roundedness, length, nasality, diphthong]
    # Average of start/end vowel features; diphthong=1.0 distinguishes them
    # from any monophthong regardless of vowel-space proximity.
    # ------------------------------------------------------------------
    "aɪ": [0.50, 0.15, 0.0, 0.0, 0.0, 1.0],  # a → ɪ
    "aʊ": [0.50, 0.65, 0.5, 0.0, 0.0, 1.0],  # a → ʊ
    "ɔʏ": [0.62, 0.55, 1.0, 0.0, 0.0, 1.0],  # ɔ → ʏ (near-close near-front rounded)
    "eɪ": [0.78, 0.05, 0.0, 0.0, 0.0, 1.0],  # e → ɪ  (avg height: (0.70+0.85)/2)
    "oʊ": [0.78, 0.95, 1.0, 0.0, 0.0, 1.0],  # o → ʊ  (avg height: (0.70+0.85)/2)
    "ɔɪ": [0.63, 0.55, 0.5, 0.0, 0.0, 1.0],  # ɔ → ɪ  (avg height: (0.40+0.85)/2)

    # ------------------------------------------------------------------
    # CONSONANTS  [place, manner, voiced, nasal, lateral, continuant]
    # ------------------------------------------------------------------

    # --- Bilabial stops ---
    "p":  [0.00, 0.00, 0.0, 0.0, 0.0, 0.0],
    "b":  [0.00, 0.00, 1.0, 0.0, 0.0, 0.0],

    # --- Alveolar stops ---
    "t":  [0.30, 0.00, 0.0, 0.0, 0.0, 0.0],
    "d":  [0.30, 0.00, 1.0, 0.0, 0.0, 0.0],

    # --- Velar stops ---
    "k":  [0.70, 0.00, 0.0, 0.0, 0.0, 0.0],
    "g":  [0.70, 0.00, 1.0, 0.0, 0.0, 0.0],

    # --- Glottal stop ---
    "ʔ":  [1.00, 0.00, 0.0, 0.0, 0.0, 0.0],

    # --- Labiodental fricatives ---
    "f":  [0.10, 0.50, 0.0, 0.0, 0.0, 1.0],
    "v":  [0.10, 0.50, 1.0, 0.0, 0.0, 1.0],

    # --- Alveolar fricatives ---
    "s":  [0.30, 0.50, 0.0, 0.0, 0.0, 1.0],
    "z":  [0.30, 0.50, 1.0, 0.0, 0.0, 1.0],

    # --- Post-alveolar fricatives ---
    "ʃ":  [0.40, 0.50, 0.0, 0.0, 0.0, 1.0],
    "ʒ":  [0.40, 0.50, 1.0, 0.0, 0.0, 1.0],

    # --- Velar/palatal fricatives ---
    "x":  [0.70, 0.50, 0.0, 0.0, 0.0, 1.0],
    "ç":  [0.50, 0.50, 0.0, 0.0, 0.0, 1.0],
    "ɣ":  [0.70, 0.50, 1.0, 0.0, 0.0, 1.0],

    # --- Glottal fricative ---
    "h":  [1.00, 0.50, 0.0, 0.0, 0.0, 1.0],

    # --- Nasals ---
    "m":  [0.00, 0.60, 1.0, 1.0, 0.0, 0.0],
    "n":  [0.30, 0.60, 1.0, 1.0, 0.0, 0.0],
    "ŋ":  [0.70, 0.60, 1.0, 1.0, 0.0, 0.0],
    "ɲ":  [0.50, 0.60, 1.0, 1.0, 0.0, 0.0],

    # --- Lateral ---
    "l":  [0.30, 0.85, 1.0, 0.0, 1.0, 1.0],

    # --- Rhotics ---
    "r":  [0.30, 0.70, 1.0, 0.0, 0.0, 1.0],   # alveolar trill
    "ʁ":  [0.85, 0.50, 1.0, 0.0, 0.0, 1.0],   # uvular fricative/trill (French/German)
    "ɾ":  [0.30, 0.75, 1.0, 0.0, 0.0, 0.5],   # alveolar tap
    "ɹ":  [0.30, 1.00, 1.0, 0.0, 0.0, 1.0],   # alveolar approximant (English)

    # --- Palatal / labiovelar approximants ---
    "j":  [0.50, 1.00, 1.0, 0.0, 0.0, 1.0],
    "w":  [0.35, 1.00, 1.0, 0.0, 0.0, 1.0],

    # --- Affricates ---
    "ts": [0.30, 0.25, 0.0, 0.0, 0.0, 0.0],
    "dz": [0.30, 0.25, 1.0, 0.0, 0.0, 0.0],
    "tʃ": [0.40, 0.25, 0.0, 0.0, 0.0, 0.0],
    "dʒ": [0.40, 0.25, 1.0, 0.0, 0.0, 0.0],
    "pf": [0.05, 0.25, 0.0, 0.0, 0.0, 0.0],
}

# Pre-compute the maximum possible Euclidean distance within each vector
# shape so we can normalise to [0, 1] without a sqrt(n_dims) magic number.
# Both vowels and consonants now use 6-dimensional feature vectors; vowels
# have a 6th 'diphthong' feature (0=monophthong, 1=diphthong) which gives
# a hard ~0.41 distance floor between any diphthong and any monophthong.
_MAX_VOWEL_DIST: float = math.sqrt(6.0)        # all features span 0–1; √6 dims
_MAX_CONSONANT_DIST: float = math.sqrt(6.0)   # √6 dims

# Explicit vowel set — used for type-checking in phoneme_distance() since
# both vowels and consonants now share a 6-dimensional feature space.
_VOWEL_PHONEMES: frozenset[str] = frozenset([
    "a", "aː", "ɑ", "ɑː", "ɒ", "æ", "ɐ",
    "ɛ", "ɛː", "œ", "ɜ", "ɜː", "ɔ", "ɔː", "ʌ",
    "e", "eː", "ø", "øː", "o", "oː", "ə",
    "ɚ", "ɝ",
    "ɪ", "ʊ", "ʏ",
    "i", "iː", "y", "yː", "u", "uː",
    "aɪ", "aʊ", "ɔʏ", "eɪ", "oʊ", "ɔɪ",
])
_CONSONANT_PHONEMES: frozenset[str] = frozenset(
    p for p in PHONEME_FEATURES if p not in _VOWEL_PHONEMES
)

# Diphthongs — a strict subset of _VOWEL_PHONEMES.  A diphthong nucleus and a
# monophthong nucleus are treated as categorically different: they never rhyme.
_DIPHTHONG_PHONEMES: frozenset[str] = frozenset([
    "aɪ", "aʊ", "ɔʏ", "eɪ", "oʊ", "ɔɪ",
])

# ---------------------------------------------------------------------------
# IPA tokeniser (shared across all similarity functions)
# ---------------------------------------------------------------------------

# All known multi-character IPA symbols, sorted longest-first for greedy match.
_MULTICHAR_TOKENS: list[str] = sorted(
    [p for p in PHONEME_FEATURES if len(p) > 1],
    key=len,
    reverse=True,
)


def _tokenise_ipa(ipa: str) -> list[str]:
    """
    Split an IPA string into a list of phoneme tokens.

    Longest-match-first greedy scan so that diphthongs (aɪ), long vowels
    (aː), and affricates (tʃ) are captured as single tokens before their
    component symbols are tried.

    Parameters
    ----------
    ipa:
        Cleaned IPA string (no delimiters, no leading/trailing spaces).

    Returns
    -------
    List of phoneme token strings.  Unrecognised characters are kept as
    single-character tokens.
    """
    tokens: list[str] = []
    i = 0
    # Strip stress / length diacritics that are not part of phoneme identity.
    clean = clean_ipa(ipa).replace("ˈ", "").replace("ˌ", "").replace("ː", "")
    # Re-add length as part of the token by working from the original.
    # Actually: work from the cleaned-of-only-stress-markers string
    # so that "ˈaʁmuːt" becomes "aʁmuːt" and "uː" is matched as one token.
    ipa_stripped = clean_ipa(ipa).replace("ˈ", "").replace("ˌ", "")
    # Strip non-syllabic diacritic ̯ (U+032F): it marks a vowel as a glide
    # within a diphthong but is redundant for phoneme identity — aɪ̯ and aɪ
    # are the same token.  Removing it here handles any legacy DB rows that
    # were stored before the normalisation fix landed in _normalize_rhyme_ipa.
    ipa_stripped = ipa_stripped.replace("\u032F", "")
    while i < len(ipa_stripped):
        matched = False
        for tok in _MULTICHAR_TOKENS:
            end = i + len(tok)
            if ipa_stripped[i:end] == tok:
                tokens.append(tok)
                i = end
                matched = True
                break
        if not matched:
            ch = ipa_stripped[i]
            # Skip pure diacritics that don't belong to any phoneme token.
            if ch not in ("ˈ", "ˌ", "."):
                tokens.append(ch)
            i += 1
    return tokens

# ---------------------------------------------------------------------------
# Phoneme distance
# ---------------------------------------------------------------------------

def phoneme_distance(p1: str, p2: str) -> float:
    """
    Compute the articulatory distance between two IPA phoneme strings.

    Returns a float in [0.0, 1.0]:
      - 0.0  identical phonemes
      - 1.0  maximally different (or one is a vowel and the other a consonant)

    Rules:
      1. Identical strings → 0.0.
      2. Either phoneme unknown → 0.5 (neutral fallback).
      3. One vowel, one consonant (different feature vector lengths) → 1.0.
      4. Both same type → Euclidean distance normalised to [0, 1].

    Parameters
    ----------
    p1, p2:
        IPA phoneme strings (single segment, e.g. 'a', 'aː', 'tʃ').

    Returns
    -------
    Distance float in [0.0, 1.0].
    """
    if p1 == p2:
        return 0.0

    v1 = PHONEME_FEATURES.get(p1)
    v2 = PHONEME_FEATURES.get(p2)

    if v1 is None or v2 is None:
        return 0.5

    v1_is_vowel = p1 in _VOWEL_PHONEMES
    v2_is_vowel = p2 in _VOWEL_PHONEMES
    if v1_is_vowel != v2_is_vowel:
        # One is a vowel and the other a consonant.
        return 1.0

    max_dist = _MAX_VOWEL_DIST if v1_is_vowel else _MAX_CONSONANT_DIST
    euclidean = math.sqrt(sum((a - b) ** 2 for a, b in zip(v1, v2)))
    return min(euclidean / max_dist, 1.0)

# ---------------------------------------------------------------------------
# Rhyme part similarity
# ---------------------------------------------------------------------------

def rhyme_part_similarity(rp1: str, rp2: str) -> float:
    """
    Compare two IPA rhyme parts and return a similarity score in [0.0, 1.0].

    Algorithm:
        1. Tokenise both rhyme parts into individual IPA segments using
           longest-match-first greedy scanning (handles diphthongs, long
           vowels, affricates).
        2. Align from the END (rhymes are end-anchored).
        3. Score each aligned pair with phoneme_distance(); similarity for
           that pair = 1.0 - distance.
        4. Weight by position from end: weight = 1 / (pos_from_end + 1).
           Position 0 is the final token (highest weight).
        5. Apply length penalty: min(len1, len2) / max(len1, len2).
        6. Return weighted_average_similarity * length_penalty.

    Parameters
    ----------
    rp1, rp2:
        IPA rhyme part strings (output of extract_rhyme_part()).

    Returns
    -------
    Similarity float in [0.0, 1.0].  Returns 0.0 if either string has no
    parseable tokens.
    """
    tokens1 = _tokenise_ipa(rp1)
    tokens2 = _tokenise_ipa(rp2)

    if not tokens1 or not tokens2:
        return 0.0

    # Nucleus diphthong guard — the rhyme nucleus is the first vowel token.
    # A diphthong nucleus and a monophthong nucleus are categorically different
    # vowel types and cannot rhyme (e.g. ɪdz / fridge vs eɪdz / age).
    def _first_vowel(toks: list[str]) -> str | None:
        for t in toks:
            if t in _VOWEL_PHONEMES:
                return t
        return None

    n1 = _first_vowel(tokens1)
    n2 = _first_vowel(tokens2)
    if n1 is not None and n2 is not None:
        if (n1 in _DIPHTHONG_PHONEMES) != (n2 in _DIPHTHONG_PHONEMES):
            return 0.0

    # Length penalty
    len1, len2 = len(tokens1), len(tokens2)
    length_penalty = min(len1, len2) / max(len1, len2)

    # Align from the end
    pairs_from_end = min(len1, len2)
    total_weight = 0.0
    weighted_sim = 0.0

    for pos in range(pairs_from_end):
        # pos 0 = last token (most important for rhyme)
        t1 = tokens1[len1 - 1 - pos]
        t2 = tokens2[len2 - 1 - pos]
        weight = 1.0 / (pos + 1)
        sim = 1.0 - phoneme_distance(t1, t2)
        weighted_sim += weight * sim
        total_weight += weight

    if total_weight == 0.0:
        return 0.0

    return (weighted_sim / total_weight) * length_penalty

# ---------------------------------------------------------------------------
# Result dataclass
# ---------------------------------------------------------------------------

@dataclass
class RhymeResult:
    """A single rhyme candidate returned by find_rhymes()."""

    word: str
    language: str
    ipa: str
    rhyme_part: str
    purity_score: float
    frequency_score: float
    combined_score: float
    syllable_count: int
    meter: str | None
    stress_pattern: str | None
    pos: str
    definitions: list[str]
    audio_url: str | None

# ---------------------------------------------------------------------------
# Score helpers
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Word-form quality helpers
# ---------------------------------------------------------------------------

# Compiled regexes for detecting non-standard word forms.
_RE_WORD_SPECIAL   = re.compile(r"[^\w'\-]", re.UNICODE)  # ♯, ♭, &, digits-as-symbols, etc.
_RE_WORD_HYPHEN    = re.compile(r"-")                       # pre-disease, co-op, etc.
_RE_WORD_INTCAPS   = re.compile(r"[a-z][A-Z]|[A-Z]{2,}")   # GoEs, iPhone, TO, DO, etc.
_RE_WORD_HAS_DIGIT = re.compile(r"\d")                      # 2, 42, 4th, etc. — filtered out entirely

# Detects ASCII umlaut substitutions in German: ue/ae/oe preceded by a consonant
# (or at word-start) signal "fuer"→"für", "haette"→"hätte", "koennen"→"können".
# Lookbehind excludes vowels and "q" so "neue" (eu+e boundary), "Aue" (au+e),
# "treue", "quer" etc. are not flagged as non-standard.
_RE_DE_UMLAUT_SUBST = re.compile(r"(?<![aeiouäöüqAEIOUÄÖÜQ])(?:ue|ae|oe)", re.UNICODE)


def _german_word_form_penalty(word: str) -> float:
    """Return a multiplier in (0, 1] penalising German ASCII umlaut substitutions."""
    w = word.lower()
    if any(c in w for c in "äöüß"):
        return 1.0  # already uses proper German characters
    if _RE_DE_UMLAUT_SUBST.search(w):
        return 0.05
    return 1.0


def _word_form_penalty(word: str) -> float:
    """
    Return a score multiplier in (0, 1] that penalises non-standard English
    word forms.  A multiplier of 1.0 means no penalty.

    Applied *only* to English candidates so other languages are unaffected.
    Checks are ordered most-severe-first; returns on the first match (no stacking).
    """
    if _RE_WORD_SPECIAL.search(word):  # e.g. D♯s
        return 0.2
    if word.startswith("'"):           # e.g. 'tis, 'twas
        return 0.3
    if _RE_WORD_HYPHEN.search(word):   # e.g. pre-disease
        return 0.006
    if _RE_WORD_INTCAPS.search(word):  # e.g. GoEs
        return 0.3
    return 1.0


def _freq_normalized(freq: float) -> float:
    """Normalise a raw frequency score to [0, 1] via log10 scale."""
    return (math.log10(freq + 1e-9) + 9) / 9


def _combined_score(purity: float, freq: float, sort_mode: str) -> float:
    """
    Compute a combined ranking score from purity and frequency.

    Parameters
    ----------
    purity:
        Rhyme purity score from rhyme_part_similarity(), in [0, 1].
    freq:
        Raw frequency_score from the DB.
    sort_mode:
        One of 'purity', 'usefulness', or 'balanced'.

    Returns
    -------
    Combined score float in approximately [0, 1].
    """
    fn = _freq_normalized(freq)
    scores = {
        "purity":     purity,
        "usefulness": fn,
        "balanced":   purity * 0.5 + fn * 0.5,
    }
    return scores.get(sort_mode, scores["balanced"])

# ---------------------------------------------------------------------------
# DB query helpers
# ---------------------------------------------------------------------------

def _minimal_suffix(rhyme_part: str) -> str:
    """
    Return the nucleus+coda of *rhyme_part* anchored at the last
    non-weak vowel.

    Weak vowels (schwa "ə", near-open central "ɐ") are unstressed and too
    permissive as a rhyme anchor — e.g. anchoring on the trailing "ə" in
    "iːɡə" (liege) would match every German word ending in schwa.  We
    therefore anchor at the last vowel that is not weak; falling back to the
    last vowel of any kind only when the rhyme part is entirely weak-vowel.

    Examples:
        'aʁmuːt' → 'uːt'   (last vowel 'uː', non-weak)
        'ɛst'    → 'ɛst'   (last vowel 'ɛ', non-weak)
        'iːɡə'   → 'iːɡə'  (last vowel 'ə' is weak → use prev 'iː')
        'ɪŋən'   → 'ɪŋən'  (last vowel 'ə' is weak → use prev 'ɪ')
    """
    _WEAK_VOWELS: frozenset[str] = frozenset({"ə", "ɐ", "ɜ"})

    last_vowel_start: int | None = None
    last_strong_vowel_start: int | None = None
    i = 0
    while i < len(rhyme_part):
        is_v, length = is_vowel_at(rhyme_part, i)
        if is_v:
            phoneme = rhyme_part[i : i + length]
            last_vowel_start = i
            if phoneme not in _WEAK_VOWELS:
                last_strong_vowel_start = i
            i += length
        else:
            i += 1
    anchor = last_strong_vowel_start if last_strong_vowel_start is not None else last_vowel_start
    if anchor is not None:
        return rhyme_part[anchor:]
    return rhyme_part  # fallback: use the whole rhyme_part


# Split into two queries so the planner can match each WHERE expression
# directly against the corresponding functional GIN index, instead of hiding
# it inside a CASE branch (which prevents index use).

_COMMON_FILTERS = """
  AND word NOT LIKE '%% %%'
  AND word NOT LIKE '%%*%%'
  AND (%(include_multiword)s OR is_multiword = FALSE)
  AND is_ghost_word = FALSE
  AND (%(meter)s IS NULL            OR meter           = %(meter)s)
  AND (%(stress_pattern)s IS NULL   OR stress_pattern  = %(stress_pattern)s)
  AND (%(syllable_count)s IS NULL   OR syllable_count  = %(syllable_count)s)
  AND frequency_score >= %(min_frequency)s
  AND LOWER(word) != LOWER(%(search_word)s)
ORDER BY frequency_score DESC
"""

# Same-language: strip ̯ (U+032F) and normalise syllabic consonants.
# Matches functional index words_rhyme_norm_{lang}_trgm.
_SAME_LANG_SQL = """
SELECT
    word, language, ipa, rhyme_part, frequency_score,
    syllable_count, meter, stress_pattern, pos,
    definitions, audio_url, is_abbreviation
FROM words
WHERE
  replace(replace(replace(replace(replace(
      translate(rhyme_part, E'\\u032F', ''),
      'n' || chr(809), chr(601) || 'n'),
      'l' || chr(809), chr(601) || 'l'),
      'm' || chr(809), chr(601) || 'm'),
      'r' || chr(809), chr(601) || 'r'),
      chr(331) || chr(809), chr(601) || chr(331))
    LIKE ANY(%(same_patterns)s)
  AND language = %(source_lang)s
""" + _COMMON_FILTERS

# Cross-language: additionally collapse ɐ→ə so DE 'aɪ̯ɐ' matches EN 'aɪə',
# ɑ→a, and every r-sound to 'r' (German is stored with 'a' and 'r').
# Matches functional index words_rhyme_cross_trgm.
_CROSS_LANG_SQL = """
SELECT
    word, language, ipa, rhyme_part, frequency_score,
    syllable_count, meter, stress_pattern, pos,
    definitions, audio_url, is_abbreviation
FROM words
WHERE
  replace(replace(replace(replace(replace(
      translate(rhyme_part, 'ɐɑɹʁɾ̯', 'əarrr'),
      'n' || chr(809), chr(601) || 'n'),
      'l' || chr(809), chr(601) || 'l'),
      'm' || chr(809), chr(601) || 'm'),
      'r' || chr(809), chr(601) || 'r'),
      chr(331) || chr(809), chr(601) || chr(331))
    LIKE ANY(%(cross_patterns)s)
  AND language = ANY(%(cross_langs)s)
""" + _COMMON_FILTERS


_CROSS_FOLD = str.maketrans("ɐɑɹʁɾ", "əarrr", "\u032F")


# Near rhymes: the whole rhyme part equals one of the variants (idx_rhyme_lang).
_NEAR_SQL = """
SELECT
    word, language, ipa, rhyme_part, frequency_score,
    syllable_count, meter, stress_pattern, pos,
    definitions, audio_url, is_abbreviation
FROM words
WHERE rhyme_part = ANY(%(parts)s)
  AND language = %(lang)s
""" + _COMMON_FILTERS

# Below this a rhyme is not pure (floating-point slack only).
PURE = 0.999
NEAR_LIMIT = 150
# Words that only share their ending with the search word rank below true near
# rhymes.
_ENDING_ONLY_MAX = 0.4


# "rechtzeitig", "mündlich": eSpeak marks a second stress that nobody speaks.
_RE_DE_LIGHT_SUFFIX = re.compile(r"(?:lich|ig|isch)$")
# "Pfirsich" doesn't end in the word "sich".
_NOT_A_HEAD = frozenset({"sich", "nich", "mich", "dich"})
# Suffixes that always carry a second stress, marked in the data or not.
_RE_DE_STRONG_SUFFIX = re.compile(r".{2}(?:heit|keit|lein|schaft|haft|tum|bar|sam)$")
# "Motor", "Kantor", "Mediator": the unstressed Latin ending, not a "Tor" (gate)
# as in "Eigentor", "Stadttor" or "Haustor".
_RE_DE_LATIN_TOR = re.compile(
    r"(?:[aeiou]|[ckp]|[^e]n|\bmen)tor$", re.IGNORECASE
)
_REAL_GATES = ("werktor", "parktor", "haustor")


def _is_latin_tor(word: str) -> bool:
    lower = word.lower()
    if lower.endswith(_REAL_GATES) or lower.endswith(("estor", "istor", "astor")):
        return lower.endswith(("transistor", "thyristor", "investor", "nestor", "pastor", "kastor", "castor"))
    return bool(_RE_DE_LATIN_TOR.search(lower))


# Other words in "-or" that are stressed further in front: "Junior", "Aggressor",
# "Sensor", "Divisor", "Tumor". Not "Tresor", "Humor", "Major", "Matador".
_RE_DE_LIGHT_OR = re.compile(r"(?:i|[nrs]s|[iu]s|tum|auth|aut|greg|turg|kond|tim|theod)or$")


def _has_light_or(word: str) -> bool:
    return _is_latin_tor(word) or bool(_RE_DE_LIGHT_OR.search(word.lower()))


# "Sonnenschein": three syllables, the last one heavy. It carries a second stress
# in verse, but Wiktionary often leaves the mark out.
_RE_HEAVY_NUCLEUS = re.compile(r"(?:aɪ|aʊ|ɔʏ|[aɛeioøuy]ː)[^aɛeioøuyɪʊʏɔœəɐ]*$")
# What can stand in front of a word without being a word (or a long enough one).
_PREFIXES: dict[str, frozenset[str]] = {
    "de": frozenset(
        "ab an auf aus be bei da dar durch ein emp ent er fort ge gegen her hin hinter in los "
        "miss mit nach neben nieder ob rum über um un unter ur ver vor weg wider wieder zer zu "
        "zurück zusammen ei öl".split()
    ),
    "en": frozenset("a be by for in mid mis non on out over re to un under up".split()),
}
# Last parts of names whose first part is often no word: "England", "Friday".
_NAME_HEADS: dict[str, frozenset[str]] = {
    "de": frozenset("land burg stadt berg dorf reich stein bach feld furt heim motor".split()),
    "en": frozenset({"day", "land", "town"}),
}
# Cases neither the dictionary nor the stress can settle. Extend as needed.
_LOOK_LIKE_COMPOUNDS = frozenset("moderat akkurat konzentrat soliton feston promotor".split())
_INTENSIFIERS = frozenset("bild blut stein tod".split())   # "bildschön", stressed on the end
# Prefixes of the last part: "Zug|un|glück", "Gewichts|ver|lust".
_INNER_PREFIXES = ("un", "ver", "be", "ge", "ent", "er")
_LINKS = ("", "s", "es", "n", "en", "er", "e", "ens")


# Rarer abbreviations are of no use in a poem: "POR" (Polizeioberrat), but not "LKW".
_MIN_ABBREVIATION_FREQUENCY = 3e-6


def _is_unusable(word: str, frequency: float, is_abbreviation: bool) -> bool:
    """Nothing to put into a poem: "vor-", "-or", "dor.", "POR"."""
    word = word.strip()
    return (
        word.startswith("-") or word.endswith(("-", "."))
        or is_abbreviation and frequency < _MIN_ABBREVIATION_FREQUENCY
    )


def _second_rhyme(
    word: str, ipa: str | None, lang: str | None, stress: str | None, pos: str | None,
) -> str:
    """
    Rhyme part from the last stress of either kind: "ɛrtsən" for "Kopfschmerzen".
    Empty if the word has no second stress to rhyme on.
    """
    if not ipa:
        return ""
    ipa = clean_ipa(ipa)
    # "Handarbeit" ends like "Arbeit", which is stressed on "Ar-", marked or not.
    if lang == "de" and (_has_light_or(word) or word.lower().endswith("arbeit")):
        return ""
    if lang == "de" and _RE_DE_STRONG_SUFFIX.search(word):
        return extract_rhyme_part(ipa.replace("\u02c8", ""), lang) or ""   # last syllable
    if ipa.rfind("\u02cc") > ipa.rfind("\u02c8"):
        if lang == "de" and pos in ("adj", "adv") and _RE_DE_LIGHT_SUFFIX.search(word):
            return ""
        return extract_rhyme_part(ipa.replace("\u02cc", "\u02c8"), lang) or ""
    if lang == "de" and (stress or "").endswith("100"):
        heavy = _RE_HEAVY_NUCLEUS.search(normalize_rhyme_ipa(ipa, lang))
        return heavy.group(0) if heavy else ""
    return ""


def _sounds(ipa: str | None, lang: str) -> str:
    """The whole word in rhyme notation, without stress marks."""
    return normalize_rhyme_ipa(re.sub("[\u02c8\u02cc ]", "", clean_ipa(ipa or "")), lang)


def _compound_head(word: str, ipa: str | None, pos: str | None, heads: dict[str, set[str]]) -> str:
    """
    The longest of *heads* that the German *word* ends in, by spelling and by
    sound: "stück" for "Frühstück". The transcriptions mark the second stress of
    a compound only now and then, so this doesn't rely on it. *heads* maps
    lower-case words to their _sounds().
    """
    lower = word.lower()
    if pos in ("adj", "adv") and _RE_DE_LIGHT_SUFFIX.search(lower):
        return ""   # "politisch" is no "Tisch"
    if _has_light_or(lower):
        return ""
    if lower.endswith("isch") and not lower.endswith(("fisch", "tisch", "gemisch")):
        return ""   # "Sumerisch"
    sounds = _sounds(ipa, "de")
    for i in range(2, len(lower) - 2):
        if not re.search("[aeiouyäöü]", lower[:i]):
            continue
        if lower[i:] not in _NOT_A_HEAD and any(s and s != sounds and sounds.endswith(s) for s in heads.get(lower[i:], ())):
            return lower[i:]
    return ""


def _search_word_tail(cur: Any, word: str, ipa: str | None, pos: str | None) -> str:
    """Rhyme part of the last word in a German compound without a second stress mark."""
    ends = [word.lower()[i:] for i in range(2, len(word) - 2)]
    if not ends or not ipa:
        return ""
    cur.execute(
        """
        SELECT word, ipa, rhyme_part FROM words
        WHERE word = ANY(%(forms)s) AND language = 'de' AND is_ghost_word = FALSE
          AND is_abbreviation = FALSE AND pos IS DISTINCT FROM 'name'
          AND ipa IS NOT NULL AND rhyme_part IS NOT NULL
        ORDER BY frequency_score DESC
        """,
        {"forms": ends + [e.capitalize() for e in ends]},
    )
    heads: dict[str, set[str]] = {}
    parts: dict[str, str] = {}
    for r in cur.fetchall():
        heads.setdefault(r["word"].lower(), set()).add(_sounds(r["ipa"], "de"))
        parts.setdefault(r["word"].lower(), normalize_rhyme_ipa(r["rhyme_part"], "de"))
    return parts.get(_compound_head(word, ipa, pos, heads), "")


_DIPHTHONGS = ("aɪ", "aʊ", "ɔʏ", "ɔɪ", "eɪ", "oʊ", "əʊ")


def _splits_diphthong(part: str, suffixes: set[str]) -> bool:
    """True if a suffix matches only the second half of a diphthong: "ʏk" in "tsɔʏk" (Zeug)."""
    hits = [x for x in suffixes if x and part.endswith(x)]
    return bool(hits) and all(
        part[:-len(x)][-1:] + x[0] in _DIPHTHONGS for x in hits
    )


def _is_known_part(part: str, lang: str, known: set[str]) -> bool:
    """Is *part* a word (with or without a linking "-s-" etc.) or made of prefixes?"""
    part = part.strip("-")
    prefixes = _PREFIXES.get(lang, frozenset())
    if part in prefixes or any(
        part.endswith(link) and part[:len(part) - len(link)] in known for link in _LINKS
    ):
        return True
    if lang == "de" and any(
        part.endswith(p) and len(part) > len(p) + 2
        and any(
            part[:-len(p)].endswith(link) and part[:len(part) - len(p) - len(link)] in known
            for link in _LINKS
        )
        for p in _INNER_PREFIXES
    ):
        return True
    return any(   # "aufzu|stehen", "un|ver|ständlich"
        part.startswith(p) and part != p and _is_known_part(part[len(p):], lang, known)
        for p in prefixes
    )


def _known_parts(cur: Any, words: list[str], base: str, lang: str) -> set[str]:
    """Which first parts of *words* (all ending in *base*) are words, in lower case."""
    stems: set[str] = set()
    for w in words:
        part = w.lower()[:-len(base)].strip("-")
        starts = [0] + [len(p) for p in _PREFIXES.get(lang, ()) if part.startswith(p)]
        ends = [len(part)] + [len(part) - len(p) for p in _INNER_PREFIXES if part.endswith(p)]
        for link in _LINKS:
            for end in ends:
                if part[:end].endswith(link):
                    stems.update(part[i:end - len(link)] for i in starts)
    stems = {s for s in stems if len(s) > 2}
    if not stems:
        return set()
    cur.execute(
        "SELECT DISTINCT LOWER(word) AS part FROM words WHERE word = ANY(%(forms)s) "
        "AND language = %(lang)s AND is_ghost_word = FALSE AND is_abbreviation = FALSE",
        {"forms": [f for s in stems for f in (s, s.capitalize())], "lang": lang},
    )
    return {r["part"] for r in cur.fetchall()}


def _is_compound_of(
    word: str, ipa: str | None, base: str, base_ipa: str | None, lang: str, known: set[str],
) -> bool:
    """
    True for "Zeitraum" and "Raum": the search word with something in front. Not
    for "Apparat" and "Rat", which only sound that way. *known* comes from
    _known_parts().
    """
    lower, base = word.lower(), base.lower()
    if (
        not ipa or not base_ipa or lower == base or not lower.endswith(base)
        or lower in _LOOK_LIKE_COMPOUNDS
    ):
        return False
    sounds, end = _sounds(ipa, lang), _sounds(base_ipa, lang)
    if not end or not sounds.endswith(end):
        return False
    rest, part = sounds[:-len(end)], lower[:-len(base)]
    if not any(is_vowel_at(rest, i)[0] for i in range(len(rest))):
        return False   # "zwar" and "war"
    if is_vowel_at(end, 0)[0] and len(part.strip("-")) < 4 and not (
        rest[-1] == "ː" or is_vowel_at(rest, len(rest) - 1)[0]
    ):
        return False   # "allein" and "ein"
    if part.endswith("-") or base in _NAME_HEADS.get(lang, ()):
        return True   # "NS-Zeit", "Wembley-Tor": the hyphen says so
    if lang == "de":
        if base == "tor" and _is_latin_tor(lower):
            return False
        if base in ("tisch", "ich") and word[0].islower():
            return False   # "dramatisch"
        before, stressed, _ = clean_ipa(ipa).rpartition("\u02c8")
        if (
            ipa.strip()[0] in "/["   # eSpeak often puts the stress of compounds wrong
            and stressed and "\u02cc" not in before and len(_sounds(before, lang)) >= len(rest)
            and part not in _PREFIXES["de"] | _INTENSIFIERS and part.strip("-") == part
            and not any(part.startswith(p) and _is_known_part(part[len(p):], lang, set())
                        for p in _PREFIXES["de"] if part != p)
        ):
            return False   # "Kanton", "moderat": stressed on the end, so no compound
    return _is_known_part(part, lang, known)


def _fetch_candidates(
    conn: psycopg2.extensions.connection,
    rhyme_part: str,
    rhyme_suffixes: set[str],
    search_word: str,
    source_lang: str,
    target_langs: list[str],
    include_multiword: bool,
    meter: str | None,
    stress_pattern: str | None,
    syllable_count: int | None,
    min_frequency: float,
) -> list[dict[str, Any]]:
    """
    Execute candidate-fetch queries and return a combined list of row dicts.

    Runs separate queries for same-language and cross-language targets so each
    uses the appropriate functional GIN index (no CASE branch hiding the
    predicate from the planner).
    """
    # Mirror the SQL translate() calls in Python to build the LIKE patterns.
    same_patterns = ["%" + x.replace("\u032F", "") for x in rhyme_suffixes]
    cross_patterns = ["%" + x.translate(_CROSS_FOLD) for x in rhyme_suffixes]

    same_langs  = [l for l in target_langs if l == source_lang]
    cross_langs = [l for l in target_langs if l != source_lang]

    common = {
        "include_multiword": include_multiword,
        "meter":            meter,
        "stress_pattern":   stress_pattern,
        "syllable_count":   syllable_count,
        "min_frequency":    min_frequency,
        "search_word":      search_word,
    }

    rows: list[dict] = []
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        if same_langs:
            cur.execute(_SAME_LANG_SQL, {
                **common,
                "same_patterns": same_patterns,
                "source_lang": source_lang,
            })
            rows.extend(dict(r) for r in cur.fetchall())

        if cross_langs:
            cur.execute(_CROSS_LANG_SQL, {
                **common,
                "cross_patterns": cross_patterns,
                "cross_langs":  cross_langs,
                "source_lang":  source_lang,  # unused in SQL but keeps params consistent
            })
            rows.extend(dict(r) for r in cur.fetchall())

    return rows

# ---------------------------------------------------------------------------
# eSpeak fallback for live words
# ---------------------------------------------------------------------------

def _espeak_rhyme_part(word: str, lang: str) -> str | None:
    """
    Call eSpeak to get IPA for *word* and extract its rhyme part.

    Parameters
    ----------
    word:
        Surface form.
    lang:
        ISO 639-1 language code.

    Returns
    -------
    Rhyme part string, or None if eSpeak is unavailable or produces no output.
    """
    ipa = call_espeak(word, lang)
    if not ipa:
        return None
    return extract_rhyme_part(ipa, lang)

# ---------------------------------------------------------------------------
# Main search function
# ---------------------------------------------------------------------------

def find_rhymes(
    word: str,
    source_lang: str,
    target_langs: list[str],
    sort_mode: str = DEFAULT_SORT_MODE,
    meter: str | None = None,
    stress_pattern: str | None = None,
    syllable_count: int | None = None,
    min_frequency: float | None = None,
    include_multiword: bool = False,
    limit: int = DEFAULT_LIMIT,
    verse: bool = False,
) -> dict[str, Any]:
    """
    Find rhymes for *word* across one or more languages.

    Parameters
    ----------
    word:
        The word to find rhymes for.
    source_lang:
        Language code of the source word (e.g. 'de', 'en').
    target_langs:
        List of language codes to search in.
    sort_mode:
        Ranking strategy — 'purity', 'usefulness', or 'balanced'.
    meter:
        Optional filter: only return words matching this meter name.
    stress_pattern:
        Optional filter: explicit stress pattern string (overrides meter
        for filtering, both can coexist).
    syllable_count:
        Optional filter: only return words with exactly this many syllables.
    min_frequency:
        If given, skip progressive threshold relaxation and use this value
        directly.  Pass 0.0 to disable the frequency floor entirely.
    include_multiword:
        Include multi-word expressions.
    limit:
        Maximum number of results to return.
    verse:
        Rhyme from the last stress of either kind, as at the end of a verse:
        "aufgegangen" rhymes on "-gangen" there, not on its main stress "auf-".

    Returns
    -------
    dict with keys:
        'query'   — { word, source_lang, rhyme_part, ipa }
        'results' — pure rhymes only, sorted by combined_score
        'compounds' — words that contain the search word ("Unglück" for "Glück")
        'near'    — near rhymes: other sounds, same stress (at most NEAR_LIMIT)
        'endings' — same last syllable, but stressed elsewhere: "Diktator" for "Tor"
                    (at most NEAR_LIMIT)
        'meta'    — { total_found, compounds_found, near_found, endings_found, threshold_used, espeak_used }
    """
    espeak_used = False

    with get_db() as conn:
        # ----------------------------------------------------------------
        # Step 1 — look up the search word in the DB
        # ----------------------------------------------------------------
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(
                """
                SELECT ipa, rhyme_part, stress_pattern, pos, is_ghost_word
                FROM words
                WHERE word = %(word)s AND language = %(lang)s
                ORDER BY is_ghost_word, frequency_score DESC
                LIMIT 1
                """,
                {"word": word, "lang": source_lang},
            )
            row = cur.fetchone()
            # Exact-case miss: try case-insensitive fallback before reaching eSpeak.
            # Handles e.g. "tenor" → "Tenor" while still letting "orange" (adjective)
            # and "Orange" (noun) resolve to their own distinct DB entries when both exist.
            if row is None:
                cur.execute(
                    """
                    SELECT ipa, rhyme_part, stress_pattern, pos, is_ghost_word
                    FROM words
                    WHERE word = ANY(%(forms)s) AND language = %(lang)s
                    ORDER BY is_ghost_word, frequency_score DESC
                    LIMIT 1
                    """,
                    # Not LOWER(word): there is no index for it, a full scan took seconds.
                    {"forms": [word.lower(), word.capitalize(), word.upper()], "lang": source_lang},
                )
                row = cur.fetchone()

        search_ipa: str | None = row["ipa"] if row else None
        search_rhyme_part: str | None = row["rhyme_part"] if row else None

        # ----------------------------------------------------------------
        # Step 2 — word not in DB: call eSpeak on the fly
        # ----------------------------------------------------------------
        if row is None:
            log.debug("'%s' not in DB; calling eSpeak.", word)
            espeak_ipa = correct_ipa(call_espeak(word, source_lang), word, source_lang)
            if espeak_ipa:
                search_ipa = espeak_ipa
                search_rhyme_part = extract_rhyme_part(espeak_ipa, source_lang)
                espeak_used = True

        # ----------------------------------------------------------------
        # Step 3 — word in DB but rhyme_part is NULL: eSpeak fallback
        # ----------------------------------------------------------------
        elif search_rhyme_part is None:
            log.debug("'%s' in DB but rhyme_part is NULL; calling eSpeak.", word)
            espeak_ipa = correct_ipa(call_espeak(word, source_lang), word, source_lang)
            if espeak_ipa:
                search_ipa = espeak_ipa
                search_rhyme_part = extract_rhyme_part(espeak_ipa, source_lang)
                espeak_used = True

        def verse_part(ipa: str | None, lang: str | None) -> str | None:
            if not verse or not ipa or "\u02cc" not in ipa:
                return None
            return extract_rhyme_part(ipa.replace("\u02cc", "\u02c8"), lang)

        # Also match the notation stored in the DB, so that searches keep working
        # while rows have not been migrated to the current normalisation yet.
        stored_part = row["rhyme_part"] if row and not verse else None

        search_rhyme_part = verse_part(search_ipa, source_lang) or search_rhyme_part

        if not search_rhyme_part:
            return {
                "query": {
                    "word": word,
                    "source_lang": source_lang,
                    "rhyme_part": None,
                    "ipa": search_ipa,
                },
                "results": [],
                "compounds": [],
                "near": [],
                "endings": [],
                "meta": {
                    "total_found": 0,
                    "compounds_found": 0,
                    "near_found": 0,
                    "endings_found": 0,
                    "threshold_used": None,
                    "espeak_used": espeak_used,
                },
            }

        # Normalise the search rhyme-part so that allophonic variants stored
        # inconsistently in the Kaikki source (e.g. 'ər' vs 'ɐ') don't
        # prevent candidates from being found.
        search_rhyme_part = normalize_rhyme_ipa(search_rhyme_part, source_lang)

        # ----------------------------------------------------------------
        # Step 4 — fetch candidates
        # ----------------------------------------------------------------
        search_rhyme_suffixes = {
            _minimal_suffix(part) for part in (search_rhyme_part, stored_part) if part
        }

        # Use the caller-supplied frequency floor, or fetch everything and
        # rely on combined_score for ranking.
        effective_threshold: float = min_frequency if min_frequency is not None else 0.0
        candidates = _fetch_candidates(
            conn, search_rhyme_part, search_rhyme_suffixes, word, source_lang, target_langs,
            include_multiword,
            meter, stress_pattern, syllable_count,
            effective_threshold,
        )
        threshold_used = effective_threshold

        # Near rhymes that the suffix search above can't see: other sounds.
        near_similarity: dict[tuple[str, str], float] = {}
        near_rows: list[dict[str, Any]] = []
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            for lang in target_langs:
                variants = near_variants(search_rhyme_part, source_lang, lang)
                near_similarity.update({(lang, p): v for p, v in variants.items()})
                cur.execute(_NEAR_SQL, {
                    "parts": list(variants),
                    "lang": lang,
                    "include_multiword": include_multiword,
                    "meter": meter,
                    "stress_pattern": stress_pattern,
                    "syllable_count": syllable_count,
                    "min_frequency": effective_threshold,
                    "search_word": word,
                })
                near_rows.extend(dict(r) for r in cur.fetchall())

        # ----------------------------------------------------------------
        # Step 5 & 6 — purity scoring and combined score
        # ----------------------------------------------------------------
        results: list[RhymeResult] = []
        compounds: list[RhymeResult] = []
        near: list[RhymeResult] = []
        endings: list[RhymeResult] = []
        search_tail = _second_rhyme(
            word, search_ipa, source_lang, row["stress_pattern"] if row else None,
            row["pos"] if row else None,
        )
        if not search_tail and source_lang == "de":
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                search_tail = _search_word_tail(cur, word, search_ipa, row["pos"] if row else None)
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            known = _known_parts(cur, [
                c["word"] for c in candidates
                if c["language"] == source_lang and c["word"].lower().endswith(word.lower())
            ], word, source_lang)
        # Same ending but no pure rhyme so far; decided once all pure rhymes are known.
        undecided: list[tuple[RhymeResult, float]] = []
        heads: dict[str, set[str]] = {}
        other_spelling = (
            fold(word).lower() if row and row["is_ghost_word"] and source_lang == "de" else None
        )

        def comparable(part: str, lang: str | None) -> str:
            return part if lang == source_lang else part.translate(_CROSS_FOLD)

        for c, from_variants in [(c, False) for c in candidates] + [(c, True) for c in near_rows]:
            if _RE_WORD_HAS_DIGIT.search(c["word"]) or _is_unusable(
                c["word"], c["frequency_score"] or 0.0, bool(c.get("is_abbreviation"))
            ):
                continue
            # "groß" is not a rhyme on its Swiss spelling "gross"
            if other_spelling and c["language"] == "de" and fold(c["word"]).lower() == other_spelling:
                continue
            cand_part = verse_part(c["ipa"], c.get("language")) or c["rhyme_part"] or ""
            cand_rhyme = normalize_rhyme_ipa(cand_part, c.get("language"))
            if not from_variants and _splits_diphthong(cand_rhyme, search_rhyme_suffixes):
                continue
            if c.get("language") == source_lang:
                purity = rhyme_part_similarity(search_rhyme_part, cand_rhyme)
            else:
                # e.g. German aː and English ɑː are the same vowel in two traditions
                purity = rhyme_part_similarity(
                    search_rhyme_part.translate(_CROSS_FOLD), cand_rhyme.translate(_CROSS_FOLD)
                )
            ending_only = False
            is_pure = purity >= PURE
            is_compound = c["language"] == source_lang and _is_compound_of(
                c["word"], c["ipa"], word, search_ipa, source_lang, known
            )
            if is_compound:
                is_pure, purity = False, max(purity, 0.9)
            elif from_variants and not is_pure:
                purity = near_similarity.get((c["language"], c["rhyme_part"]), 0.0)
            elif not is_pure:
                # "Kopfschmerzen" rhymes purely with "Herzen" on its second stress.
                lang = c.get("language")
                tail = _second_rhyme(c["word"], c["ipa"], lang, c["stress_pattern"], c["pos"])
                same_tail = bool({comparable(tail, lang), comparable(cand_rhyme, lang)} & {
                    comparable(search_rhyme_part, lang), comparable(search_tail, lang),
                } - {""})
                if same_tail:
                    is_pure, purity = True, max(purity, 0.9)
                else:
                    ending_only = True
                    # 0 means another first vowel ("Arbeit" and "Zeit"): still the same ending
                    purity = max(0.1, min(purity, _ENDING_ONLY_MAX))
            freq = c["frequency_score"] or 0.0
            penalty = 1.0
            if c.get("language") == "en":
                penalty *= _word_form_penalty(c["word"])
            if c.get("language") == "de":
                penalty *= _german_word_form_penalty(c["word"])
            if c.get("is_abbreviation") or c["word"].strip().endswith("."):
                penalty *= 0.01
            combined = _combined_score(purity, freq, sort_mode) * penalty
            if (
                is_pure and c["language"] == "de" and "-" not in c["word"] and len(c["word"]) > 2
                and c["pos"] != "name" and not c.get("is_abbreviation")
            ):
                heads.setdefault(c["word"].lower(), set()).add(_sounds(c["ipa"], "de"))

            raw_defs = c["definitions"]
            if isinstance(raw_defs, str):
                try:
                    defs = json.loads(raw_defs)
                except (json.JSONDecodeError, TypeError):
                    defs = [raw_defs]
            elif isinstance(raw_defs, list):
                defs = raw_defs
            else:
                defs = []

            result = (
                RhymeResult(
                    word=c["word"],
                    language=c["language"],
                    ipa=c["ipa"] or "",
                    rhyme_part=cand_rhyme,
                    purity_score=purity,
                    frequency_score=freq,
                    combined_score=combined,
                    syllable_count=c["syllable_count"] or 0,
                    meter=c["meter"],
                    stress_pattern=c["stress_pattern"],
                    pos=c["pos"] or "",
                    definitions=defs,
                    audio_url=c["audio_url"],
                )
            )
            if ending_only and c["language"] == "de":
                undecided.append((result, penalty))
            else:
                (
                    compounds if is_compound else results if is_pure
                    else endings if ending_only else near
                ).append(result)

        # "Kroatisch" is the adjective "kroatisch" as a noun, not a kind of "Tisch".
        adjectives = {
            r.word.lower() for r, _ in undecided
            if r.pos in ("adj", "adv") and _RE_DE_LIGHT_SUFFIX.search(r.word)
        }
        for result, penalty in undecided:
            if result.word.lower() not in adjectives and _compound_head(result.word, result.ipa, result.pos, heads):
                result.purity_score = 0.9
                result.combined_score = penalty * _combined_score(
                    0.9, result.frequency_score, sort_mode
                )
                results.append(result)
            else:
                endings.append(result)

        # ----------------------------------------------------------------
        # Step 7 — sort and trim
        # ----------------------------------------------------------------
        results.sort(key=lambda r: r.combined_score, reverse=True)
        total_found = len(results)
        # A word that rhymes purely in one reading is not a near rhyme as well.
        pure_words = {(r.word.lower(), r.language) for r in results}
        results = results[:limit]
        compounds = [r for r in compounds if (r.word.lower(), r.language) not in pure_words]
        compounds.sort(key=lambda r: r.combined_score, reverse=True)
        pure_words |= {(r.word.lower(), r.language) for r in compounds}

        def ranked(group: list[RhymeResult]) -> list[RhymeResult]:
            best: dict[tuple[str, str, str], RhymeResult] = {}
            for r in sorted(group, key=lambda r: r.combined_score, reverse=True):
                if (r.word.lower(), r.language) not in pure_words:
                    best.setdefault((r.word, r.language, r.pos), r)
            pure_words.update((r.word.lower(), r.language) for r in best.values())
            return list(best.values())

        near = ranked(near)
        endings = ranked(endings)

        return {
            "query": {
                "word": word,
                "source_lang": source_lang,
                "rhyme_part": search_rhyme_part,
                "ipa": search_ipa,
            },
            "results": results,
            "compounds": compounds[:limit],
            "near": near[:min(limit, NEAR_LIMIT)],
            "endings": endings[:min(limit, NEAR_LIMIT)],
            "meta": {
                "total_found": total_found,
                "compounds_found": len(compounds),
                "near_found": len(near),
                "endings_found": len(endings),
                "threshold_used": threshold_used,
                "espeak_used": espeak_used,
            },
        }

# ---------------------------------------------------------------------------
# Word inspection
# ---------------------------------------------------------------------------

def get_word_data(word: str, lang: str) -> list[dict[str, Any]]:
    """
    Return all database entries for a given (word, language) pair, one dict
    per POS entry.  All columns including raw_kaikki are included.

    Intended for interactive debugging and data-quality inspection via the CLI.

    Parameters
    ----------
    word:
        Surface form to look up.
    lang:
        ISO 639-1/3 language code.

    Returns
    -------
    List of row dicts.  Empty list if the word is not in the DB.
    """
    with get_db() as conn:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(
                """
                SELECT
                    id, word, language, ipa_raw, ipa, ipa_source,
                    rhyme_part, stress_pattern, meter, syllable_count,
                    pos, gender, definitions, etymology,
                    synonyms, antonyms, inflections, hyphenation, audio_url,
                    frequency_score, is_inflected_form, is_multiword,
                    is_abbreviation, is_ghost_word, raw_kaikki
                FROM words
                WHERE word = %(word)s AND language = %(lang)s
                ORDER BY frequency_score DESC, pos
                """,
                {"word": word, "lang": lang},
            )
            return [dict(row) for row in cur.fetchall()]

# ---------------------------------------------------------------------------
# Single-field update
# ---------------------------------------------------------------------------

# Whitelist of fields that may be updated via update_word_field().
# raw_kaikki, id, word, language, pos are intentionally excluded.
_ALLOWED_UPDATE_FIELDS: frozenset[str] = frozenset({
    "ipa", "ipa_raw", "rhyme_part", "stress_pattern", "meter",
    "syllable_count", "definitions", "etymology", "synonyms", "antonyms",
    "gender", "hyphenation", "audio_url",
})


def update_word_field(
    word: str,
    lang: str,
    pos: str,
    field: str,
    value: Any,
) -> bool:
    """
    Update a single field for the (word, language, pos) entry in the DB.

    Only fields in the explicit whitelist may be changed; attempts to update
    raw_kaikki, id, or key columns raise ValueError immediately.

    Special behaviour when field == 'ipa':
        After updating the IPA, the pipeline (extract_rhyme_part,
        extract_stress_pattern, classify_meter) is re-run automatically and
        rhyme_part, stress_pattern, meter, and syllable_count are updated in
        the same transaction.

    Parameters
    ----------
    word, lang, pos:
        Composite key identifying the target row.
    field:
        Column name to update (must be in _ALLOWED_UPDATE_FIELDS).
    value:
        New value.  JSONB fields (definitions, synonyms, antonyms, inflections)
        are accepted as Python lists/dicts and serialised automatically.

    Returns
    -------
    True if a row was updated, False if no matching row was found.

    Raises
    ------
    ValueError
        If *field* is not in the whitelist.
    """
    if field not in _ALLOWED_UPDATE_FIELDS:
        raise ValueError(
            f"Field '{field}' is not allowed.  "
            f"Allowed fields: {sorted(_ALLOWED_UPDATE_FIELDS)}"
        )

    # Serialise JSONB fields.
    if field in ("definitions", "synonyms", "antonyms", "inflections"):
        if not isinstance(value, str):
            value = json.dumps(value, ensure_ascii=False)

    with get_db() as conn:
        # Use a format-safe identifier via psycopg2.extensions.AsIs is risky;
        # instead we validate field against the whitelist above and use a
        # small dispatch dict to build safe queries without f-strings into SQL.
        sql = (
            f"UPDATE words SET {field} = %(value)s "  # noqa: S608 — field is whitelisted
            "WHERE word = %(word)s AND language = %(lang)s AND pos = %(pos)s"
        )
        params: dict[str, Any] = {
            "value": value, "word": word, "lang": lang, "pos": pos,
        }

        with conn.cursor() as cur:
            cur.execute(sql, params)
            updated = cur.rowcount > 0

            # If IPA changed, recompute derived phonetic fields in the same txn.
            if updated and field == "ipa":
                _recompute_phonetics_in_txn(cur, word, lang, pos, str(value))

        conn.commit()
    return updated


def _recompute_phonetics_in_txn(
    cur: psycopg2.extensions.cursor,
    word: str,
    lang: str,
    pos: str,
    ipa: str,
) -> None:
    """
    Recompute and persist rhyme_part, stress_pattern, meter, syllable_count
    for a row inside an already-open transaction.

    Parameters
    ----------
    cur:
        An open psycopg2 cursor (within a transaction).
    word, lang, pos:
        Composite row key.
    ipa:
        New IPA value whose derivatives should be recomputed.
    """
    rhyme_part = extract_rhyme_part(ipa, lang)
    raw_pattern, syl_count = extract_stress_pattern(ipa, word, lang)
    meter = classify_meter(raw_pattern)

    cur.execute(
        """
        UPDATE words
        SET rhyme_part    = %(rhyme_part)s,
            stress_pattern = %(stress_pattern)s,
            meter          = %(meter)s,
            syllable_count = %(syllable_count)s
        WHERE word = %(word)s AND language = %(lang)s AND pos = %(pos)s
        """,
        {
            "rhyme_part":    rhyme_part,
            "stress_pattern": raw_pattern,
            "meter":         meter,
            "syllable_count": syl_count if syl_count > 0 else None,
            "word": word, "lang": lang, "pos": pos,
        },
    )

# ---------------------------------------------------------------------------
# IPA reprocessing
# ---------------------------------------------------------------------------

def reprocess_ipa(
    word: str,
    lang: str,
    pos: str | None = None,
) -> dict[str, Any]:
    """
    Re-run the full IPA pipeline for a word (bypassing the lru_cache).

    Steps:
        1. Call eSpeak fresh (cache-bypassed via a direct subprocess call).
        2. Run get_authoritative_ipa() with the fresh eSpeak result.
        3. Recompute rhyme_part, stress_pattern, meter, syllable_count.
        4. Persist all derived fields to the DB.
        5. Return a before/after comparison dict.

    Parameters
    ----------
    word:
        Surface form.
    lang:
        ISO 639-1/3 language code.
    pos:
        If given, reprocess only this POS entry; otherwise reprocess all.

    Returns
    -------
    dict with keys:
        'word', 'lang', 'rows_updated', 'details' (list of per-POS before/after)
    """
    import subprocess as _sp  # local import to shadow the module-level reference

    def _fresh_espeak(w: str, l: str) -> str | None:
        """Direct eSpeak call that skips the lru_cache."""
        from phonetics import ESPEAK_AVAILABLE, ESPEAK_LANG_MAP, ESPEAK_TIMEOUT
        if not ESPEAK_AVAILABLE:
            return None
        espeak_lang = ESPEAK_LANG_MAP.get(l, l)
        try:
            result = _sp.run(
                ["espeak-ng", "-v", espeak_lang, "--ipa", "-q", w],
                capture_output=True, text=True,
                encoding="utf-8", errors="replace",
                timeout=ESPEAK_TIMEOUT,
            )
            ipa = result.stdout.strip() if result.stdout else None
            return ipa if ipa else None
        except (FileNotFoundError, _sp.TimeoutExpired):
            return None

    with get_db() as conn:
        # Fetch current rows
        where_pos = "AND pos = %(pos)s" if pos else ""
        sql = f"""
            SELECT id, pos, ipa, ipa_raw, rhyme_part, stress_pattern,
                   meter, syllable_count
            FROM words
            WHERE word = %(word)s AND language = %(lang)s {where_pos}
            ORDER BY frequency_score DESC
        """
        params: dict[str, Any] = {"word": word, "lang": lang}
        if pos:
            params["pos"] = pos

        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(sql, params)
            rows = [dict(r) for r in cur.fetchall()]

        details: list[dict[str, Any]] = []
        rows_updated = 0

        fresh_espeak_ipa = _fresh_espeak(word, lang)

        for row in rows:
            before = {k: row[k] for k in
                      ("ipa", "rhyme_part", "stress_pattern", "meter", "syllable_count")}

            new_ipa, new_source = get_authoritative_ipa(row["ipa_raw"], word, lang)
            # Override with fresh eSpeak result if available.
            if fresh_espeak_ipa:
                new_ipa = fresh_espeak_ipa
                new_source = "espeak"

            new_rhyme = extract_rhyme_part(new_ipa, lang) if new_ipa else None
            new_pattern, new_syl = extract_stress_pattern(new_ipa, word, lang) if new_ipa else (None, 0)
            new_meter = classify_meter(new_pattern)

            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE words
                    SET ipa            = %(ipa)s,
                        ipa_source     = %(ipa_source)s,
                        rhyme_part     = %(rhyme_part)s,
                        stress_pattern = %(stress_pattern)s,
                        meter          = %(meter)s,
                        syllable_count = %(syllable_count)s
                    WHERE id = %(id)s
                    """,
                    {
                        "ipa":           new_ipa,
                        "ipa_source":    new_source,
                        "rhyme_part":    new_rhyme,
                        "stress_pattern": new_pattern,
                        "meter":         new_meter,
                        "syllable_count": new_syl if new_syl > 0 else None,
                        "id":            row["id"],
                    },
                )
                rows_updated += cur.rowcount

            after = {
                "ipa": new_ipa,
                "rhyme_part": new_rhyme,
                "stress_pattern": new_pattern,
                "meter": new_meter,
                "syllable_count": new_syl if new_syl > 0 else None,
            }
            details.append({
                "pos": row["pos"],
                "before": before,
                "after": after,
                "changed": before != after,
            })

        conn.commit()

    return {
        "word": word,
        "lang": lang,
        "rows_updated": rows_updated,
        "details": details,
    }

# ---------------------------------------------------------------------------
# Data quality audit
# ---------------------------------------------------------------------------

def find_data_issues(lang_filter: str | None = None) -> dict[str, Any]:
    """
    Run a set of data-quality queries and return a structured report.

    Checks performed:
        - Words with rhyme_part = NULL, grouped by language
        - Words with ipa_source = 'none', grouped by language
        - Words where syllable_count = 1 but stress_pattern != '1'
        - Words where meter IS NOT NULL but syllable_count = 1
        - Total words per language
        - IPA coverage percentage per language

    Parameters
    ----------
    lang_filter:
        If given, restrict all counts to this language code.

    Returns
    -------
    dict with keys:
        'null_rhyme_part'      — list of {language, count}
        'no_ipa_source'        — list of {language, count}
        'inconsistent_stress'  — list of {language, count}
        'impossible_meter'     — list of {language, count}
        'totals'               — list of {language, total, with_ipa, coverage_pct}
    """
    lang_clause = "AND language = %(lang)s" if lang_filter else ""
    params: dict[str, Any] = {"lang": lang_filter} if lang_filter else {}

    def _run(conn: psycopg2.extensions.connection, sql: str) -> list[dict]:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(sql, params)
            return [dict(r) for r in cur.fetchall()]

    with get_db() as conn:
        null_rhyme = _run(conn, f"""
            SELECT language, COUNT(*) AS count
            FROM words
            WHERE rhyme_part IS NULL {lang_clause}
            GROUP BY language ORDER BY count DESC
        """)

        no_ipa = _run(conn, f"""
            SELECT language, COUNT(*) AS count
            FROM words
            WHERE ipa_source = 'none' {lang_clause}
            GROUP BY language ORDER BY count DESC
        """)

        inconsistent_stress = _run(conn, f"""
            SELECT language, COUNT(*) AS count
            FROM words
            WHERE syllable_count = 1
              AND stress_pattern IS NOT NULL
              AND stress_pattern != '1' {lang_clause}
            GROUP BY language ORDER BY count DESC
        """)

        impossible_meter = _run(conn, f"""
            SELECT language, COUNT(*) AS count
            FROM words
            WHERE meter IS NOT NULL
              AND syllable_count = 1 {lang_clause}
            GROUP BY language ORDER BY count DESC
        """)

        totals = _run(conn, f"""
            SELECT
                language,
                COUNT(*) AS total,
                COUNT(*) FILTER (WHERE ipa IS NOT NULL) AS with_ipa,
                ROUND(
                    100.0 * COUNT(*) FILTER (WHERE ipa IS NOT NULL) / NULLIF(COUNT(*), 0),
                    1
                ) AS coverage_pct
            FROM words
            WHERE TRUE {lang_clause}
            GROUP BY language ORDER BY total DESC
        """)

    return {
        "null_rhyme_part":     null_rhyme,
        "no_ipa_source":       no_ipa,
        "inconsistent_stress": inconsistent_stress,
        "impossible_meter":    impossible_meter,
        "totals":              totals,
    }


def find_issues_list(
    lang: str | None = None,
    issue_filter: str | None = None,
    limit: int = 50,
) -> list[dict[str, Any]]:
    """
    Return a list of individual problematic word entries for manual fixing.

    Parameters
    ----------
    lang:
        If given, restrict to this language.
    issue_filter:
        One of: 'no_rhyme_part', 'no_ipa', 'inconsistent_stress',
        'impossible_meter'.  If None, all issues are returned.
    limit:
        Maximum rows to return.

    Returns
    -------
    List of row dicts with columns: word, language, pos, ipa, rhyme_part,
    stress_pattern, meter, syllable_count, frequency_score.
    """
    conditions: list[str] = ["TRUE"]
    if lang:
        conditions.append("language = %(lang)s")
    if issue_filter == "no_rhyme_part":
        conditions.append("rhyme_part IS NULL")
    elif issue_filter == "no_ipa":
        conditions.append("ipa IS NULL")
    elif issue_filter == "inconsistent_stress":
        conditions.append("syllable_count = 1 AND stress_pattern IS NOT NULL AND stress_pattern != '1'")
    elif issue_filter == "impossible_meter":
        conditions.append("meter IS NOT NULL AND syllable_count = 1")

    where = " AND ".join(conditions)
    sql = f"""
        SELECT word, language, pos, ipa, rhyme_part, stress_pattern,
               meter, syllable_count, frequency_score
        FROM words
        WHERE {where}
        ORDER BY language, frequency_score DESC
        LIMIT %(limit)s
    """
    params: dict[str, Any] = {"limit": limit}
    if lang:
        params["lang"] = lang

    with get_db() as conn:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(sql, params)
            return [dict(r) for r in cur.fetchall()]
