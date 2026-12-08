"""Rescore the gpu_b1 outputs with the third-party kocer package and compare with our numbers.

Run with a separate environment: uv venv cache/kocer-venv && uv pip install --python cache/kocer-venv kocer==0.5.3 rapidfuzz numpy
"""
import csv
import json
import re
import unicodedata
from pathlib import Path

import kocer

ROOT = Path(__file__).resolve().parents[1]
MODELS = ["cohere2b", "nano", "whisper_v3", "whisper_turbo"]
LATIN_PAREN = re.compile(r"\(\s*[^()]*[A-Za-z][^()]*\)")


def drop_gloss(text):
    return LATIN_PAREN.sub(" ", unicodedata.normalize("NFKC", text))


def main():
    with open(ROOT / "results/compare.csv", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    refs = [r["text"] for r in rows]
    # name -> (reference/output transform, kocer options)
    setups = {
        "kocer_default": (lambda s: s, {}),
        "kocer_noparen": (drop_gloss, {}),
        "kocer_noparen_noletters": (drop_gloss, {"letters": False}),
    }
    out = {"version": kocer.__version__, "summary": {}, "agreement": {}, "pairs": {}}
    per_utt = []
    for name, (transform, options) in setups.items():
        for m in MODELS:
            results = [kocer.measure(transform(r["text"]).lower(), transform(r[f"pred_{m}"]).lower(), **options)
                       for r in rows]
            out["summary"].setdefault(name, {})[m] = sum(x.errors for x in results) / sum(x.ref_len for x in results)
            per_utt += [{"utt_id": r["utt_id"], "model": m, "setup": name, "errors": x.errors, "ref_len": x.ref_len}
                        for r, x in zip(rows, results)]
            if name == "kocer_noparen_noletters":
                # same scope as our number rule: does each utterance get the same error count?
                ours = [round(float(r[f"cer_numnorm_{m}"]) * len(re.sub(r"[^\w%]|_", "", drop_gloss(r["text"]))))
                        for r in rows]
                differ = [(r, a, x.errors) for r, a, x in zip(rows, ours, results) if a != x.errors]
                out["agreement"][m] = {
                    "n_utts": len(rows), "n_differ": len(differ),
                    "ours_total": sum(ours), "kocer_total": sum(x.errors for x in results),
                    "examples": [{"ref": r["text"], "hyp": r[f"pred_{m}"], "ours": a, "kocer": b}
                                 for r, a, b in differ[:6]],
                }
        lowered = {m: [transform(r[f"pred_{m}"]).lower() for r in rows] for m in MODELS}
        comparison = kocer.compare([transform(t).lower() for t in refs], lowered, n_boot=10000, seed=42, **options)
        out["pairs"][name] = str(comparison)

    (ROOT / "results/kocer.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    with open(ROOT / "results/kocer_utterance.csv", "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(per_utt[0]))
        writer.writeheader()
        writer.writerows(per_utt)
    for name, values in out["summary"].items():
        print(f"{name:26s}", {m: round(v * 100, 2) for m, v in values.items()})
    for m, a in out["agreement"].items():
        print(m, "differ", a["n_differ"], "ours", a["ours_total"], "kocer", a["kocer_total"])


if __name__ == "__main__":
    main()
