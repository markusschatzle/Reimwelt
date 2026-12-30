"""
Migration: hide German words that are only another spelling of a standard word.

"gross" is the Swiss spelling of "groß", "Schluß" the pre-1996 one of "Schluss".
eSpeak read them with the wrong vowel, so "gross" rhymed on "Boss". Such rows get
is_ghost_word = TRUE (never shown as a result) and the sound of the standard
spelling, so that searching for "gross" finds the rhymes on "groß".
See spelling.py for how they are told apart from real pairs (Masse, Maße).

Run it again after every ETL import. Dry run by default. Old values are kept in
the table words_spelling_backup.

    python scripts/migrate_german_spelling_variants.py            # show what changes
    python scripts/migrate_german_spelling_variants.py --apply
    python scripts/migrate_german_spelling_variants.py --undo     # restore old values
"""
import argparse
import os
import sys
from pathlib import Path

import psycopg2
from dotenv import load_dotenv
from psycopg2.extras import RealDictCursor, execute_values

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
load_dotenv(ROOT / ".env")

from spelling import find_variants  # noqa: E402

SOUND = ("ipa", "rhyme_part", "stress_pattern", "meter", "syllable_count")
COLUMNS = (*SOUND, "is_ghost_word")


def changed_rows(conn):
    """List of (row, standard row, new values in COLUMNS order)."""
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute(
            f"SELECT id, word, pos, definitions, {', '.join(COLUMNS)} FROM words "
            "WHERE language = 'de' AND (word LIKE '%ss%' OR word LIKE '%ß%') ORDER BY id"
        )
        rows = cur.fetchall()
    by_id = {r["id"]: r for r in rows}
    changes = []
    for row_id, standard in find_variants(rows).items():
        row = by_id[row_id]
        known = bool(standard)
        if not row["is_ghost_word"]:  # what replaces a visible word must be visible
            standard = [s for s in standard if not s["is_ghost_word"]]
        if known and not standard:
            print(f"  kept {row['word']!r}: the standard spelling is hidden")
            continue
        source = next((s for s in standard if s["rhyme_part"]), row)
        new = (*(source[c] for c in SOUND), True)
        if new != tuple(row[c] for c in COLUMNS):
            changes.append((row, standard[0] if standard else row, new))
    return changes


def apply(conn, changes):
    with conn.cursor() as cur:
        # A second run must not overwrite the original values of the first.
        cur.execute(
            "CREATE TABLE IF NOT EXISTS words_spelling_backup AS "
            f"SELECT id, {', '.join(COLUMNS)} FROM words WHERE false"
        )
        cur.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS words_spelling_backup_id "
            "ON words_spelling_backup (id)"
        )
        execute_values(
            cur, "INSERT INTO words_spelling_backup VALUES %s ON CONFLICT DO NOTHING",
            [(row["id"], *(row[c] for c in COLUMNS)) for row, _, _ in changes],
        )
        execute_values(
            cur,
            f"UPDATE words SET {', '.join(f'{c} = v.{c}' for c in COLUMNS)} "
            f"FROM (VALUES %s) AS v (id, {', '.join(COLUMNS)}) WHERE words.id = v.id",
            [(row["id"], *new) for row, _, new in changes],
            template="(%s, %s::text, %s::text, %s::text, %s::text, %s::int, %s::boolean)",
        )
    conn.commit()  # backup and update together, or neither


def undo(conn):
    with conn.cursor() as cur:
        cur.execute(
            f"UPDATE words SET {', '.join(f'{c} = b.{c}' for c in COLUMNS)} "
            "FROM words_spelling_backup b WHERE words.id = b.id"
        )
        print(f"Restored {cur.rowcount} rows. words_spelling_backup was kept.")
    conn.commit()


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true")
    mode.add_argument("--undo", action="store_true")
    args = parser.parse_args()

    conn = psycopg2.connect(os.environ["DATABASE_URL"])
    if args.undo:
        undo(conn)
        return
    changes = changed_rows(conn)
    hidden = sum(not row["is_ghost_word"] for row, _, _ in changes)
    print(f"{len(changes)} rows change, {hidden} of them are newly hidden")
    for row, standard, new in changes[:: max(1, len(changes) // 25)]:
        print(f"  {row['word']} -> {standard['word']}: {row['rhyme_part']} -> {new[1]}")
    if not args.apply:
        print("Dry run, nothing written. Use --apply to write.")
        return
    apply(conn, changes)
    print("Applied. Old values are in words_spelling_backup (restore with --undo).")


if __name__ == "__main__":
    main()
