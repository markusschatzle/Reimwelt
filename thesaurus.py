"""
thesaurus.py — German synonyms from OpenThesaurus (openthesaurus.de).

Reads the `thesaurus` table filled by scripts/import_openthesaurus.py. Without
that table every lookup simply returns nothing.
"""
from __future__ import annotations

from typing import Any

import psycopg2.extensions
import psycopg2.extras

# Not suggested on the public word pages. The poem editor shows them with their
# label, because lyrics (rap etc.) may well want them.
_NONSTANDARD = {"derb", "vulg.", "abwertend", "veraltet"}

_GROUPS_SQL = """
SELECT t.synset_id, t.term, t.levels, w.stress_pattern, w.syllable_count,
       w.word IS NOT NULL AS in_lexicon, w.frequency_score
FROM thesaurus t
LEFT JOIN LATERAL (
    SELECT word, stress_pattern, syllable_count, frequency_score
    FROM words
    WHERE word = t.term AND language = 'de'
    ORDER BY (syllable_count IS NULL), frequency_score DESC
    LIMIT 1
) w ON TRUE
WHERE t.synset_id IN (SELECT synset_id FROM thesaurus WHERE term = %(term)s)
"""

_LEMMA_SQL = """
SELECT DISTINCT f->>'word' AS lemma, w.frequency_score
FROM words w,
     jsonb_path_query(w.raw_kaikki, '$.senses[*].form_of[*]') AS f
WHERE w.word = %(word)s AND w.language = 'de'
ORDER BY w.frequency_score DESC
"""


def _groups(cur: Any, term: str) -> list[dict[str, Any]]:
    cur.execute(_GROUPS_SQL, {"term": term})
    synsets: dict[int, dict[str, Any]] = {}
    for row in cur.fetchall():
        g = synsets.setdefault(row["synset_id"], {"own": [], "words": []})
        if row["term"] == term:
            g["own"] = row["levels"]
        else:
            g["words"].append({
                "word": row["term"],
                "levels": row["levels"],
                "stress": row["stress_pattern"],
                "syllables": row["syllable_count"],
                "in_lexicon": row["in_lexicon"],
                "freq": row["frequency_score"] or 0.0,
            })
    # Meanings where the word itself carries no label ("fig.", "ugs.") are its
    # main ones. Within a meaning: plain words first, then by frequency.
    groups = [g for g in synsets.values() if g["words"]]
    groups.sort(key=lambda g: (len(g["own"]), -max(w["freq"] for w in g["words"])))
    for g in groups:
        g["words"].sort(key=lambda w: (len(w["levels"]) > 0, -w["freq"]))
    return groups


def find_synonyms(conn: psycopg2.extensions.connection, word: str) -> dict[str, Any]:
    """
    Synonym groups (one per meaning) for *word*, trying its other capitalisation
    and then its base form ("Frauen" -> "Frau").

    Returns {'matched': term or None, 'inflected': bool, 'groups': [...]}.
    """
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT to_regclass('thesaurus') AS t")
        if cur.fetchone()["t"] is None:
            return {"matched": None, "inflected": False, "groups": []}
        spellings = list(dict.fromkeys(
            [word, word.lower(), word[:1].upper() + word[1:].lower()]
        ))
        for form in spellings:
            groups = _groups(cur, form)
            if groups:
                return {"matched": form, "inflected": False, "groups": groups}
        for form in spellings:
            cur.execute(_LEMMA_SQL, {"word": form})
            for row in cur.fetchall():
                groups = _groups(cur, row["lemma"]) if row["lemma"] else []
                if groups:
                    return {"matched": row["lemma"], "inflected": True, "groups": groups}
    return {"matched": None, "inflected": False, "groups": []}


def plain_synonyms(conn: psycopg2.extensions.connection, word: str) -> list[str]:
    """Flat list for the word pages: exact word, standard words we have a page for."""
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT to_regclass('thesaurus') AS t")
        if cur.fetchone()["t"] is None:
            return []
        groups = _groups(cur, word)
    return list(dict.fromkeys(
        w["word"] for g in groups for w in g["words"]
        if w["in_lexicon"] and " " not in w["word"]
        and not _NONSTANDARD & set(w["levels"])
    ))
