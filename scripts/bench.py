"""One model, one condition, one process. Writes predictions.jsonl and run.json."""
import argparse
import datetime
import hashlib
import json
import platform
import random
import statistics
import subprocess
import threading
import time

from common import AUDIO_DIR, MODELS, RAW, ROOT, SR, load_rows

import numpy as np
import psutil
import pynvml
import soundfile as sf
import torch
import transformers

CONDITIONS = {
    # name: (device, batch, subset, passes, language, mode)
    "gpu_b1": ("cuda", 1, "all", 3, "ko", "verbatim"),
    "gpu_b16": ("cuda", 16, "all", 3, "ko", "verbatim"),
    "gpu_b1_autolang": ("cuda", 1, "all", 1, None, "verbatim"),
    "gpu_b1_clean": ("cuda", 1, "all", 1, "ko", "clean"),
    "cpu_b1": ("cpu", 1, "sample50", 1, "ko", "verbatim"),
    "longform_gpu": ("cuda", 1, "long", 3, "ko", "verbatim"),
    "longform_cpu": ("cpu", 1, "long", 3, "ko", "verbatim"),
    "longform_cpu_28t": ("cpu", 1, "long", 3, "ko", "verbatim"),  # all hardware threads
}
CPU_THREADS = 8
MAX_NEW_TOKENS = 440


class Sampler(threading.Thread):
    """Polls GPU memory and power while the measured passes run."""

    def __init__(self, handle):
        super().__init__(daemon=True)
        self.handle, self.stop_flag = handle, threading.Event()
        self.mem, self.power = [], []

    def run(self):
        while not self.stop_flag.is_set():
            self.mem.append(pynvml.nvmlDeviceGetMemoryInfo(self.handle).used / 2**20)
            self.power.append(pynvml.nvmlDeviceGetPowerUsage(self.handle) / 1000)
            time.sleep(0.1)


def longform_items(rows):
    """Concatenate utterances (0.5 s gaps) up to about three minutes."""
    order = rows[:]
    random.Random(7).shuffle(order)
    gap = np.zeros(SR // 2, dtype=np.float32)
    chunks, used, total = [], [], 0.0
    for r in order:
        if total + r["duration"] + 0.5 > 181:
            continue
        audio, _ = sf.read(AUDIO_DIR / f"{r['utt_id']}.wav", dtype="float32")
        chunks += [audio, gap]
        used.append(r)
        total += r["duration"] + 0.5
        if total > 175:
            break
    audio = np.concatenate(chunks)
    out = ROOT / "data/derived"
    out.mkdir(exist_ok=True)
    sf.write(out / "longform.wav", audio, SR)
    item = {
        "utt_id": "longform", "sentence_id": -1, "audio_filepath": "derived/longform.wav",
        "duration": len(audio) / SR, "gender": "mixed",
        "text": " ".join(r["text"] for r in used), "source_utts": [r["utt_id"] for r in used],
    }
    return [item], [audio]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("model", choices=MODELS)
    ap.add_argument("condition", choices=CONDITIONS)
    args = ap.parse_args()
    repo, revision, family = MODELS[args.model]
    device, batch, subset, passes, language, mode = CONDITIONS[args.condition]
    torch.manual_seed(42)
    if device == "cpu":
        torch.set_num_threads(28 if args.condition.endswith("28t") else CPU_THREADS)
    dtype = torch.bfloat16 if device == "cuda" else torch.float32

    rows = load_rows()
    if subset == "long":
        items, audios = longform_items(rows)
    else:
        items = rows
        if subset == "sample50":
            items = sorted(random.Random(42).sample(rows, 50), key=lambda r: r["utt_id"])
        audios = [sf.read(AUDIO_DIR / f"{r['utt_id']}.wav", dtype="float32")[0] for r in items]

    pynvml.nvmlInit()
    handle = pynvml.nvmlDeviceGetHandleByIndex(0)
    vram_before = pynvml.nvmlDeviceGetMemoryInfo(handle).used / 2**20

    path = str(ROOT / "cache/hf/hub" / f"models--{repo.replace('/', '--')}" / "snapshots" / revision)
    t0 = time.perf_counter()
    processor = transformers.AutoProcessor.from_pretrained(path)
    model = transformers.AutoModelForSpeechSeq2Seq.from_pretrained(path, dtype=dtype, attn_implementation="sdpa")
    model.to(device).eval()
    load_s = time.perf_counter() - t0

    def sync():
        if device == "cuda":
            torch.cuda.synchronize()

    @torch.inference_mode()
    def transcribe(batch_audio):
        if family == "whisper":
            extra = {"truncation": False, "padding": "longest"} if subset == "long" else {}
            inputs = processor(batch_audio, sampling_rate=SR, return_tensors="pt",
                               return_attention_mask=True, **extra).to(device, dtype=dtype)
            kwargs = dict(language=language, task="transcribe", num_beams=1, do_sample=False,
                          return_timestamps=subset == "long")
            if subset != "long":
                kwargs["max_new_tokens"] = MAX_NEW_TOKENS
            out = model.generate(**inputs, **kwargs)
            texts = processor.batch_decode(out, skip_special_tokens=True)
        else:
            inputs = processor.apply_transcription_request(
                batch_audio, language=[language] * len(batch_audio), transcript_mode=mode
            ).to(device, dtype=dtype)
            index = inputs["audio_chunk_index"]
            out = model.generate(**inputs, num_beams=1, do_sample=False, max_new_tokens=MAX_NEW_TOKENS)
            texts = processor.decode(out, skip_special_tokens=True, audio_chunk_index=index)
            texts = [texts] if isinstance(texts, str) else texts
        return [t.strip() for t in texts]

    batches = [list(range(i, min(i + batch, len(items)))) for i in range(0, len(items), batch)]
    if subset == "long":
        warmup = [[0]]
    else:
        warmup = batches[:10] if device == "cuda" else batches[:2]
    for b in warmup:
        transcribe([audios[i] for i in b])
    sync()

    if device == "cuda":
        torch.cuda.reset_peak_memory_stats()
    sampler = Sampler(handle)
    sampler.start()

    first, pass_times, changed = None, [], set()
    for _ in range(passes):
        records, times = [], []
        for bi, b in enumerate(batches):
            sync()
            start = time.perf_counter()
            texts = transcribe([audios[i] for i in b])
            sync()
            elapsed = time.perf_counter() - start
            for i, text in zip(b, texts):
                records.append({"i": i, "pred_text": text, "batch_index": bi})
                times.append(elapsed / len(b))
        pass_times.append(times)
        if first is None:
            first = records
        else:
            changed |= {r["i"] for r, f in zip(records, first) if r["pred_text"] != f["pred_text"]}
    sampler.stop_flag.set()
    sampler.join()

    per_item = [statistics.median(t) for t in zip(*pass_times)]
    run_id = f"{args.model}__{args.condition}"
    out_dir = RAW / run_id
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest = out_dir / "predictions.jsonl"
    with open(manifest, "w", encoding="utf-8") as f:
        for rec, sec in zip(first, per_item):
            item = items[rec.pop("i")]
            pred = rec["pred_text"]
            n_tokens = len(processor.tokenizer.encode(pred, add_special_tokens=False))
            # Whisper drops EOS from its output, so truncation is judged by length
            hit_max = subset != "long" and n_tokens >= MAX_NEW_TOKENS - 4
            line = {"run_id": run_id, "model": args.model, **item, **rec, "time": sec,
                    "n_tokens": n_tokens, "hit_max_tokens": hit_max}
            f.write(json.dumps(line, ensure_ascii=False) + "\n")

    audio_s = sum(i["duration"] for i in items)
    totals = [sum(t) for t in pass_times]
    infer_s = statistics.median(totals)
    lat = np.array(per_item)
    gpu = device == "cuda"
    seconds = sum(totals)
    power = float(np.mean(sampler.power)) if gpu and sampler.power else None
    mem = psutil.Process().memory_info()
    weights = sum(p.stat().st_size for p in __import__("pathlib").Path(path).glob("*.safetensors"))
    smi = subprocess.run(["nvidia-smi", "--query-gpu=name,driver_version", "--format=csv,noheader"],
                         capture_output=True, text=True).stdout.strip()
    run = {
        "run_id": run_id, "date": datetime.date.today().isoformat(), "model": args.model,
        "repo": repo, "revision": revision,
        "n_params": sum(p.numel() for p in model.parameters()), "weights_bytes": weights,
        "device": device, "dtype": str(dtype).removeprefix("torch."), "attn": "sdpa",
        "batch_size": batch, "num_beams": 1, "language": language, "transcript_mode": mode,
        "warmup_batches": len(warmup), "passes": passes, "seed": 42,
        "n_threads": torch.get_num_threads(),
        "gpu": smi, "cpu": "Intel Core i7-14700K", "ram_gb": round(psutil.virtual_memory().total / 2**30),
        "os": platform.platform(), "python": platform.python_version(), "torch": torch.__version__,
        "cuda": torch.version.cuda, "transformers": transformers.__version__,
        "transformers_commit": "a7791499514205a595b2ca7748d0704ab9cf37b3",
        "load_s": load_s, "n_utts": len(items), "audio_s": audio_s, "infer_s": infer_s,
        "pass_infer_s": totals, "rtf": infer_s / audio_s, "rtfx": audio_s / infer_s,
        "latency_p50_s": float(np.percentile(lat, 50)), "latency_p90_s": float(np.percentile(lat, 90)),
        "latency_p99_s": float(np.percentile(lat, 99)),
        "n_changed_between_passes": len(changed) if passes > 1 else None,
        "vram_peak_alloc_mb": torch.cuda.max_memory_allocated() / 2**20 if gpu else None,
        "vram_peak_reserved_mb": torch.cuda.max_memory_reserved() / 2**20 if gpu else None,
        "vram_other_used_mb": vram_before,
        "vram_device_peak_delta_mb": max(sampler.mem) - vram_before if gpu and sampler.mem else None,
        "ram_peak_mb": getattr(mem, "peak_wset", mem.rss) / 2**20,
        "power_avg_w": power,
        "energy_wh": power * seconds / passes / 3600 if power else None,
        "wh_per_audio_hour": power * seconds / passes / audio_s if power else None,
        "manifest_sha256": hashlib.sha256(manifest.read_bytes()).hexdigest(),
        "generation_config": model.generation_config.to_dict(),
    }
    (out_dir / "run.json").write_text(json.dumps(run, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    print(f"OK {run_id} rtfx={run['rtfx']:.1f} load={load_s:.1f}s changed={run['n_changed_between_passes']}")
    print("  sample:", first[0]["pred_text"][:80])


if __name__ == "__main__":
    main()
