"""
import_dewiktionary.py — Load German word meanings from the German Wiktionary.

Creates (or refreshes) the table `meanings_de`; the `words` table is not touched.
Everything runs in one transaction, so a failed import leaves the old data.

Data: https://de.wiktionary.org, CC BY-SA 4.0, extracted by https://kaikki.org.
The source must be named and linked wherever the meanings are shown.

Download (about 310 MB):
    https://kaikki.org/dictionary/downloads/de/de-extract.jsonl.gz -> data/

Usage (from the repo root):
    python scripts/import_dewiktionary.py --dry-run   # parse, report coverage
    python scripts/import_dewiktionary.py             # import
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import re
import sys

import psycopg2
from dotenv import load_dotenv
from psycopg2.extras import execute_values

DEFAULT_INPUT = "data/de-extract.jsonl.gz"

_SCHEMA = """
CREATE TABLE IF NOT EXISTS meanings_de (
    word    TEXT   NOT NULL,
    pos     TEXT   NOT NULL,
    glosses TEXT[] NOT NULL,
    PRIMARY KEY (word, pos)
);
"""

# Entry with a meaning of its own, or an inflected form whose base form has one.
_COVERAGE_SQL = """
SELECT count(*),
       count(*) FILTER (WHERE own),
       count(*) FILTER (WHERE NOT own AND base)
FROM (
    SELECT EXISTS (SELECT 1 FROM new_words n WHERE n.word = w.word) AS own,
           EXISTS (
               SELECT 1
               FROM jsonb_path_query(w.raw_kaikki, '$.senses[*].form_of[*].word') AS f
               JOIN new_words n ON n.word = f #>> '{}'
           ) AS base
    FROM words w
    WHERE w.language = 'de'
) c
"""


def clean(gloss: str) -> str:
    return re.sub(r"\s+", " ", gloss).strip()


def parse(path: str) -> dict[tuple[str, str], list[str]]:
    """(word, pos) -> meanings in page order, without "Plural von …" entries."""
    found: dict[tuple[str, str], list[str]] = {}
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            entry = json.loads(line)
            if entry.get("lang_code") != "de" or not entry.get("word"):
                continue
            for sense in entry.get("senses") or []:
                tags = sense.get("tags") or []
                if sense.get("form_of") or "form-of" in tags or "no-gloss" in tags:
                    continue
                # Sub-meanings come as [parent, child]
                text = clean(": ".join(
                    g.strip().rstrip(":") for g in sense.get("glosses") or [] if g.strip()
                ))
                if not text:
                    continue
                key = (entry["word"], entry.get("pos") or "unknown")
                glosses = found.setdefault(key, [])
                if text not in glosses:
                    glosses.append(text)
    return found


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("--file", default=DEFAULT_INPUT)
    ap.add_argument("--dry-run", action="store_true", help="report only, don't write")
    args = ap.parse_args()

    found = parse(args.file)
    words = sorted({w for w, _ in found})
    print(f"{len(words)} words, {sum(map(len, found.values()))} meanings")
    if len(words) < 50_000:
        sys.exit("Far fewer words than expected, nothing written.")

    load_dotenv()
    conn = psycopg2.connect(os.environ["DATABASE_URL"])
    try:
        if args.dry_run:
            with conn.cursor() as cur:
                cur.execute("CREATE TEMP TABLE new_words (word TEXT PRIMARY KEY)")
                execute_values(cur, "INSERT INTO new_words VALUES %s",
                               [(w,) for w in words], page_size=5000)
                cur.execute("ANALYZE new_words")
                cur.execute(_COVERAGE_SQL)
                total, own, base = cur.fetchone()
            conn.rollback()
            print(f"German entries: {total}; own meaning: {own} ({own / total:.0%}); "
                  f"through base form: {base} ({base / total:.0%}); "
                  f"none: {total - own - base}")
            return
        with conn, conn.cursor() as cur:
            cur.execute(_SCHEMA)
            cur.execute("DELETE FROM meanings_de")
            execute_values(
                cur, "INSERT INTO meanings_de (word, pos, glosses) VALUES %s",
                [(w, p, g) for (w, p), g in found.items()], page_size=5000,
            )
        with conn, conn.cursor() as cur:
            cur.execute("ANALYZE meanings_de")
    finally:
        conn.close()
    print("Done.")


if __name__ == "__main__":
    main()
