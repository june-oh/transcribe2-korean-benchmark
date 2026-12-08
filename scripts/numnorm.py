"""Number-aware CER: a written number matches any of its Korean readings.

"30" in one string and "삼십" in the other count as the same. Only digits and % are
covered. The reference length stays that of the written form, so scores with and
without this rule share a denominator.
"""
import re
import unicodedata

from textnorm import LATIN_PAREN, basic

NUMBER = re.compile(r"(\d+(?:\.\d+)?%?)")
DIGITS = "영일이삼사오육칠팔구"
ONES = ["", "하나", "둘", "셋", "넷", "다섯", "여섯", "일곱", "여덟", "아홉"]
ONES_BEFORE_COUNTER = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"]
TENS = ["", "열", "스물", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔"]


def sino(n):
    if n == 0:
        return "영"
    out = ""
    for unit, name in [(10**12, "조"), (10**8, "억"), (10**4, "만"), (1, "")]:
        group, n = divmod(n, unit)
        if not group:
            continue
        part = ""
        for place, mark in [(1000, "천"), (100, "백"), (10, "십"), (1, "")]:
            d, group = divmod(group, place)
            if d:
                part += ("" if d == 1 and mark else DIGITS[d]) + mark
        if name == "만" and part == "일":
            part = ""
        out += part + name
    return out


def native(n):
    """Native Korean forms for 1-99."""
    if not 0 < n < 100:
        return []
    ten, one = divmod(n, 10)
    forms = [TENS[ten] + ONES[one], TENS[ten] + ONES_BEFORE_COUNTER[one]]
    if n == 20:
        forms.append("스무")
    return forms


def readings(token):
    """Every way the written number may appear, the written form first."""
    percent = token.endswith("%")
    body = token.rstrip("%")
    if "." in body:
        whole, frac = body.split(".")
        forms = [sino(int(whole)) + "점" + "".join(DIGITS[int(d)] for d in frac),
                 whole + "점" + frac]
    else:
        n = int(body)
        forms = [sino(n), *native(n), "".join(DIGITS[int(d)] for d in body)]
        forms += {6: ["유"], 10: ["시"]}.get(n, [])  # 유월, 시월
        if n == 0:
            forms.append("공")
    forms = [body, *forms]
    if percent:
        forms = [f + p for f in forms for p in ("%", "퍼센트", "프로")]
    return list(dict.fromkeys(forms))


def segments(text):
    """Split into alternatives per segment: plain text has one, a number has several."""
    text = basic(LATIN_PAREN.sub(" ", unicodedata.normalize("NFKC", text)))
    out = []
    for i, part in enumerate(NUMBER.split(text)):
        if i % 2:
            out.append(readings(part))
        elif part.replace(" ", ""):
            out.append([part.replace(" ", "")])
    return out


def lattice_distance(segs, other):
    """Smallest edit distance between `other` and any path through `segs`."""
    row = list(range(len(other) + 1))
    for alternatives in segs:
        results = []
        for alt in alternatives:
            cur = row
            for ch in alt:
                new = [cur[0] + 1]
                for j, o in enumerate(other, 1):
                    new.append(min(cur[j] + 1, new[j - 1] + 1, cur[j - 1] + (ch != o)))
                cur = new
            results.append(cur)
        row = [min(values) for values in zip(*results)]
    return row[-1]


def written(segs):
    return "".join(s[0] for s in segs)


def errors(ref, hyp):
    """Character errors when number notation is ignored. Either side may hold the digits."""
    r, h = segments(ref), segments(hyp)
    return min(lattice_distance(r, written(h)), lattice_distance(h, written(r)))
