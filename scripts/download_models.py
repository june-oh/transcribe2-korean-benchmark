"""Download the four models at pinned revisions into cache/hf."""
import os
from pathlib import Path

os.environ["HF_HOME"] = str(Path(__file__).resolve().parents[1] / "cache/hf")

from huggingface_hub import snapshot_download

TEXT = ["*.json", "*.txt", "*.model", "*.jinja"]
MODELS = {
    "CohereLabs/cohere-transcribe-2.0": ("48365bd792a8542f8a833ee468c261106a9dc80d", TEXT + ["*.safetensors"]),
    "CohereLabs/cohere-transcribe-2.0-nano": ("5c711e69110b7a9759876fe2e1ad4d831ab7bdc8", TEXT + ["*.safetensors"]),
    "openai/whisper-large-v3": ("06f233fe06e710322aca913c1bc4249a0d71fce1", TEXT + ["model.safetensors"]),
    "openai/whisper-large-v3-turbo": ("41f01f3fe87f28c78e2fbf8b568835947dd65ed9", TEXT + ["model.safetensors"]),
}

for repo, (revision, patterns) in MODELS.items():
    path = snapshot_download(repo, revision=revision, allow_patterns=patterns)
    print("done", repo, path, flush=True)
