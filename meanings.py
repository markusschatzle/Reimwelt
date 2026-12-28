"""
meanings.py — German word meanings from the German Wiktionary.

Reads the `meanings_de` table filled by scripts/import_dewiktionary.py. Without
that table every lookup simply returns nothing.
"""
from __future__ import annotations

from typing import Any

import psycopg2.extensions


def _pick(by_pos: dict[str, list[str]], pos: str | None) -> list[str]:
    if pos in by_pos:
        return by_pos[pos]
    # The two Wiktionaries sometimes disagree on the part of speech (adj/adv …).
    # Names stay apart: "Zeit" the surname has nothing to do with the noun.
    if pos == "name":
        return []
    return next((g for p, g in by_pos.items() if p != "name"), [])


def find_meanings(
    conn: psycopg2.extensions.connection,
    word: str,
    pos: str | None,
    base_forms: list[str],
) -> dict[str, Any] | None:
    """
    Meanings of *word*, or of the first of its *base_forms* that has any
    ("Häuser" -> "Haus"). Returns {'word': ..., 'glosses': [...]} or None.
    """
    candidates = list(dict.fromkeys([word, *base_forms]))
    with conn.cursor() as cur:
        cur.execute("SELECT to_regclass('meanings_de')")
        if cur.fetchone()[0] is None:
            return None
        cur.execute(
            "SELECT word, pos, glosses FROM meanings_de WHERE word = ANY(%s) ORDER BY word, pos",
            (candidates,),
        )
        found: dict[str, dict[str, list[str]]] = {}
        for w, p, glosses in cur.fetchall():
            found.setdefault(w, {})[p] = glosses
    for w in candidates:
        glosses = _pick(found.get(w, {}), pos)
        if glosses:
            return {"word": w, "glosses": glosses}
    return None
