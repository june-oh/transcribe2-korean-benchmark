"""Call each model's output features on one Korean utterance and record what actually comes back."""
import json

from common import AUDIO_DIR, MODELS, ROOT, SR

import soundfile as sf
import torch
import transformers

UTT = "4146578248356287830"  # "소방 구조 대원들이 결국 오후 11시 35분까지 불을 껐다."


def snapshot(key):
    repo, revision, family = MODELS[key]
    return str(ROOT / "cache/hf/hub" / f"models--{repo.replace('/', '--')}" / "snapshots" / revision), family


def attempt(fn):
    try:
        return {"ok": True, **fn()}
    except Exception as error:  # record the failure instead of stopping the survey
        return {"ok": False, "error": f"{type(error).__name__}: {error}"[:200]}


@torch.inference_mode()
def main():
    audio = sf.read(AUDIO_DIR / f"{UTT}.wav", dtype="float32")[0]
    out = {"utt_id": UTT, "transformers": transformers.__version__, "models": {}}
    for key in MODELS:
        path, family = snapshot(key)
        processor = transformers.AutoProcessor.from_pretrained(path)
        model = transformers.AutoModelForSpeechSeq2Seq.from_pretrained(path, dtype=torch.bfloat16).to("cuda").eval()

        if family == "cohere":
            def request(language="ko", mode="verbatim"):
                return processor.apply_transcription_request(audio, language=language, transcript_mode=mode).to(
                    "cuda", dtype=model.dtype)

            def plain(language="ko", mode="verbatim"):
                inputs = request(language, mode)
                tokens = model.generate(**inputs, max_new_tokens=440)
                text = processor.decode(tokens, skip_special_tokens=True, audio_chunk_index=inputs["audio_chunk_index"])
                return {"text": text if isinstance(text, str) else text[0]}

            def timestamps():
                inputs = request()
                index = inputs.pop("audio_chunk_index")
                result = model.generate(**inputs, max_new_tokens=440, return_alignment_logits=True)
                texts = processor.decode(result.sequences, skip_special_tokens=True)
                texts = [texts] if isinstance(texts, str) else texts
                aligned = processor.align_word_timestamps(texts, result.alignment_logits, inputs["attention_mask"],
                                                          language="ko", audio_chunk_index=index)
                aligned = aligned if isinstance(aligned, dict) else aligned[0]
                return {"words": [[c["text"], *c["timestamp"]] for c in aligned["chunks"]]}

            features = {"plain": attempt(plain), "auto_language": attempt(lambda: plain(language=None)),
                        "clean": attempt(lambda: plain(mode="clean")), "word_timestamps": attempt(timestamps)}
        else:
            inputs = processor(audio, sampling_rate=SR, return_tensors="pt", return_attention_mask=True).to(
                "cuda", dtype=model.dtype)

            def plain(**extra):
                tokens = model.generate(**inputs, task="transcribe", **extra)
                return {"text": processor.batch_decode(tokens, skip_special_tokens=True)[0].strip()}

            def detect():
                token = model.detect_language(inputs.input_features)
                return {"language": processor.tokenizer.decode(token)}

            def timestamps():
                pipe = transformers.pipeline("automatic-speech-recognition", model=model, tokenizer=processor.tokenizer,
                                             feature_extractor=processor.feature_extractor, dtype=model.dtype,
                                             device="cuda")
                result = pipe(audio.copy(), return_timestamps="word", generate_kwargs={"language": "ko"})
                return {"words": [[c["text"].strip(), *c["timestamp"]] for c in result["chunks"]]}

            def prompted():
                ids = processor.get_prompt_ids("소방 구조 대원", return_tensors="pt").to("cuda")
                return plain(language="ko", prompt_ids=ids)

            features = {"plain": attempt(lambda: plain(language="ko")), "auto_language": attempt(plain),
                        "detected_language": attempt(detect), "prompt": attempt(prompted),
                        "word_timestamps": attempt(timestamps)}

        out["models"][key] = features
        del model
        torch.cuda.empty_cache()
        print(key, {name: value["ok"] for name, value in features.items()}, flush=True)

    (ROOT / "results/features.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
