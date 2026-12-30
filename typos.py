"""
typos.py — "Did you mean …?" for words the lexicon doesn't know.

A wrong hint is worse than none, above all in poems, which are full of rare
compounds and clipped forms ("Mondenschein", "ohn", "ew'ge"). So a word only gets
one if it is unknown and a clearly more common word is one slip away: a letter
too many, missing, wrong or swapped, or a typical spelling mistake ("Rytmus").
"""
from __future__ import annotations

import functools
import re
from typing import Any, Iterable

import psycopg2.extensions
from wordfreq import word_frequency

LANGS = ("de", "en")
MIN_LENGTH = 4
MAX_LENGTH = 30
MAX_SUGGESTIONS = 3

_LETTERS = {"de": "abcdefghijklmnopqrstuvwxyzäöüß", "en": "abcdefghijklmnopqrstuvwxyz"}
_WORD = re.compile(r"[^\W\d_]+")
_MISSPELLING = re.compile(
    r"(?:misspelling|(?:obsolete|nonstandard) (?:spelling|form)) of ([^\W\d_]+)", re.IGNORECASE
)

# Rarer words are no help as a suggestion.
_MIN_FREQUENCY = 2e-7
# How much more common the suggestion must be than what was typed. Common
# mistakes occur in the frequency data themselves ("vieleicht").
_MIN_RATIO = 8
# A suggestion this much weaker than the best one is left out.
_MIN_SHARE = 0.02

# Sounds that get mixed up in writing, each way.
_CONFUSED = {
    "de": (
        ("ä", "e"), ("äu", "eu"), ("ai", "ei"), ("f", "v"), ("f", "ph"), ("t", "th"), ("r", "rh"),
        ("i", "ie"), ("ie", "ieh"), ("i", "ih"), ("ss", "ß"), ("s", "ß"), ("k", "ck"), ("z", "tz"),
        ("y", "ü"), ("y", "i"), ("d", "t"), ("dt", "t"), ("d", "dt"), ("g", "k"), ("g", "ch"),
        ("b", "p"), ("ks", "x"), ("chs", "x"), ("chs", "ks"), ("c", "k"), ("w", "v"),
        ("ae", "ä"), ("oe", "ö"), ("ue", "ü"), ("a", "ä"), ("o", "ö"), ("u", "ü"),
        ("a", "ah"), ("e", "eh"), ("o", "oh"), ("u", "uh"), ("ä", "äh"), ("ö", "öh"), ("ü", "üh"),
        ("e", "ee"), ("a", "aa"), ("o", "oo"),
    ),
    "en": (
        ("ie", "ei"), ("f", "ph"), ("c", "k"), ("k", "ck"), ("c", "s"), ("c", "sc"), ("s", "z"),
        ("er", "or"), ("er", "ar"), ("a", "e"), ("e", "i"), ("ea", "ee"), ("ou", "u"), ("r", "rh"),
        ("n", "kn"), ("r", "wr"), ("y", "i"), ("able", "ible"), ("ance", "ence"), ("ant", "ent"),
        ("w", "wh"), ("o", "ou"), ("t", "th"), ("g", "gh"),
    ),
}
_LINKING = ("", "s", "es", "n", "en", "er", "e", "ens")
_INFLECTION = re.compile(r"(?:e|en|er|es|em|(?<=[erl])n|s|ern|end|ende|enden|ender|endes|chen|lein)$")


def _edits(word: str, lang: str) -> dict[str, float]:
    """Every string one slip away from *word*, with how likely that slip is."""
    out: dict[str, float] = {}

    def add(candidate: str, weight: float) -> None:
        if candidate != word and weight > out.get(candidate, 0):
            out[candidate] = weight

    letters = _LETTERS[lang]
    for i in range(len(word) + 1):
        head, tail = word[:i], word[i:]
        first = 0.1 if i == 0 else 1.0  # people get the first letter right
        for c in letters:
            doubled = c in (head[-1:], tail[:1])
            add(head + c + tail, 5.0 if doubled else first)
            if tail:
                add(head + c + tail[1:], 0.5 * first)
        if tail:
            add(head + tail[1:], 5.0 if tail[0] in (head[-1:], tail[1:2]) else 0.7 * first)
        if len(tail) > 1:
            add(head + tail[1] + tail[0] + tail[2:], 3.0 * first)
    for candidate in _misheard(word, lang):
        add(candidate, 5.0)
    return out


def _misheard(word: str, lang: str) -> set[str]:
    """*word* with one typical spelling mistake undone."""
    out: set[str] = set()
    for pair in _CONFUSED[lang]:
        for old, new in (pair, pair[::-1]):
            at = word.find(old)
            while at >= 0:
                out.add(word[:at] + new + word[at + len(old):])
                at = word.find(old, at + 1)
    for i, c in enumerate(word):  # "komen", "Himmmel"
        if c.isalpha() and c not in "aeiouäöü":
            out.add(word[:i] + c + word[i:])
    out.discard(word)
    return out


def _forms(words: Iterable[str]) -> list[str]:
    return list({f for w in words for f in (w, w[:1].upper() + w[1:])})


def _lookup(cur: Any, words: Iterable[str], lang: str) -> dict[str, float]:
    """The standard words among *words*, in their own spelling, with frequency."""
    cur.execute(
        "SELECT word, max(frequency_score) FROM words "
        "WHERE word = ANY(%s) AND language = %s AND NOT is_ghost_word AND NOT is_abbreviation "
        "AND NOT coalesce(definitions->>0, '') ~* 'misspelling of ' GROUP BY word",
        (_forms(words), lang),
    )
    return {word: freq or 0.0 for word, freq in cur.fetchall()}


def _is_word(cur: Any, word: str, lang: str) -> bool | str:
    """
    True if it is in the lexicon (rare and inflected forms too). If it is there only
    as a misspelling, the word it stands for.
    """
    cur.execute(
        "SELECT language, definitions, frequency_score, word FROM words "
        "WHERE word = ANY(%s) AND language = ANY(%s)",
        (list({word, word.lower(), word.capitalize(), word.upper()}), list(LANGS)),
    )
    rows = cur.fetchall()
    own = [row for row in rows if row[0] == lang]
    own = [row for row in own if row[3] == word] or own  # "bischen", not the surname "Bischen"
    if own:
        senses = [sense for row in own for sense in row[1] or [""]]
        meant = [m for m in (_MISSPELLING.search(str(sense)) for sense in senses) if m]
        if not meant:
            return True
        target = meant[0][1]
        # "bischen" is a verb too, but almost always meant as "bisschen"
        mostly = _own_frequency(target.lower(), lang) >= _own_frequency(word.lower(), lang) * 20
        mostly = mostly and "misspelling" in meant[0][0].lower()  # not "Hertz", once "Herz"
        return target if len(meant) == len(senses) or mostly else True
    # "Smartphone" in a German poem
    if any(language != lang and (freq or 0) >= 1e-6 for language, _, freq, _ in rows):
        return True
    return lang == "de" and _is_in_german_lists(cur, word)


def _is_in_german_lists(cur: Any, word: str) -> bool:
    """Rare words only OpenThesaurus or the German Wiktionary has ("apolitisch")."""
    for table, column in (("thesaurus", "term"), ("meanings_de", "word")):
        cur.execute("SELECT to_regclass(%s)", (table,))  # both tables are optional
        if cur.fetchone()[0] is None:
            continue
        cur.execute(f"SELECT 1 FROM {table} WHERE {column} = ANY(%s) LIMIT 1", (_forms([word]),))
        if cur.fetchone():
            return True
    return False


def _is_clipped(cur: Any, word: str, suggestion: str) -> bool:
    """
    A dropped e, common in verse: "ohn", "Freud", "ziehn". Not for a noun far rarer
    than the suggestion: "Standart" is "Standard", not "Standarte".
    """
    lower = word.lower()
    full = {lower + "e"}
    if re.search(r"[hrl]n$", word):
        full.add(lower[:-1] + "en")
    known = _lookup(cur, full, "de")
    if not known or word[0].islower():
        return bool(known)
    return max(known.values()) * 50 >= _own_frequency(suggestion.lower(), "de")


def _is_built_from_words(cur: Any, word: str, is_noun: bool) -> bool:
    """German puts words together freely: "Nebelmeer", "sternenklar", "schwebend"."""
    stems = set()
    ending = _INFLECTION.search(word)
    while ending and len(word) - len(ending[0]) >= 4:
        stem = word[: ending.start()]
        stems |= {stem, stem + "e", stem + "en"}
        ending = _INFLECTION.search(stem) if len(stem) > 6 else None
    splits = []
    for i in range(3, len(word) - 2):
        head, tail = word[:i], word[i:]
        heads = {head[: len(head) - len(link)] for link in _LINKING if head.endswith(link)}
        heads |= {head + "e", head + "en"}  # "Sprachgefühl", "Schreibtisch"
        tails = {tail}
        end = _INFLECTION.search(tail)
        if end and end.start() >= 3:
            tails.add(tail[: end.start()])
        splits.append(({h for h in heads if len(h) >= 3}, tails))
    found = _lookup(cur, stems.union(*(h | t for h, t in splits)), "de")
    # Three-letter strings are mostly abbreviations and names, so only common ones.
    known = {w.lower() for w, freq in found.items() if freq >= (1e-5 if len(w) <= 3 else 1e-7)}
    # A noun ends in a noun: "Sehnsuch" isn't "sehn" + "such".
    ends = {w.lower() for w in found if w[0].isupper() or len(w) >= 5} if is_noun else known
    return bool(stems & known) or any(h & known and t & known & ends for h, t in splits)


@functools.lru_cache(maxsize=20_000)
def _own_frequency(word: str, lang: str) -> float:
    return word_frequency(word, lang)


def suggest(conn: psycopg2.extensions.connection, word: str, lang: str) -> list[str]:
    """Words *word* was probably meant to be, best first. Empty if it looks fine."""
    if lang not in LANGS or not MIN_LENGTH <= len(word) <= MAX_LENGTH or not _WORD.fullmatch(word):
        return []
    with conn.cursor() as cur:
        known = _is_word(cur, word, lang)
        if known:
            return [known] if isinstance(known, str) and known.lower() != word.lower() else []
        lower = word.lower()
        weights = _edits(lower, lang)
        scored = _score(_lookup(cur, weights, lang), weights, word, lang)
        if not scored:
            # Two spelling mistakes in one word: "Rytmus", "Filosofie"
            weights = {
                second: 1.0
                for first in _misheard(lower, lang) for second in _misheard(first, lang)
                if second != lower
            }
            scored = _score(_lookup(cur, weights, lang), weights, word, lang)
        if scored and lang == "de":
            if _is_clipped(cur, word, scored[0][1]):
                return []
            # A compound, unless it is a known mistake: "Weinachten" isn't "Wein" + "achten".
            own = _own_frequency(lower, lang)
            mistake = own >= 5e-8 and _own_frequency(scored[0][1].lower(), lang) >= own * 40
            if not mistake and _is_built_from_words(cur, lower, word[0].isupper()):
                return []
    if not scored:
        return []
    best = scored[0][0]
    return [w for score, w in scored if score >= best * _MIN_SHARE][:MAX_SUGGESTIONS]


def _score(
    found: dict[str, float], weights: dict[str, float], word: str, lang: str
) -> list[tuple[float, str]]:
    floor = max(_MIN_FREQUENCY, _own_frequency(word.lower(), lang) * _MIN_RATIO)
    best: dict[str, tuple[float, str]] = {}
    for candidate, freq in found.items():
        if freq < floor:
            continue
        key = candidate.lower()
        # "liebe" and "Liebe" are one suggestion, in the capitalisation that was typed
        same_case = candidate[0].isupper() == word[0].isupper()
        entry = (freq * weights[key] * (1.5 if same_case else 1.0), candidate)
        if key not in best or entry > best[key]:
            best[key] = entry
    return sorted(best.values(), reverse=True)
