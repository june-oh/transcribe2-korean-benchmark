import pytest

from numnorm import errors, marks, readings, sino


@pytest.mark.parametrize("n,expected", [
    (0, "영"), (10, "십"), (19, "십구"), (150, "백오십"), (1000, "천"), (1967, "천구백육십칠"),
    (10000, "만"), (150000, "십오만"), (100000000, "일억"),
])
def test_sino(n, expected):
    assert sino(n) == expected


@pytest.mark.parametrize("ref,hyp", [
    ("오후 30분까지", "오후 삼십 분까지"),
    ("19명이", "열아홉 명이"),
    ("11시 35분", "열한 시 삼십오 분"),
    ("1940년 8월 15일", "천구백사십년 팔월 십오일"),
    ("6월과 10월", "유월과 시월"),
    ("100% 확실", "백 프로 확실"),
    ("한 마리", "한 마리"),
    ("일 번", "1번"),
])
def test_notation_only_differences_vanish(ref, hyp):
    assert errors(ref, hyp) == 0


def test_wrong_number_is_still_an_error():
    assert errors("30명", "사십명") > 0
    assert errors("30명", "13명") > 0


def test_non_number_errors_are_kept():
    assert errors("학교에 30명", "학교를 삼십명") == 1


def test_written_form_is_always_a_reading():
    assert readings("3.5")[0] == "3.5"


def _marked(ref, hyp, numbers):
    bad, gaps = marks(ref, hyp, numbers)
    return "".join(hyp[i] for i in bad), len(gaps)


def test_marks_separate_notation_from_errors():
    ref, hyp = "오후 11시 35분까지 불을 껐다.", "오후 열한 시 삼십 오분까지 불을 컸다"
    assert _marked(ref, hyp, True) == ("컸", 0)
    assert "열한" in _marked(ref, hyp, False)[0]


def test_marks_when_only_the_output_has_digits():
    assert _marked("일 번 문제", "1번 문제", True) == ("", 0)


def test_marks_report_missing_text_and_skip_latin_gloss():
    assert _marked("기구(SWAPO)도 왔다", "기구 (SWAPO)도 왔다", True) == ("", 0)
    assert _marked("학교에 갔다", "학교 갔다", True) == ("", 1)
