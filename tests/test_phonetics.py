"""Pure tests of the IPA rules; no database needed."""
import pytest

import phonetics
from phonetics import (
    clean_ipa, correct_ipa, extract_rhyme_part, extract_stress_pattern, normalize_rhyme_ipa,
)

# The same ending in the notations found in the database (Wiktionary / eSpeak).
SAME_RHYME = [
    ("/ˈhɛʁtsn̩/", "kˈɛɾtsən", "[ˈʃmɛɐ̯.tsən]", "/ˈʃɛʁt͡sn̩/"),  # Herzen, Kerzen, Schmerzen, scherzen
    ("/ˈʁɔɪ̯də/", "frˈɔødə", "/ˈfʁɔʏ̯də/"),                    # Räude, Freude
    ("/naːxt/", "nˈɑːxt", "/naːχt/"),
    ("/ˈliːbm̩/", "/ˈliːbn̩/", "lˈiːbən"),
    ("/ˈvaːɡŋ̍/", "vˈɑːɡən"),
    ("/ˈbɛsɐ/", "/ˈbɛsər/", "bˈɛsɜ"),
    ("kˈʊɐts", "/kʊʁt͡s/", "/kʊʁts/"),
    ("/toːɐ̯/", "tˈoːɾ", "/toːr/"),
    ("/ˈeːɐ̯də/", "/ˈeːʁdə/", "ˈeːɾdə"),
    ("/ˈandəʁə/", "ˈandɜɾə"),
    ("/ˈʃpaːni̯ɐ/", "ʃpˈɑːniɜ"),
    ("/ˈʃãːs(ə)/", "ʃˈɑ̃sə"),
    ("/haʊ̯s/", "hˈaʊs", "/ˈhaus/"),
    ("(en)dʒˈɒb(de)", "/dʒɒb/"),
]

DIFFERENT_RHYME = [
    ("/ʃtaːt/", "/ʃtat/"),      # Staat / Stadt
    ("/ˈbeːtn̩/", "/ˈbɛtn̩/"),   # beten / Betten
    ("/haʊ̯t/", "/hɔʏ̯t/"),      # Haut / heut
    ("/ˈbɪtə/", "/ˈbɪtɐ/"),     # bitte / bitter
    ("/vaɪ̯t/", "/vaɪ̯n/"),
]


@pytest.mark.parametrize("variants", SAME_RHYME, ids=lambda v: v[0])
def test_variants_share_one_rhyme_part(variants):
    assert len({extract_rhyme_part(ipa, "de") for ipa in variants}) == 1


@pytest.mark.parametrize("a,b", DIFFERENT_RHYME)
def test_different_sounds_stay_apart(a, b):
    assert extract_rhyme_part(a, "de") != extract_rhyme_part(b, "de")


@pytest.mark.parametrize("ipa", [ipa for group in SAME_RHYME for ipa in group])
def test_normalising_twice_changes_nothing(ipa):
    once = extract_rhyme_part(ipa, "de")
    assert normalize_rhyme_ipa(once, "de") == once


def test_english_is_left_alone():
    assert extract_rhyme_part("/ˈfɑːðə(ɹ)/", "en") == "ɑːðə(ɹ)"


def test_first_of_several_transcriptions():
    assert clean_ipa("/ˈlɔʏ̯tə/ [ˈlɔe̠tʰə]") == "ˈlɔʏ̯tə"
    assert clean_ipa("/ˈa/ ~ /ˈb/") == "ˈa"
    assert clean_ipa("/ˈhaʊ̯s/") == "ˈhaʊ̯s"


def test_espeak_gets_words_not_options(monkeypatch):
    calls = []

    def fake_run(args, **_):
        calls.append(args)
        return type("Result", (), {"stdout": "x"})()

    monkeypatch.setattr(phonetics, "ESPEAK_AVAILABLE", True)
    monkeypatch.setattr(phonetics.subprocess, "run", fake_run)
    phonetics.call_espeak.cache_clear()
    phonetics.call_espeak("--version", "de")
    phonetics.call_espeak.cache_clear()
    assert calls[0][-2:] == ["--", "--version"]


@pytest.mark.parametrize("word, ipa, count", [
    ("Hier", "/hiːɐ/", 1),
    ("durch", "dˈʊɐç", 1),
    ("wurden", "vˈʊɐdən", 2),
    ("Mehrheit", "/ˈmeːɐhaɪt/", 2),
    ("verlegen", "/fɛɐˈleːɡən/", 3),
    ("höher", "/ˈhøːɐ/", 2),
    ("früher", "frˈyːɜ", 2),
    ("Fernseher", "/ˈfɛʁnzeːɐ/", 3),
    ("Feier", "/ˈfa̯ɪɐ/", 2),
    ("Zweier", "[ˈtsvaiɐ]", 2),
    ("Feuerwehr", "/ˈfɔʏɐˌveːɐ/", 3),
    ("Bodenseer", "[ˈboːdn̩ˌzeːɐ]", 4),
    ("Danaer", "/ˈdaːnaɐ/", 3),
])
def test_german_r_is_not_a_syllable(word, ipa, count):
    assert extract_stress_pattern(ipa, word, "de")[1] == count


@pytest.mark.parametrize("word,ipa,expected", [
    ("größte", "ɡɾˈœstə", "ɡɾˈøːstə"),
    ("Fußboden", "fˈʊsboːdən", "fˈuːsboːdən"),
    ("spaßig", "ʃpˈɑsɪç", "ʃpˈaːsɪç"),
    ("Straßenbild", "ʃtɾˈɑsənbˌɪlt", "ʃtɾˈaːsənbˌɪlt"),
    ("Größe", "ɡɾˈøːsə", "ɡɾˈøːsə"),
    ("tröstet", "tɾˈœstət", "tɾˈøːstət"),
    ("hustet", "hˈʊstət", "hˈuːstət"),
    ("Schuster", "ʃˈuːstɜ", "ʃˈuːstɜ"),
    ("Pusteln", "pˈʊstəln", "pˈʊstəln"),
    ("nichtrostend", "nˈɪçtrɔstənt", "nˈɪçtrɔstənt"),
    ("flüstert", "flˈʏstɜt", "flˈʏstɜt"),
    # short in names and old spellings
    ("Meßkirch", "ˈmɛsˌkɪʁç", "ˈmɛsˌkɪʁç"),
    ("Roßbach", "rˈɔsbax", "rˈɔsbax"),
    ("Gebirgspaß", "ɡəbˈɪɾksˌpas", "ɡəbˈɪɾksˌpas"),
    ("Rußland", "ˈʁʊslant", "ˈʁʊslant"),
])
def test_long_vowel_before_eszett(word, ipa, expected):
    assert correct_ipa(ipa, word, "de") == expected
