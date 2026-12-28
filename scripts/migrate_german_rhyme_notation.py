"""
Migration: recompute German rhyme_part from ipa with the current phonetics.py.

Wiktionary and eSpeak write the same sounds differently, so "Herzen" and
"Kerzen" had different rhyme parts and never matched. phonetics.py now maps
both to one notation; this brings the stored rows in line.

Also repairs rows whose ipa is eSpeak's help text (words starting with "-") and
the stress of rows that hold several transcriptions in one field, and applies
the corrections in phonetics.correct_ipa(), and the syllable count of words whose
r was counted as a syllable ("hier", "durch").

Dry run by default. Old values are kept in the table words_rhyme_backup.

    python scripts/migrate_german_rhyme_notation.py            # show what changes
    python scripts/migrate_german_rhyme_notation.py --apply
    python scripts/migrate_german_rhyme_notation.py --undo     # restore old values
"""
import argparse
import os
import sys
from collections import Counter
from pathlib import Path

import psycopg2
from dotenv import load_dotenv
from psycopg2.extras import execute_values

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
load_dotenv(ROOT / ".env")

from phonetics import (  # noqa: E402
    _FIRST_TRANSCRIPTION, call_espeak, classify_meter, correct_ipa, extract_rhyme_part,
    extract_stress_pattern,
)

COLUMNS = ("ipa", "rhyme_part", "stress_pattern", "meter", "syllable_count")


def changed_rows(conn):
    """Yield (id, word, old, new); old and new are tuples in COLUMNS order."""
    with conn.cursor() as cur:
        cur.execute(
            f"SELECT id, word, {', '.join(COLUMNS)} FROM words "
            "WHERE language = 'de' AND ipa IS NOT NULL"
        )
        rows = cur.fetchall()
    for row_id, word, *old in rows:
        ipa, _, stress, meter, syllables = old
        broken = ipa.startswith("eSpeak NG")
        if broken:
            ipa = call_espeak(word, "de")
            if not ipa:
                print(f"  skipped {word!r}: broken ipa, but eSpeak gave no replacement")
                continue
        corrected = correct_ipa(ipa, word, "de") != ipa
        ipa = correct_ipa(ipa, word, "de")
        counted = extract_stress_pattern(ipa, word, "de")
        if (
            broken or corrected or _FIRST_TRANSCRIPTION.match(ipa.strip())
            or counted != extract_stress_pattern(ipa)  # "hier", "durch": one syllable
        ):
            stress, count = counted
            syllables, meter = count or None, classify_meter(stress)
        new = (ipa, extract_rhyme_part(ipa, "de"), stress, meter, syllables)
        if new != tuple(old):
            yield row_id, word, tuple(old), new


def apply(conn, changes):
    assignments = ", ".join(f"{c} = v.{c}" for c in COLUMNS)
    with conn.cursor() as cur:
        # A second run must not overwrite the original values of the first.
        cur.execute(
            "CREATE TABLE IF NOT EXISTS words_rhyme_backup AS "
            f"SELECT id, {', '.join(COLUMNS)} FROM words WHERE false"
        )
        cur.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS words_rhyme_backup_id ON words_rhyme_backup (id)"
        )
        execute_values(
            cur, "INSERT INTO words_rhyme_backup VALUES %s ON CONFLICT DO NOTHING",
            [(i, *old) for i, _, old, _ in changes], page_size=5000,
        )
        execute_values(
            cur,
            f"UPDATE words SET {assignments} FROM (VALUES %s) AS v (id, {', '.join(COLUMNS)}) "
            "WHERE words.id = v.id",
            [(i, *new) for i, _, _, new in changes], page_size=5000,
            template="(%s, %s::text, %s::text, %s::text, %s::text, %s::int)",
        )
    conn.commit()  # backup and update together, or neither


def undo(conn):
    assignments = ", ".join(f"{c} = b.{c}" for c in COLUMNS)
    with conn.cursor() as cur:
        cur.execute(f"UPDATE words SET {assignments} FROM words_rhyme_backup b WHERE words.id = b.id")
        print(f"Restored {cur.rowcount} rows. words_rhyme_backup was kept.")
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
    changes = list(changed_rows(conn))
    per_column = Counter(
        c for _, _, old, new in changes for c, a, b in zip(COLUMNS, old, new) if a != b
    )
    print(f"{len(changes)} German rows change: {dict(per_column)}")
    for _, word, old, new in changes[:: max(1, len(changes) // 12)]:
        print(f"  {word}: {old[1]} -> {new[1]}")
    if not args.apply:
        print("Dry run, nothing written. Use --apply to write.")
        return
    apply(conn, changes)
    print("Applied. Old values are in words_rhyme_backup (restore with --undo).")


if __name__ == "__main__":
    main()
