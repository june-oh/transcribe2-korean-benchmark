#!/usr/bin/env bash
# Runs every benchmark sequentially, one fresh process each.
export PYTHONUTF8=1 TRANSFORMERS_VERBOSITY=error HF_HUB_DISABLE_PROGRESS_BARS=1 TQDM_DISABLE=1
HERE="$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)"
PY="$HERE/../.venv/Scripts/python"
BENCH="$HERE/bench.py"
MODELS="cohere2b nano whisper_v3 whisper_turbo"

run() {
  echo "=== $(date +%H:%M:%S) $1 $2"
  "$PY" "$BENCH" "$1" "$2" 2>&1 | grep -E "^OK|Error|error|Traceback" || echo "FAILED $1 $2"
}

for c in gpu_b1 gpu_b16 longform_gpu; do for m in $MODELS; do run "$m" "$c"; done; done
for c in gpu_b1_autolang gpu_b1_clean; do for m in cohere2b nano; do run "$m" "$c"; done; done
for c in cpu_b1 longform_cpu; do for m in nano whisper_turbo cohere2b whisper_v3; do run "$m" "$c"; done; done
run nano longform_cpu_28t
echo "=== ALL DONE $(date +%H:%M:%S)"
