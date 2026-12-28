from near_rhymes import MIN_SIMILARITY, near_variants


def test_swaps_work_in_both_directions():
    assert "ɪk" in near_variants("ʏk", "de", "de")
    assert "ʏk" in near_variants("ɪk", "de", "de")


def test_the_rhyme_itself_is_not_a_near_rhyme():
    assert "aɪt" not in near_variants("aɪt", "de", "de")


def test_nasal_vowel_spellings():
    assert "ãʃə" in near_variants("aŋʒə", "de", "de")


def test_unstressed_n_and_m_are_not_swapped():
    assert "iːbəm" not in near_variants("iːbən", "de", "de")


def test_other_language_uses_its_own_notation():
    assert "eɪ" in near_variants("eː", "de", "en")
    assert "eː" in near_variants("eɪ", "en", "de")


def test_similarity_and_size_stay_bounded():
    variants = near_variants("aːtənʃˌʊtsɐklˌɛːrʊŋ", "de", "de")
    assert len(variants) <= 400
    assert all(MIN_SIMILARITY <= v < 1 for v in variants.values())
