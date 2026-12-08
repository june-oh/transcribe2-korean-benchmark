"""Turns raw predictions into scores_utterance.csv, summary.csv, compare.csv, errors.csv and stats.json."""
import collections
import csv
import json
import re
import unicodedata
import zlib

import numpy as np
from kiwipiepy import Kiwi
from rapidfuzz.distance import Levenshtein

import numnorm
from common import MODELS, RAW, ROOT, load_rows
from textnorm import LATIN_PAREN, NORMS, PAIRS, nospace, score

OUT = ROOT / "results"
CATEGORIES = ["gloss", "number", "latin", "particle", "word"]
NUMNORM = ("cer", "numnorm")  # noparen, with number notation ignored


def read_run(model, condition):
    d = RAW / f"{model}__{condition}"
    if not (d / "run.json").exists():
        return None, None
    run = json.loads((d / "run.json").read_text(encoding="utf-8"))
    lines = (d / "predictions.jsonl").read_text(encoding="utf-8").splitlines()
    preds = [json.loads(line) for line in lines]
    return run, {p["utt_id"]: p for p in preds}


def compression_ratio(text):
    data = text.encode("utf-8")
    return len(data) / len(zlib.compress(data)) if data else 0.0


def micro(counts_list):
    errors = sum(c["sub"] + c["del"] + c["ins"] for c in counts_list)
    return errors / sum(c["n_ref"] for c in counts_list)


def write_csv(path, rows):
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)


# ---------- error categories ----------
kiwi = Kiwi()


def tags_per_char(text):
    """POS tag of the morpheme covering each character of nospace(text)."""
    tags = [""] * len(text)
    for tok in kiwi.tokenize(text):
        for i in range(tok.start, tok.start + tok.len):
            if i < len(tags):
                tags[i] = tok.tag
    out = []
    for i, ch in enumerate(text):
        out.extend([tags[i]] * len(nospace(ch)))
    return out


def gloss_mask(ref):
    """True for nospace characters that sit inside a Latin gloss like (Bishkek)."""
    ref = unicodedata.normalize("NFKC", ref)
    inside = set()
    for m in LATIN_PAREN.finditer(ref):
        inside.update(range(m.start(), m.end()))
    out = []
    for i, ch in enumerate(ref):
        out.extend([i in inside] * len(nospace(ch)))
    return out


def classify(ref, hyp):
    """One category per character error. Returns a list of (category, ref_piece, hyp_piece, n)."""
    ref_n, hyp_n = nospace(ref), nospace(hyp)
    tags = tags_per_char(unicodedata.normalize("NFKC", ref))
    gloss = gloss_mask(ref)
    if len(tags) != len(ref_n):
        tags = (tags + [""] * len(ref_n))[: len(ref_n)]
    if len(gloss) != len(ref_n):
        gloss = (gloss + [False] * len(ref_n))[: len(ref_n)]

    blocks = []
    for op in Levenshtein.opcodes(ref_n, hyp_n):
        if op.tag == "equal":
            continue
        cur = [op.src_start, op.src_end, op.dest_start, op.dest_end]
        if blocks and cur[0] - blocks[-1][1] <= 1 and cur[2] - blocks[-1][3] <= 1:
            blocks[-1][1], blocks[-1][3] = cur[1], cur[3]
        else:
            blocks.append(cur)

    found = []
    for i1, i2, j1, j2 in blocks:
        r, h = ref_n[i1:i2], hyp_n[j1:j2]
        n = Levenshtein.distance(r, h)
        # one character of context so "3" next to "세" is seen as a number-form difference
        context = ref_n[max(0, i1 - 1): i2 + 1] + hyp_n[max(0, j1 - 1): j2 + 1]
        span = range(i1, i2) if i2 > i1 else range(max(0, i1 - 1), min(len(ref_n), i1 + 1))
        if any(gloss[i] for i in span):
            cat = "gloss"
        elif re.search(r"\d", r + h) or (re.search(r"\d", context) and n <= 3):
            cat = "number"
        elif re.search(r"[a-z]", r + h):
            cat = "latin"
        elif span and all(tags[i][:1] in ("J", "E") for i in span):
            cat = "particle"
        else:
            cat = "word"
        found.append((cat, r, h, n))
    return found


def main():
    rows = load_rows()
    long_rows, utter_rows, error_rows = {}, [], []
    per_model, runs, preds_all = {}, {}, {}
    for model in MODELS:
        run, preds = read_run(model, "gpu_b1")
        assert run and len(preds) == len(rows), model
        runs[model], preds_all[model] = run, preds
        scores = collections.defaultdict(list)
        for r in rows:
            p = preds[r["utt_id"]]
            hyp, ref = p["pred_text"], r["text"]
            flags = {"has_digit": int(bool(re.search(r"\d", ref))),
                     "has_latin": int(bool(re.search(r"[A-Za-z]", ref))),
                     "has_paren": int(bool(LATIN_PAREN.search(ref)))}
            for metric, norm in PAIRS:
                c = score(metric, norm, ref, hyp)
                scores[(metric, norm)].append(c)
                errors = c["sub"] + c["del"] + c["ins"]
                utter_rows.append({
                    "run_id": run["run_id"], "model": model, "utt_id": r["utt_id"],
                    "sentence_id": r["sentence_id"], "norm": norm, "metric": metric, **c,
                    "error_rate": round(errors / max(c["n_ref"], 1), 5), "exact_match": int(errors == 0),
                    "len_ratio": round(len(nospace(hyp)) / max(len(nospace(ref)), 1), 4),
                    "compression_ratio": round(compression_ratio(hyp), 3), **flags})
            n_ref = len(NORMS["noparen"](ref))
            errors = numnorm.errors(ref, hyp)
            scores[NUMNORM].append({"n_ref": n_ref, "sub": errors, "del": 0, "ins": 0})
            utter_rows.append({**utter_rows[-1], "norm": "numnorm", "metric": "cer", "n_ref": n_ref,
                               "hits": "", "sub": "", "del": "", "ins": "",
                               "error_rate": round(errors / n_ref, 5), "exact_match": int(errors == 0)})
            for cat, a, b, n in classify(ref, hyp):
                error_rows.append({"model": model, "utt_id": r["utt_id"], "category": cat,
                                   "ref_piece": a, "hyp_piece": b, "n_errors": n})
        per_model[model] = scores
        long_rows[model] = scores

    # ---------- summary ----------
    flags = {r["utt_id"]: r for r in rows}
    summary = []
    for model, s in per_model.items():
        preds = preds_all[model]
        main_c = s[("cer", "noparen")]
        n_ref = sum(c["n_ref"] for c in main_c)
        digit = [c for c, r in zip(main_c, rows) if re.search(r"\d", r["text"])]
        latin = [c for c, r in zip(main_c, rows) if re.search(r"[A-Za-z]", r["text"])]
        plain = [c for c, r in zip(main_c, rows) if not re.search(r"[A-Za-z0-9]", r["text"])]
        extra = {}
        for cond in ["gpu_b16", "gpu_b1_autolang", "gpu_b1_clean", "cpu_b1", "longform_gpu", "longform_cpu"]:
            extra[cond] = read_run(model, cond)

        def get(cond, key):
            run = extra[cond][0]
            return run[key] if run else None

        def changed(cond):
            other = extra[cond][1]
            if not other:
                return None
            return sum(other[u]["pred_text"] != preds[u]["pred_text"] for u in other)

        def cer_of(cond):
            other = extra[cond][1]
            if not other:
                return None
            return micro([score("cer", "noparen", p["text"], p["pred_text"]) for p in other.values()])

        row = {"model": model}
        for metric, norm, name in [("cer", "nospace", "cer_nospace"), ("cer", "basic", "cer_basic"),
                                   ("cer", "noparen", "cer_noparen"), ("cer", "orth", "cer_orth"), ("cer", "whisper", "cer_whisper"),
                                   ("wer", "orth", "wer_orth"), ("wer", "basic", "wer"),
                                   ("swer", "basic", "swer"), ("jer", "nospace", "jer")]:
            row[name] = micro(s[(metric, norm)])
        row["cer_numnorm"] = micro(s[NUMNORM])
        row.update({
            "n_char_errors": sum(c["sub"] + c["del"] + c["ins"] for c in main_c), "n_ref_chars": n_ref,
            "sub_rate": sum(c["sub"] for c in main_c) / n_ref,
            "del_rate": sum(c["del"] for c in main_c) / n_ref,
            "ins_rate": sum(c["ins"] for c in main_c) / n_ref,
            "ser": sum(c["sub"] + c["del"] + c["ins"] > 0 for c in main_c) / len(main_c),
            "cer_digit_subset": micro(digit), "cer_latin_subset": micro(latin), "cer_plain_subset": micro(plain),
            "n_repetition": sum(compression_ratio(p["pred_text"]) > 2.4 for p in preds.values()),
            "n_empty": sum(not p["pred_text"] for p in preds.values()),
            "n_hit_max_tokens": sum(p["hit_max_tokens"] for p in preds.values()),
            "cer_autolang": cer_of("gpu_b1_autolang"), "n_changed_autolang": changed("gpu_b1_autolang"),
            "cer_clean": cer_of("gpu_b1_clean"), "n_changed_clean": changed("gpu_b1_clean"),
            "n_changed_b16": changed("gpu_b16"),
            "rtfx_b1": runs[model]["rtfx"], "rtfx_b16": get("gpu_b16", "rtfx"),
            "latency_p50_s": runs[model]["latency_p50_s"], "latency_p90_s": runs[model]["latency_p90_s"],
            "latency_p99_s": runs[model]["latency_p99_s"],
            "vram_peak_b1_mb": runs[model]["vram_peak_reserved_mb"],
            "vram_peak_b16_mb": get("gpu_b16", "vram_peak_reserved_mb"),
            "wh_per_audio_hour_b1": runs[model]["wh_per_audio_hour"],
            "wh_per_audio_hour_b16": get("gpu_b16", "wh_per_audio_hour"),
            "cpu_rtf": get("cpu_b1", "rtf"), "cpu_rtfx": get("cpu_b1", "rtfx"),
            "ram_peak_cpu_mb": get("cpu_b1", "ram_peak_mb"),
            "cpu_cer_sample50": cer_of("cpu_b1"),
            "long_gpu_s": get("longform_gpu", "infer_s"), "long_cpu_s": get("longform_cpu", "infer_s"),
            "long_audio_s": get("longform_gpu", "audio_s"), "long_cer": cer_of("longform_gpu"),
            "long_cer_cpu": cer_of("longform_cpu"),
            "load_s": runs[model]["load_s"], "weights_bytes": runs[model]["weights_bytes"],
            "n_params": runs[model]["n_params"],
        })
        summary.append(row)

    # ---------- bootstrap, clustered by sentence ----------
    sids = sorted({r["sentence_id"] for r in rows})
    index = {s: i for i, s in enumerate(sids)}
    cluster = np.array([index[r["sentence_id"]] for r in rows])
    rng = np.random.default_rng(42)
    draws = rng.integers(0, len(sids), size=(10000, len(sids)))
    boot, point = {}, {}
    # utterances whose reference has neither digits nor Latin letters
    PLAIN = ("cer", "plain")
    plain_mask = np.array([int(not re.search(r"[A-Za-z0-9]", r["text"])) for r in rows])
    for key in [("cer", "noparen"), NUMNORM, PLAIN, ("cer", "nospace"), ("cer", "whisper"), ("cer", "basic"), ("swer", "basic"),
                ("wer", "basic")]:
        for model, s in per_model.items():
            e = np.zeros(len(sids))
            n = np.zeros(len(sids))
            source = s[("cer", "noparen")] if key == PLAIN else s[key]
            mask = plain_mask if key == PLAIN else 1
            np.add.at(e, cluster, np.array([c["sub"] + c["del"] + c["ins"] for c in source]) * mask)
            np.add.at(n, cluster, np.array([c["n_ref"] for c in source]) * mask)
            boot[(key, model)] = e[draws].sum(1) / n[draws].sum(1)
            point[(key, model)] = e.sum() / n.sum()

    def ci(a):
        return [float(np.percentile(a, 2.5)), float(np.percentile(a, 97.5))]

    stats = {"ci": {}, "pairs": [], "n_sentences": len(sids), "n_utts": len(rows), "n_plain": int(plain_mask.sum())}
    for (key, model), a in boot.items():
        stats["ci"].setdefault("_".join(key), {})[model] = {"value": float(point[(key, model)]), "ci": ci(a)}
    for a, b in [("cohere2b", "whisper_v3"), ("nano", "whisper_turbo"), ("cohere2b", "nano"),
                 ("whisper_v3", "whisper_turbo"), ("cohere2b", "whisper_turbo")]:
        for key in [("cer", "noparen"), NUMNORM, PLAIN, ("cer", "nospace"), ("cer", "whisper"), ("swer", "basic")]:
            diff = boot[(key, a)] - boot[(key, b)]
            per = [per_model[m][("cer", "noparen") if key == PLAIN else key] for m in (a, b)]
            err = [[c["sub"] + c["del"] + c["ins"] for c, keep in zip(side, plain_mask) if keep or key != PLAIN]
                   for side in per]
            stats["pairs"].append({
                "a": a, "b": b, "metric": "_".join(key),
                "diff": float(point[(key, a)] - point[(key, b)]), "ci": ci(diff),
                "a_better": sum(x < y for x, y in zip(*err)), "b_better": sum(x > y for x, y in zip(*err)),
                "tie": sum(x == y for x, y in zip(*err))})

    # rank of every model in every bootstrap draw (1 = lowest error rate)
    stats["ranks"] = {}
    for key in {k for k, _ in boot}:
        draws_matrix = np.stack([boot[(key, m)] for m in MODELS])
        order = draws_matrix.argsort(0).argsort(0) + 1
        point_order = np.array([point[(key, m)] for m in MODELS]).argsort().argsort() + 1
        stats["ranks"]["_".join(key)] = {
            m: [int(point_order[i]), int(np.percentile(order[i], 2.5)), int(np.percentile(order[i], 97.5))]
            for i, m in enumerate(MODELS)}

    cats = collections.defaultdict(lambda: collections.Counter())
    for e in error_rows:
        cats[e["model"]][e["category"]] += e["n_errors"]
    stats["categories"] = {m: {c: cats[m][c] for c in CATEGORIES} for m in MODELS}

    # ---------- side by side ----------
    compare = []
    for i, r in enumerate(rows):
        row = {"utt_id": r["utt_id"], "sentence_id": r["sentence_id"], "duration": round(r["duration"], 2),
               "gender": r["gender"], "text": r["text"]}
        for m in MODELS:
            row[f"pred_{m}"] = preds_all[m][r["utt_id"]]["pred_text"]
        values = []
        for m in MODELS:
            c = per_model[m][("cer", "noparen")][i]
            values.append((c["sub"] + c["del"] + c["ins"]) / c["n_ref"])
            row[f"cer_{m}"] = round(values[-1], 5)
        row["cer_spread"] = round(max(values) - min(values), 5)
        for m in MODELS:
            c = per_model[m][NUMNORM][i]
            row[f"cer_numnorm_{m}"] = round(c["sub"] / c["n_ref"], 5)
        # dominant category among the errors that differ between the two large models
        a = collections.Counter((e[0], e[1], e[2]) for e in classify(r["text"], row["pred_cohere2b"]))
        b = collections.Counter((e[0], e[1], e[2]) for e in classify(r["text"], row["pred_whisper_v3"]))
        diff = collections.Counter(k[0] for k in ((a - b) + (b - a)).elements())
        row["error_type"] = diff.most_common(1)[0][0] if diff else ""
        row["note"] = ""
        compare.append(row)

    write_csv(OUT / "scores_utterance.csv", utter_rows)
    write_csv(OUT / "summary.csv", summary)
    write_csv(OUT / "compare.csv", compare)
    write_csv(OUT / "errors.csv", error_rows)
    stats["summary"] = summary
    (OUT / "stats.json").write_text(json.dumps(stats, ensure_ascii=False, indent=1), encoding="utf-8")

    for row in summary:
        print(f"{row['model']:14s} noparen={row['cer_noparen']*100:.2f} nospace={row['cer_nospace']*100:.2f} whisper={row['cer_whisper']*100:.2f} "
              f"basic={row['cer_basic']*100:.2f} swer={row['swer']*100:.2f} wer={row['wer']*100:.2f} "
              f"rtfx={row['rtfx_b1']:.0f}")
    for p in stats["pairs"]:
        if p["metric"] in ("cer_nospace", "cer_noparen"):
            print(p["a"], "-", p["b"], p["metric"], f"{p['diff']*100:+.2f}",
                  [round(x * 100, 2) for x in p["ci"]], p["a_better"], p["b_better"], p["tie"])
    print(json.dumps(stats["categories"]))


if __name__ == "__main__":
    main()
