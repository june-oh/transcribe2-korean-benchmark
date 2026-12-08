"""Text normalisation and alignment used by every score."""
import re
import unicodedata

from rapidfuzz.distance import Levenshtein
from transformers.models.whisper.english_normalizer import BasicTextNormalizer

LATIN_PAREN = re.compile(r"\(\s*[^()]*[A-Za-z][^()]*\)")


def orth(text):
    return " ".join(unicodedata.normalize("NFKC", text).split())


def basic(text):
    text = orth(text).lower()
    text = re.sub(r"(?<=\d),(?=\d{3})", "", text)
    out = []
    for i, ch in enumerate(text):
        if unicodedata.category(ch)[0] in "PS":
            decimal = ch == "." and 0 < i < len(text) - 1 and text[i - 1].isdigit() and text[i + 1].isdigit()
            out.append(ch if decimal or ch == "%" else " ")
        else:
            out.append(ch)
    return " ".join("".join(out).split())


def nospace(text):
    return basic(text).replace(" ", "")


def noparen(text):
    return nospace(LATIN_PAREN.sub(" ", unicodedata.normalize("NFKC", text)))


def jamo(text):
    return unicodedata.normalize("NFD", nospace(text))


_basic_normalizer = BasicTextNormalizer()


def whisper(text):
    """Whisper's BasicTextNormalizer (lowercases, drops bracketed text), then spaces removed."""
    return _basic_normalizer(text).replace(" ", "")

NORMS = {"orth": orth, "basic": basic, "nospace": nospace, "noparen": noparen, "whisper": whisper}


def respace(ref, hyp):
    """sWER: where hypothesis characters align to the reference, adopt the reference spacing."""
    def split(s):
        chars, boundary = [], set()
        for word in s.split():
            boundary.add(len(chars))
            chars.extend(word)
        return "".join(chars), boundary

    r, rb = split(ref)
    h, hb = split(hyp)
    match = {}
    for op in Levenshtein.opcodes(r, h):
        if op.tag in ("equal", "replace"):  # substituted characters keep their position
            for k in range(op.src_end - op.src_start):
                match[op.dest_start + k] = op.src_start + k
    out = []
    for j, ch in enumerate(h):
        if j:
            i, prev = match.get(j), match.get(j - 1)
            space = (i in rb) if i is not None and prev == i - 1 else (j in hb)
            if space:
                out.append(" ")
        out.append(ch)
    return "".join(out)


def counts(ref_units, hyp_units):
    ops = Levenshtein.editops(ref_units, hyp_units)
    sub = sum(o.tag == "replace" for o in ops)
    dele = sum(o.tag == "delete" for o in ops)
    ins = sum(o.tag == "insert" for o in ops)
    return {"n_ref": len(ref_units), "hits": len(ref_units) - sub - dele, "sub": sub, "del": dele, "ins": ins}


def score(metric, norm, ref, hyp):
    if metric == "jer":
        return counts(jamo(ref), jamo(hyp))
    f = NORMS[norm]
    r, h = f(ref), f(hyp)
    if metric == "cer":
        return counts(r, h)
    if metric == "swer":
        h = respace(r, h)
    return counts(r.split(), h.split())


# (metric, norm) pairs written to the score files
PAIRS = [("cer", "orth"), ("cer", "basic"), ("cer", "nospace"), ("cer", "noparen"), ("cer", "whisper"),
         ("wer", "orth"), ("wer", "basic"), ("swer", "basic"), ("jer", "nospace")]
