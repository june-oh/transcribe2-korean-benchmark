"""Builds docs/data.json, docs/audio/*.mp3 and the downloadable result files."""
import csv
import hashlib
import json
import re
import shutil
import subprocess

import numnorm
from common import AUDIO_DIR, MODELS, RAW, ROOT, load_rows

DOCS = ROOT / "docs"
REPORTED = {"cohere2b": 2.28, "nano": 2.67, "whisper_v3": 2.69, "whisper_turbo": 2.68}  # model card, FLEURS ko


def highlight(ref, hyp):
    """[real errors, number-notation-only differences, places with missing text]"""
    raw, _ = numnorm.marks(ref, hyp, numbers=False)
    bad, gaps = numnorm.marks(ref, hyp, numbers=True)
    return [bad, sorted(set(raw) - set(bad)), gaps]


def stamp_assets():
    """Put a content hash on script and style links so a phone does not keep running an old file."""
    page = DOCS / "index.html"
    html = page.read_bytes().decode("utf-8")
    for name in ["style.css", "ui.css", "app.js", "ui.js"]:
        # splitlines makes the hash the same whether git checked the file out with CRLF or LF
        digest = hashlib.sha256(b"\n".join((DOCS / name).read_bytes().splitlines())).hexdigest()[:8]
        html = re.sub(rf'((?:href|src)="){re.escape(name)}(\?v=\w+)?"', rf'\g<1>{name}?v={digest}"', html)
    page.write_bytes(html.encode("utf-8"))


def main():
    stats = json.loads((ROOT / "results/stats.json").read_text(encoding="utf-8"))
    with open(ROOT / "results/compare.csv", encoding="utf-8-sig", newline="") as f:
        compare = list(csv.DictReader(f))
    utts = [{
        "id": r["utt_id"], "sid": int(r["sentence_id"]), "dur": float(r["duration"]), "ref": r["text"], "type": r["error_type"], "spread": float(r["cer_spread"]),
        "pred": {m: r[f"pred_{m}"] for m in MODELS}, "cer": {m: float(r[f"cer_{m}"]) for m in MODELS},
        "num": {m: float(r[f"cer_numnorm_{m}"]) for m in MODELS},
        "marks": {m: highlight(r["text"], r[f"pred_{m}"]) for m in MODELS},
    } for r in compare]
    digit_refs = [r for r in compare if re.search(r"\d", r["text"])]
    style = {m: {
        "punct": sum(r[f"pred_{m}"].rstrip().endswith((".", "?", "!")) for r in compare),
        "comma": sum("," in re.sub(r"(?<=\d),(?=\d)", "", r[f"pred_{m}"]) for r in compare),
        "digits": sum(bool(re.search(r"\d", r[f"pred_{m}"])) for r in digit_refs),
    } for m in MODELS}
    kocer = json.loads((ROOT / "results/kocer.json").read_text(encoding="utf-8"))
    gloss = json.loads((ROOT / "results/gloss_count.json").read_text(encoding="utf-8"))
    chunks = json.loads((ROOT / "results/chunks.json").read_text(encoding="utf-8"))
    chunks.pop("whisper_segments", None)
    data = {
        "chunks": chunks,
        "style": style,
        "summary": {row["model"]: row for row in stats["summary"]},
        "ranks": stats["ranks"],
        "extra": {
            "kocer": kocer["summary"]["kocer_noparen"],
            "kocer_default": kocer["summary"]["kocer_default"],
            "read_aloud": gloss["cer_read_aloud"],
        },
        "ci": stats["ci"], "pairs": stats["pairs"], "categories": stats["categories"],
        "reported": REPORTED, "utts": utts,
    }
    DOCS.mkdir(exist_ok=True)
    (DOCS / "data.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (DOCS / ".nojekyll").write_text("")

    audio = DOCS / "audio"
    audio.mkdir(exist_ok=True)
    for row in load_rows():
        target = audio / f"{row['utt_id']}.mp3"
        if not target.exists():
            subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(AUDIO_DIR / f"{row['utt_id']}.wav"),
                            "-ac", "1", "-b:a", "40k", str(target)], check=True)

    files = DOCS / "files"
    files.mkdir(exist_ok=True)
    for name in ["summary.csv", "compare.csv", "scores_utterance.csv", "errors.csv"]:
        shutil.copy(ROOT / "results" / name, files / name)
    with open(files / "predictions.jsonl", "w", encoding="utf-8") as out:
        for d in sorted(RAW.iterdir()):
            out.write((d / "predictions.jsonl").read_text(encoding="utf-8"))
    runs = [json.loads((d / "run.json").read_text(encoding="utf-8")) for d in sorted(RAW.iterdir())]
    (files / "runs.json").write_text(json.dumps(runs, ensure_ascii=False, indent=1), encoding="utf-8")
    for name in ["features.json", "chunks.json", "kocer.json", "kocer_utterance.csv", "gloss_count.json"]:
        shutil.copy(ROOT / "results" / name, files / name)
    stamp_assets()
    print("utterances", len(utts), "runs", len(runs))


if __name__ == "__main__":
    main()
