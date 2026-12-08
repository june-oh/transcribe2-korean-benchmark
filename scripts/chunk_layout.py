"""Record where each model family actually cuts the 3-minute clip."""
import json

from common import MODELS, ROOT, SR

import soundfile as sf
import torch
import transformers


def snapshot(key):
    repo, revision, _ = MODELS[key]
    return str(ROOT / "cache/hf/hub" / f"models--{repo.replace('/', '--')}" / "snapshots" / revision)


@torch.inference_mode()
def main():
    audio = sf.read(ROOT / "data/derived/longform.wav", dtype="float32")[0]
    out = {"audio_s": len(audio) / SR}

    processor = transformers.AutoProcessor.from_pretrained(snapshot("cohere2b"))
    inputs = processor.apply_transcription_request(audio, language="ko")
    frames = inputs["attention_mask"].sum(1).tolist()
    hop = processor.feature_extractor.hop_length / SR
    out["cohere_chunks_s"] = [round(f * hop, 2) for f in frames]

    processor = transformers.AutoProcessor.from_pretrained(snapshot("whisper_turbo"))
    model = transformers.AutoModelForSpeechSeq2Seq.from_pretrained(snapshot("whisper_turbo"), dtype=torch.bfloat16)
    model = model.to("cuda").eval()
    calls = []
    model.model.encoder.register_forward_pre_hook(lambda module, args, kwargs: calls.append(
        (args[0] if args else kwargs["input_features"]).detach().clone()), with_kwargs=True)
    features = processor(audio, sampling_rate=SR, return_tensors="pt", truncation=False, padding="longest",
                         return_attention_mask=True).to("cuda", dtype=model.dtype)
    result = model.generate(**features, language="ko", task="transcribe", return_timestamps=True, return_segments=True)
    segments = result["segments"][0]
    # find where each encoder window was cut from the full feature matrix (10 ms per frame)
    full = features["input_features"][0]
    starts = []
    for window in calls:
        head = window[0][:, :50]
        gaps = torch.stack([(full[:, i:i + 50] - head).abs().sum() for i in range(full.shape[1] - 50)])
        starts.append(round(int(gaps.argmin()) / 100, 2))
    out["whisper_window_starts_s"] = starts
    out["whisper_window_s"] = 30
    out["whisper_segments"] = [[round(float(s["start"]), 2), round(float(s["end"]), 2)]
                               for s in result["segments"][0]]
    (ROOT / "results/chunks.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in out.items() if k != "whisper_segments"}))


if __name__ == "__main__":
    main()
