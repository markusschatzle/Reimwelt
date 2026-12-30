from spelling import find_variants


def variants(*entries):
    rows = [
        {"id": i, "word": w, "pos": pos, "definitions": list(d)}
        for i, (w, pos, *d) in enumerate(entries)
    ]
    return {rows[i]["word"]: s[0]["word"] for i, s in find_variants(rows).items()}


GROSS = ("gross", "adj", "Switzerland and Liechtenstein standard spelling of groß")


def test_swiss_spelling():
    assert variants(GROSS, ("groß", "adj", "big")) == {"gross": "groß"}


def test_old_spelling():
    old = "Formerly standard spelling of Schluss which was deprecated in 1996."
    assert variants(("Schluß", "noun", old), ("Schluss", "noun", "end")) == {"Schluß": "Schluss"}


def test_inflection_of_a_variant():
    found = variants(
        ("grosse", "adj", "inflection of gross:", "strong/mixed nominative feminine singular"),
        ("große", "adj", "inflection of groß:"), GROSS, ("groß", "adj", "big"),
    )
    assert found == {"grosse": "große", "gross": "groß"}


def test_no_ss_after_a_diphthong():
    assert variants(
        ("hiess", "verb", "first-person singular preterite of heissen"),
        ("hieß", "verb", "first-person singular preterite of heißen"),
    ) == {"hiess": "hieß"}


def test_two_words_are_kept():
    assert variants(("Masse", "noun", "mass"), ("Maße", "noun", "plural of Maß")) == {}


def test_only_the_entry_that_is_a_variant():
    rows = [
        {"id": 1, "word": "Füssen", "pos": "name", "definitions": ["a town in Bavaria"]},
        {"id": 2, "word": "Füssen", "pos": "noun",
         "definitions": ["Switzerland and Liechtenstein standard spelling of Füßen"]},
        {"id": 3, "word": "Füßen", "pos": "noun", "definitions": ["dative plural of Fuß"]},
    ]
    assert list(find_variants(rows)) == [2]


def test_kept_without_a_standard_spelling():
    assert variants(GROSS) == {}


def test_standard_inflection_listed_under_the_old_spelling():
    old = "Formerly standard spelling of Hass which was deprecated in 1996."
    assert variants(
        ("Haß", "noun", old), ("Hass", "noun", "hatred"), ("Hasses", "noun", "genitive singular of Haß"),
    ) == {"Haß": "Hass"}


def test_variant_whose_standard_spelling_is_missing():
    rows = [
        {"id": 1, "word": "stossen", "pos": "verb",
         "definitions": ["Switzerland and Liechtenstein standard spelling of stoßen"]},
        {"id": 2, "word": "stoßen", "pos": "verb", "definitions": ["to push"]},
        {"id": 3, "word": "stoss", "pos": "verb", "definitions": ["singular imperative of stossen"]},
    ]
    assert find_variants(rows) == {1: [rows[1]], 3: []}


def test_real_word_with_only_the_swiss_entry():
    swiss = "Switzerland and Liechtenstein standard spelling of Maße"
    assert variants(("Masse", "noun", swiss), ("Maße", "noun", "plural of Maß")) == {}
