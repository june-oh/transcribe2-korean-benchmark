from textnorm import basic, noparen, nospace, respace, score


def test_basic_strips_punctuation_keeps_decimals():
    assert basic('"수렁" 상태, 1,000명은 3.5%.') == "수렁 상태 1000명은 3.5%"


def test_nospace():
    assert nospace("감사 합니다.") == "감사합니다"


def test_noparen_only_drops_latin_glosses():
    assert noparen("비슈케크(Bishkek)의 (약 3명)") == "비슈케크의약3명"


def test_swer_ignores_spacing_only_differences():
    assert respace("수면 기간 동안", "수면기간 동안") == "수면 기간 동안"
    assert score("swer", "basic", "수면 기간 동안", "수면기간 동안")["sub"] == 0
    assert score("wer", "basic", "수면 기간 동안", "수면기간 동안")["hits"] == 1


def test_swer_keeps_real_errors():
    c = score("swer", "basic", "학교에 갔다", "학교를갔다")
    assert (c["sub"], c["del"], c["ins"]) == (1, 0, 0)


def test_cer_counts():
    c = score("cer", "nospace", "학교에 갔다", "학교 갔다")
    assert (c["n_ref"], c["del"], c["sub"], c["ins"]) == (5, 1, 0, 0)
