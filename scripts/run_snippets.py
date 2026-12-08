"""Execute the code blocks shown on the page, so that what is published has actually run."""
import json

from common import AUDIO_DIR, MODELS, ROOT

import soundfile as sf
import torch

LOCAL = {repo: str(ROOT / "cache/hf/hub" / f"models--{repo.replace('/', '--')}" / "snapshots" / revision)
         for repo, revision, _ in MODELS.values()}


def main():
    snippets = json.loads((ROOT / "ui/snippets.json").read_text(encoding="utf-8"))
    audio = sf.read(AUDIO_DIR / "4146578248356287830.wav", dtype="float32")[0]
    failed = 0
    for family, blocks in snippets.items():
        scope = {"audio": audio}  # blocks of one family share a session, like a notebook
        for title, code in blocks:
            for repo, path in LOCAL.items():
                code = code.replace(f'"{repo}"', repr(path))
            try:
                with torch.inference_mode():
                    exec(code, scope)
                shown = scope.get("text") if title != "단어 타임스탬프" else scope.get("words")
                print("ok ", family, title, str(shown)[:90])
            except Exception as error:
                failed += 1
                print("FAIL", family, title, type(error).__name__, str(error)[:200])
    print("failed", failed)


if __name__ == "__main__":
    main()
