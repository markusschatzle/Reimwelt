"""
Known rhymes against the real database. Skipped when it is not reachable.
Needs scripts/migrate_german_rhyme_notation.py and
scripts/migrate_german_spelling_variants.py to have been applied.
"""
import functools

import psycopg2
import pytest

import rhyme_engine

RHYMES = [
    # one rhyme, transcribed differently by Wiktionary and eSpeak
    ("Herzen", "Schmerzen"), ("Herzen", "Kerzen"), ("Kerzen", "scherzen"),
    ("Schmerzen", "Herzen"), ("Freude", "Räude"), ("Leute", "heute"),
    ("Beute", "Leute"), ("neu", "treu"),
    ("Erde", "Pferde"), ("Erde", "werde"), ("Wort", "Sport"), ("Wort", "Ort"),
    ("kurz", "Sturz"), ("Tor", "Chor"), ("Meer", "mehr"), ("Jahr", "klar"),
    ("Haar", "wahr"), ("Tür", "für"), ("Uhr", "nur"), ("Natur", "Spur"),
    # everyday rhymes
    ("Zeit", "weit"), ("Liebe", "Triebe"), ("Haus", "Maus"), ("Nacht", "Macht"),
    ("Hand", "Land"), ("Traum", "Baum"), ("Leben", "geben"), ("Licht", "Gesicht"),
    ("Wind", "Kind"), ("Stein", "Wein"), ("Glück", "Stück"), ("schön", "Föhn"),
    ("Sonne", "Wonne"), ("Regen", "Segen"), ("Tag", "mag"), ("Vater", "Theater"),
    ("Mutter", "Butter"), ("Feuer", "teuer"), ("singen", "bringen"),
    ("lachen", "machen"), ("Rose", "Hose"), ("Nase", "Hase"), ("Tisch", "Fisch"),
    ("Buch", "Tuch"), ("Buch", "Fluch"), ("Mond", "wohnt"),
    ("Sprache", "Brache"), ("Bett", "nett"),
    ("Sommer", "frommer"), ("Blume", "Krume"),
    # ss and ß are different sounds
    ("Masse", "Kasse"), ("Kasse", "Masse"), ("Straße", "Maße"), ("Posse", "Flosse"), ("groß", "bloß"),
    # long vowel before ß and a consonant
    ("größte", "tröste"), ("grüßt", "büßt"), ("Trost", "stoßt"),
]

NOT_RHYMES = [("grüßt", "küsst"), ("küsst", "wüst"), ("Last", "spaßt"), ("Masse", "Straße"), ("Boss", "groß"), ("Staat", "Stadt"), ("Zeit", "Wein"), ("bitte", "bitter"), ("ich", "Pfirsich"), ("Haus", "Maß")]


@functools.lru_cache
def search(word):
    try:
        found = rhyme_engine.find_rhymes(word, "de", ["de"], limit=100_000)
    except (RuntimeError, psycopg2.OperationalError) as exc:
        pytest.skip(f"database not available: {exc}")
    return {r.word for r in found["results"]}, {r.word for r in found["near"]}, {
        r.word for r in found["compounds"]
    }, {r.word for r in found["endings"]}


@pytest.mark.parametrize("word,rhyme", RHYMES)
def test_finds(word, rhyme):
    pure, near, compounds, endings = search(word)
    assert rhyme in pure
    assert rhyme not in near


@pytest.mark.parametrize("word,other", NOT_RHYMES)
def test_does_not_find(word, other):
    assert other not in search(word)[0]


@pytest.mark.parametrize("word,hidden", [
    ("Boss", "gross"), ("Schloss", "gross"), ("Kasse", "Strasse"), ("Zeit", "Süssigkeit"),
    ("Kuss", "Schluß"), ("Fass", "Spass"), ("Hass", "daß"), ("Boss", "stoss"),
])
def test_other_spellings_are_hidden(word, hidden):
    assert all(hidden not in group for group in search(word))


def test_searching_another_spelling_finds_the_rhymes_of_the_standard_one():
    assert "bloß" in search("gross")[0]
    assert "Kuss" in search("Schluß")[0]
    assert all("groß" not in group for group in search("gross"))


NEAR = [
    ("Glück", "Blick"), ("Freude", "Weide"), ("schön", "gehn"), ("Orange", "Revanche"),
    ("Zeit", "heut"), ("Rose", "Soße"), ("Raum", "Zaun"),
]

COMPOUNDS = [
    ("Zeit", "NS-Zeit"), ("Tor", "Wembley-Tor"), ("Buch", "Taschenbuch"),
    ("Motor", "Elektromotor"), ("Motor", "Servomotor"), ("Motor", "Zweitaktmotor"),
    ("Mensch", "Gutmensch"), ("Mensch", "Gefühlsmensch"), ("Glück", "Unglück"),
    ("Haus", "Krankenhaus"), ("Wein", "Rotwein"), ("schön", "wunderschön"),
    ("Freude", "Schadenfreude"), ("Zeit", "Hochzeit"), ("Raum", "Zeitraum"),
    ("Glück", "Zugunglück"), ("Lust", "Gewichtsverlust"), ("schön", "bildschön"), ("Land", "England"), ("Eis", "Speiseeis"), ("Ton", "Unterton"),
    ("stehen", "aufzustehen"), ("Tisch", "Schreibtisch"),
]

# These contain the search word only as letters.
NOT_COMPOUNDS = [
    ("Raum", "Traum"), ("Eis", "Reis"), ("Rand", "Brand"), ("war", "zwar"),
    ("Rat", "Apparat"), ("Ton", "Kanton"), ("Rat", "moderat"), ("Rat", "Referat"), ("Tisch", "dramatisch"), ("Raum", "Kindertraum"), ("ein", "allein"),
    ("Tisch", "Kroatisch"), ("Wein", "Schwein"), ("Leid", "Kleid"), ("Tisch", "politisch"), ("ein", "mein"),
]


@pytest.mark.parametrize("word,other", COMPOUNDS)
def test_compounds_have_their_own_group(word, other):
    pure, near, compounds, endings = search(word)
    assert other in compounds
    assert other not in pure | near


@pytest.mark.parametrize("word,other", NOT_COMPOUNDS)
def test_lookalikes_are_no_compounds(word, other):
    assert other not in search(word)[2]


SECOND_STRESS = [
    ("Tor", "Major"), ("Tor", "Tenor"), ("Major", "Tenor"),
    ("Herzen", "Kopfschmerzen"), ("Wein", "Sonnenschein"), ("Sonnenschein", "Wein"),
    ("Raum", "Weihnachtsbaum"),
    # the second stress is marked in the data for some of these only
    ("Glück", "Gegenstück"), ("Glück", "Frühstück"), ("Glück", "Grundstück"),
    ("Glück", "Kunststück"), ("Frühstück", "Glück"), ("Frühstück", "zurück"),
    ("Hand", "Russland"), ("Nacht", "Vollmacht"), ("Wein", "Bewusstsein"),
    ("Zeit", "Gleichgültigkeit"), ("Zeit", "Aufrichtigkeit"), ("Wein", "Fräulein"),
    ("Zeit", "Leistungsfähigkeit"), ("Fisch", "Schreibtisch"), ("Herzen", "anschwärzen"), ("Freiheit", "Zeit"),
]


@pytest.mark.parametrize("word,other", NEAR)
def test_near_rhymes_stay_out_of_the_pure_list(word, other):
    pure, near, compounds, endings = search(word)
    assert other in near
    assert other not in pure


@pytest.mark.parametrize("word", ["Fisch", "Tisch"])
def test_an_adjective_ending_is_not_a_compound(word):
    assert not search(word)[0] & {"politisch", "praktisch", "komisch", "Kroatisch", "Böhmisch"}


LATIN_TOR = ["Motor", "Kantor", "Mediator", "Generator", "Doktor", "Faktor", "Monitor", "Mentor"]


def test_latin_tor_only_shares_the_ending():
    pure, near, compounds, endings = search("Tor")
    assert not set(LATIN_TOR) & (pure | compounds)
    assert {"Eigentor", "Gegentor", "Stadttor", "Garagentor", "Haustor"} <= compounds
    assert {"Motor", "Doktor", "Faktor", "Diktator", "Professor"} <= endings
    assert not set(LATIN_TOR) & near
    assert not set(LATIN_TOR) & search("Chor")[0]
    assert {"Tor", "Eigentor", "Humor", "Labor"} <= search("Chor")[0]


@pytest.mark.parametrize("word,other", [("ich", "wenig"), ("Zeit", "Arbeit"), ("Tor", "Junior"), ("Tor", "Tumor"), ("Chor", "Aggressor"), ("Zeit", "Handarbeit"), ("Zeit", "Hausarbeit"), ("Tor", "Terror")])
def test_unstressed_endings_are_no_near_rhymes(word, other):
    pure, near, compounds, endings = search(word)
    assert other in endings
    assert other not in pure | near | compounds


def test_affixes_and_rare_abbreviations_are_left_out():
    everything = set().union(*search("Tor"))
    assert not everything & {"vor-", "-or", "dor.", "Kor.", "POR", "KOR", "hervor-"}
    assert {"bevor", "Ohr", "Chor"} <= everything
    assert "Promotor" not in search("Motor")[2]


def test_eu_is_not_mistaken_for_ue():
    assert not set().union(*search("Glück")) & {"Zeug", "Fahrzeug", "Flugzeug"}
    assert not set().union(*search("Blick")) & {"Teig", "Sauerteig", "Zweig"}


def test_poem_editor_keeps_compounds_out_of_the_pure_list():
    search("Freude")  # skips without a database
    found = rhyme_engine.find_rhymes("Freude", "de", ["de"], limit=3000, verse=True)
    pure = {r.word for r in found["results"]}
    assert "Gebäude" in pure
    assert not pure & {"Lebensfreude", "Schadenfreude"}
    assert "Lebensfreude" in {r.word for r in found["compounds"]}


@pytest.mark.parametrize("word,rhyme", SECOND_STRESS)
def test_second_stress_rhymes_purely(word, rhyme):
    assert rhyme in search(word)[0]


@pytest.mark.parametrize("word", ["Zeit", "Glück", "Herz", "Freude", "Leben"])
def test_lists_do_not_overlap(word):
    pure, near, compounds, endings = search(word)
    groups = [{w.lower() for w in group} for group in (pure, near, compounds, endings)]
    assert len(set().union(*groups)) == sum(map(len, groups))
