"""Spelling suggestions against the real database. Skipped when it is not reachable."""
import psycopg2
import pytest

import rhyme_engine
import typos


def suggest(word, lang="de"):
    try:
        with rhyme_engine.get_db() as conn:
            return typos.suggest(conn, word, lang)
    except (RuntimeError, psycopg2.OperationalError) as exc:
        pytest.skip(f"database not available: {exc}")


@pytest.mark.parametrize("typo,word,lang", [
    ("Zeitt", "Zeit", "de"), ("Hrez", "Herz", "de"), ("Rytmus", "Rhythmus", "de"),
    ("vieleicht", "vielleicht", "de"), ("Weinachten", "Weihnachten", "de"),
    ("bischen", "bisschen", "de"), ("Sehnsuch", "Sehnsucht", "de"), ("fuer", "für", "de"),
    ("recieve", "receive", "en"), ("rythm", "rhythm", "en"),
])
def test_finds_the_meant_word(typo, word, lang):
    assert word in suggest(typo, lang)


@pytest.mark.parametrize("word", [
    "Zeit", "zeit", "Häuser", "groß", "gross",  # known, or a known other spelling
    "Mondenschein", "Nebelmeer", "sternenklar", "Feenstaub", "Schattenlicht",  # compounds
    "ohn", "ziehn", "blühn", "Freud",  # clipped, as in verse
    "Smartphone", "apolitisch", "Reim", "ab",
    "ew'ge", "x-y", "zwei Wörter", "",
])
def test_leaves_correct_words_alone(word):
    assert suggest(word) == []


def test_other_languages_are_not_checked():
    assert suggest("maisonn", "fr") == []
