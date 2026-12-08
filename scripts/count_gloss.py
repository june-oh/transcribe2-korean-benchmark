"""Count the parentheses in the FLEURS ko references and what each model wrote at those places."""
import csv
import json
import re
import unicodedata
from pathlib import Path

import numnorm
from textnorm import counts, nospace

ROOT = Path(__file__).resolve().parents[1]
MODELS = ["cohere2b", "nano", "whisper_v3", "whisper_turbo"]
PAREN = re.compile(r"\(([^()]*)\)")
letters = lambda s: re.sub(r"[^0-9a-z가-힣]", "", unicodedata.normalize("NFKC", s).lower())


def main():
    with open(ROOT / "results/compare.csv", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    items = []
    for r in rows:
        for m in PAREN.finditer(unicodedata.normalize("NFKC", r["text"])):
            inside = m.group(1)
            kind = "latin" if re.search("[A-Za-z]", inside) else "other"
            items.append({"utt_id": r["utt_id"], "sentence_id": r["sentence_id"], "inside": inside, "kind": kind,
                          **{k: int(bool(letters(inside)) and letters(inside) in letters(r[f"pred_{k}"]))
                             for k in MODELS}})
    ref_chars = sum(len(letters(r["text"])) for r in rows)
    out = {"n_utts": len(rows), "ref_chars": ref_chars}
    for kind in ["latin", "other"]:
        sub = [i for i in items if i["kind"] == kind]
        out[kind] = {
            "n_parens": len(sub), "n_utts": len({i["utt_id"] for i in sub}),
            "n_sentences": len({i["sentence_id"] for i in sub}),
            "chars": sum(len(letters(i["inside"])) for i in sub),
            "written_by": {m: sum(i[m] for i in sub) for m in MODELS},
            "written_by_any": sum(any(i[m] for m in MODELS) for i in sub),
        }
    # CER against a reference that keeps what was read aloud and drops what no model heard
    read = {(i["utt_id"], i["inside"]) for i in items if any(i[m] for m in MODELS)}
    unread = [i for i in items if (i["utt_id"], i["inside"]) not in read]
    out["read_aloud"] = {"n": len(items) - len(unread), "unread": len(unread),
                         "unread_chars": sum(len(letters(i["inside"])) for i in unread),
                         "split_between_models": sum(0 < sum(i[m] for m in MODELS) < len(MODELS) for i in items)}
    plain_hyp = lambda s: unicodedata.normalize("NFKC", s).replace("(", " ").replace(")", " ")
    fixed = [(PAREN.sub(lambda m, u=r["utt_id"]: f" {m.group(1)} " if (u, m.group(1)) in read else " ",
                        unicodedata.normalize("NFKC", r["text"])), r) for r in rows]
    out["cer_read_aloud"], out["cer_read_aloud_numnorm"] = {}, {}
    for m in MODELS:
        pairs = [(ref, plain_hyp(r[f"pred_{m}"])) for ref, r in fixed]
        length = sum(len(nospace(ref)) for ref, _ in pairs)
        scored = [counts(nospace(ref), nospace(hyp)) for ref, hyp in pairs]
        out["cer_read_aloud"][m] = sum(c["sub"] + c["del"] + c["ins"] for c in scored) / length
        out["cer_read_aloud_numnorm"][m] = sum(numnorm.errors(ref, hyp) for ref, hyp in pairs) / length
    print(out["read_aloud"])
    for key in ["cer_read_aloud", "cer_read_aloud_numnorm"]:
        print(key, {m: round(v * 100, 2) for m, v in out[key].items()})
    out["items"] = items
    (ROOT / "results/gloss_count.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print({k: v for k, v in out.items() if k != "items"})
    seen = set()
    for i in items:
        key = (i["kind"], i["inside"])
        if key in seen:
            continue
        seen.add(key)
        print(i["kind"], f"({i['inside']})", "".join(str(i[m]) for m in MODELS))


if __name__ == "__main__":
    main()
