"""
near_rhymes.py — which rhyme parts are "unrein" but close to a given one.

Every sound can be swapped for the sounds it is commonly rhymed with (Blick /
Glück, Freude / Weide, Rad / Rat). near_variants() lists the resulting rhyme parts, so
the database can look them up by equality on its rhyme_part index.
"""

from __future__ import annotations

import re

# (sound, sound, similarity). Each pair works in both directions.
_PAIRS: tuple[tuple[str, str, float], ...] = (
    # rounded / unrounded: the classic impure rhyme
    ("ɪ", "ʏ", 0.92), ("iː", "yː", 0.92), ("ɛ", "œ", 0.92), ("eː", "øː", 0.92),
    ("aɪ", "ɔʏ", 0.90),
    # open / closed e
    ("ɛː", "eː", 0.95), ("ɛː", "øː", 0.85),
    # voiced / voiceless
    ("d", "t", 0.85), ("b", "p", 0.85), ("ɡ", "k", 0.85),
    ("z", "s", 0.88), ("v", "f", 0.85), ("ʒ", "ʃ", 0.88), ("dʒ", "tʃ", 0.88),
    # neighbours
    ("ç", "ʃ", 0.85), ("ts", "s", 0.78), ("tʃ", "ʃ", 0.78),
    ("m", "n", 0.80), ("ŋ", "n", 0.78), ("ŋ", "m", 0.75),
    # nasal vowels and their German pronunciation
    ("ã", "aŋ", 0.90), ("õ", "ɔŋ", 0.90), ("ɛ̃", "ɛŋ", 0.90),
    # long / short
    ("aː", "a", 0.72), ("oː", "ɔ", 0.72), ("uː", "ʊ", 0.75), ("iː", "ɪ", 0.75),
    ("eː", "ɛ", 0.70), ("ɛː", "ɛ", 0.78), ("yː", "ʏ", 0.75), ("øː", "œ", 0.75),
    # English
    ("θ", "f", 0.85), ("ð", "v", 0.85), ("ɑː", "ɒ", 0.78), ("ɔː", "ɒ", 0.78),
    ("ʌ", "a", 0.78), ("eɪ", "ɛ", 0.72),
)

# The same sound as the two languages write it: (German, English).
_DE_EN: tuple[tuple[str, str], ...] = (
    ("eː", "eɪ"), ("oː", "əʊ"), ("ɔʏ", "ɔɪ"), ("aː", "ɑː"), ("ɔ", "ɒ"),
    ("ɐ", "ə"), ("r", "ɹ"),
)
_CROSS_SIMILARITY = 0.97

_SWAPS: dict[str, dict[str, float]] = {}
for _a, _b, _similarity in _PAIRS:
    _SWAPS.setdefault(_a, {})[_b] = _similarity
    _SWAPS.setdefault(_b, {})[_a] = _similarity

_SOUNDS = sorted(
    {s for s in _SWAPS if len(s) > 1} | {s for pair in _DE_EN for s in pair if len(s) > 1}
    | {"aʊ", "ɜː", "œː"},
    key=len, reverse=True,
)
_TOKEN = re.compile("|".join(map(re.escape, _SOUNDS)) + "|.", re.DOTALL)

MIN_SIMILARITY = 0.68   # two good swaps, or one weaker one
_MAX_VARIANTS = 400


def near_variants(rhyme_part: str, source: str, target: str) -> dict[str, float]:
    """
    Map every close rhyme part, written the way *target* is stored, to its
    similarity in (0, 1). *rhyme_part* itself is not included.
    """
    respell: dict[str, str] = {}
    if source != target:
        respell = dict(_DE_EN) if source == "de" else {en: de for de, en in _DE_EN}

    variants: dict[str, float] = {"": 1.0}
    previous = ""
    for sound in _TOKEN.findall(rhyme_part):
        choices = {sound: 1.0}
        # "lieben" and "liebem" differ in grammar, not in an interesting sound.
        if previous != "ə":
            choices.update(_SWAPS.get(sound, {}))
        previous = sound
        spelled: dict[str, float] = {}
        for choice, similarity in choices.items():
            other = "".join(respell.get(s, s) for s in _TOKEN.findall(choice))
            factor = similarity * (_CROSS_SIMILARITY if other != choice else 1.0)
            spelled[other] = max(spelled.get(other, 0.0), factor)
        grown: dict[str, float] = {}
        for start, similarity in variants.items():
            for choice, factor in spelled.items():
                if similarity * factor >= MIN_SIMILARITY:
                    part = start + choice
                    grown[part] = max(grown.get(part, 0.0), similarity * factor)
        if len(grown) > _MAX_VARIANTS:
            grown = dict(sorted(grown.items(), key=lambda v: -v[1])[:_MAX_VARIANTS])
        variants = grown
    # "ʒə" after a nasal vowel is written both ways: "Orange" aŋʒə, "Revanche" ãʃə
    for part, similarity in list(variants.items()):
        for long, short in (("aŋ", "ã"), ("ɔŋ", "õ"), ("ɛŋ", "ɛ̃")):
            if long in part and similarity * 0.9 >= MIN_SIMILARITY:
                variants.setdefault(part.replace(long, short), similarity * 0.9)
    variants.pop(rhyme_part, None)
    return variants
