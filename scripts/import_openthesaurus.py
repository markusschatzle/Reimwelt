"""
import_openthesaurus.py — Load the German OpenThesaurus into its own table.

Creates (or refreshes) the table `thesaurus`; the `words` table is not touched.
Everything runs in one transaction, so a failed import leaves the old data.

Data: https://www.openthesaurus.de, (C) Daniel Naber, dual-licensed LGPL 2.1+ /
CC BY-SA 4.0. The site must be named and linked wherever synonyms are shown.

Usage (from the repo root):
    python scripts/import_openthesaurus.py --dry-run      # parse only
    python scripts/import_openthesaurus.py                # download + import
    python scripts/import_openthesaurus.py --file openthesaurus.txt
"""
from __future__ import annotations

import argparse
import io
import os
import re
import sys
import urllib.request
import zipfile

import psycopg2
from dotenv import load_dotenv
from psycopg2.extras import execute_values

URL = "https://www.openthesaurus.de/export/OpenThesaurus-Textversion.zip"

# Usage labels worth keeping. Other brackets are grammar notes: "(über)", "(sich)".
LEVELS = frozenset({
    "ugs.", "fachspr.", "fig.", "geh.", "veraltet", "veraltend", "derb", "vulg.",
    "abwertend", "österr.", "schweiz.", "regional", "salopp", "scherzhaft",
    "bildungssprachlich", "ironisch", "historisch", "Amtsdeutsch", "norddeutsch",
    "süddt.", "bayr.", "Jargon", "jugendsprachlich", "literarisch", "selten",
})

_SCHEMA = """
CREATE TABLE IF NOT EXISTS thesaurus (
    synset_id INTEGER NOT NULL,
    term      TEXT    NOT NULL,
    levels    TEXT[]  NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_thesaurus_term   ON thesaurus (term);
CREATE INDEX IF NOT EXISTS idx_thesaurus_synset ON thesaurus (synset_id);
"""


def parse_term(raw: str) -> tuple[str, list[str]] | None:
    """'(von etwas) fortfahren (ugs.)' -> ('fortfahren', ['ugs.'])"""
    levels: list[str] = []
    for group in re.findall(r"\(([^()]*)\)", raw):
        levels += [p.strip() for p in group.split(",") if p.strip() in LEVELS]
    term = re.sub(r"\([^()]*\)", " ", raw)
    term = re.sub(r"\s+", " ", term).strip()
    # Fragments ("Deputat...") and long phrases are no use as a replacement word.
    if not term or "..." in term or "…" in term or re.search(r"[()\d]", term):
        return None
    if len(term.split()) > 3:
        return None
    return term, list(dict.fromkeys(levels))


def parse(text: str) -> list[tuple[int, str, list[str]]]:
    rows: list[tuple[int, str, list[str]]] = []
    synset = 0
    for line in text.splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        terms: dict[str, list[str]] = {}
        for raw in line.split(";"):
            parsed = parse_term(raw)
            if parsed:
                terms.setdefault(parsed[0], parsed[1])
        if len(terms) < 2:
            continue
        synset += 1
        rows += [(synset, term, levels) for term, levels in terms.items()]
    return rows


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("--file", help="openthesaurus.txt (default: download)")
    ap.add_argument("--dry-run", action="store_true", help="parse, don't write")
    args = ap.parse_args()

    if args.file:
        with open(args.file, encoding="utf-8") as f:
            text = f.read()
    else:
        print(f"Downloading {URL}")
        with urllib.request.urlopen(URL, timeout=60) as r:
            archive = zipfile.ZipFile(io.BytesIO(r.read()))
        text = archive.read("openthesaurus.txt").decode("utf-8")

    rows = parse(text)
    print(f"{rows[-1][0] if rows else 0} groups, {len(rows)} entries, "
          f"{len({r[1] for r in rows})} distinct terms")
    if len(rows) < 50_000:
        sys.exit("Far fewer entries than expected, nothing written.")
    if args.dry_run:
        for row in rows[:12]:
            print("  ", row)
        return

    load_dotenv()
    conn = psycopg2.connect(os.environ["DATABASE_URL"])
    try:
        with conn, conn.cursor() as cur:
            cur.execute(_SCHEMA)
            cur.execute("DELETE FROM thesaurus")
            execute_values(
                cur, "INSERT INTO thesaurus (synset_id, term, levels) VALUES %s",
                rows, page_size=5000,
            )
        with conn, conn.cursor() as cur:
            cur.execute("ANALYZE thesaurus")
    finally:
        conn.close()
    print("Done.")


if __name__ == "__main__":
    main()
