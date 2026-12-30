"""
Which of two German spellings with ss and ß is the standard one?

The dictionary lists both "groß" and the Swiss "gross", both "Schluss" and the
pre-1996 "Schluß". eSpeak reads the wrong one with the wrong vowel, so "gross"
rhymed on "Boss". Other pairs are two different words: "Masse" and "Maße".

find_variants() tells them apart by the definitions, one dictionary entry at a
time: "Füssen" is a town and also the Swiss spelling of "Füßen".
"""
from __future__ import annotations

import re
from collections import defaultdict
from typing import Any, Iterable

# Not labelled in the dictionary, or only by a rare second meaning ("Strasse" as
# the plural of "Strass", "Nuß" as a surname) that nobody looks for.
_NOT_STANDARD = frozenset({
    # Swiss
    "Strasse", "Strassen", "Gross", "Vergrössern", "Grosszügigkeiten", "Grossvaters",
    "Ausgestossene", "Ausgestossener",
    # before 1996
    "Elsaß", "vermißt", "Riß", "Nuß", "erschloß", "umfloß", "abgebißen",
    "biß ab", "bißen ab", "biße ab", "bißet ab", "bißt ab", "bißest ab",
})

# Words of their own, although the import kept only the entry for the Swiss
# spelling of another word ("Masse" for "Maße"). Checked against the German
# Wiktionary; their pronunciation is in phonetics.IPA_CORRECTIONS.
_REAL_WORDS = frozenset({
    "Masse", "Massen", "Mass", "Flosse", "Flossen", "Busse", "Bussen", "flössen", "flösst",
})

_WORD = r"([^\s,;:.()“”\"]+)"
_OUTDATED = re.compile(r"^(?:obsolete|formerly|former|nonstandard|misspelling)\b", re.IGNORECASE)
# "inflection of gross:", "plural of Strasse", "agent noun of stossen"
_FORM_OF = re.compile(
    r"\b(?:inflection|singular|plural|participle|degree|imperative|preterite|present|infinitive"
    r"|genitive|dative|gerund|diminutive|noun|equivalent|subjunctive I{1,2})\s+of\s+" + _WORD, re.IGNORECASE
)
# Second line of an "inflection of ...:" entry; says nothing about the lemma
_GRAMMAR_ONLY = re.compile(
    r"^(?:first|second|third|strong|weak|mixed|nominative|accusative|genitive|dative"
    r"|singular|plural|imperative)\b(?!.*\sof\s)", re.IGNORECASE
)
# Standard spelling never has ss after a diphthong or "ie": heiß, hieß, draußen
_AFTER_DIPHTHONG = re.compile(r"(?:ei|ai|au|äu|eu|ie)ß", re.IGNORECASE)


def fold(word: str) -> str:
    """The key that two spellings of a word share."""
    return word.replace("ß", "ss")


def find_variants(entries: Iterable[dict[str, Any]]) -> dict[int, list[dict[str, Any]]]:
    """
    Map the id of every entry that is only another spelling to the entries of the
    standard spelling, those with the same part of speech first. The list is empty
    where the standard spelling is missing in the dictionary ("stoss").

    *entries* are the German words with "ss" or "ß" (id, word, pos, definitions).
    """
    by_word: dict[str, list[dict[str, Any]]] = defaultdict(list)
    groups: dict[str, set[str]] = defaultdict(set)
    for entry in entries:
        by_word[entry["word"]].append(entry)
        groups[fold(entry["word"])].add(entry["word"])

    variants: set[int] = set()

    def is_variant_word(word: str) -> bool:
        return word in by_word and all(e["id"] in variants for e in by_word[word])

    def is_variant(entry: dict[str, Any]) -> bool:
        word = entry["word"]
        others = groups[fold(word)] - {word}
        if word in _REAL_WORDS:
            return False
        if word in _NOT_STANDARD:
            return True
        if "ß" not in word and any(
            _AFTER_DIPHTHONG.search(o) and fold(o) == word for o in others
        ):
            return True
        senses = [s for s in entry["definitions"] or [] if isinstance(s, str)]
        # "Switzerland and Liechtenstein standard spelling of groß", "obsolete form of umfasst"
        if any(
            re.search(rf"(?:spelling|form) of {re.escape(o)}(?!\w)", s, re.IGNORECASE) for s in senses for o in others
        ):
            return True
        if "ß" in word and others and not _AFTER_DIPHTHONG.search(word) and any(map(_OUTDATED.match, senses)):
            return True
        form_of_variant = False
        for sense in senses:
            if _GRAMMAR_ONLY.match(sense):
                continue
            form = _FORM_OF.search(sense)
            # "Hasses" is standard, although the dictionary has it under the old "Haß"
            if not form or ("ß" in form[1]) != ("ß" in word) or not is_variant_word(form[1]):
                return False
            form_of_variant = True
        return form_of_variant

    # "grosse" is a variant because "gross" is one, so repeat until nothing is added.
    candidates = [e for g in groups.values() for w in g for e in by_word[w]]
    while True:
        found = {e["id"] for e in candidates if e["id"] not in variants and is_variant(e)}
        if not found:
            break
        variants |= found

    result: dict[int, list[dict[str, Any]]] = {}
    for entry in candidates:
        if entry["id"] not in variants:
            continue
        others = groups[fold(entry["word"])] - {entry["word"]}
        standard = [e for w in others for e in by_word[w] if e["id"] not in variants]
        if standard or not others:  # never hide both spellings
            result[entry["id"]] = sorted(standard, key=lambda e: e["pos"] != entry["pos"])
    return result
