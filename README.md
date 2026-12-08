# 한국어 음성인식 벤치마크: Cohere Transcribe 2와 Whisper

Cohere Transcribe 2 (2B, Nano)와 Whisper (large-v3, large-v3-turbo)를 FLEURS 한국어 test 382발화로 비교합니다.

**결과 페이지: https://june-oh.github.io/transcribe2-korean-benchmark/**

## 재현

Windows 11, RTX 4090, i7-14700K에서 실행했습니다. 명령은 저장소 루트에서 Git Bash 기준입니다.

```bash
uv venv .venv --python 3.12
uv pip install --python .venv torch torchaudio --index-url https://download.pytorch.org/whl/cu128
uv pip install --python .venv -r requirements.txt

# FLEURS 한국어 test
mkdir -p data/download data/fleurs_ko
B=https://huggingface.co/datasets/google/fleurs/resolve/main/data/ko_kr
curl -L -o data/download/test.tsv $B/test.tsv
curl -L -o data/download/test.tar.gz $B/audio/test.tar.gz
tar -xzf data/download/test.tar.gz -C data/fleurs_ko

.venv/Scripts/python scripts/download_models.py
bash scripts/run_all.sh               # 측정
.venv/Scripts/python scripts/score.py       # 채점
uv venv cache/kocer-venv && uv pip install --python cache/kocer-venv kocer==0.5.3 rapidfuzz numpy
cache/kocer-venv/Scripts/python scripts/kocer_check.py
.venv/Scripts/python scripts/count_gloss.py
.venv/Scripts/python scripts/feature_check.py
.venv/Scripts/python scripts/build_site.py  # docs/ 갱신 (ffmpeg 필요)

# 다크 모드 토글과 발화 목록 (React, Astryx)
cd ui && npm ci && npm run build && cd ..
```

## 구성

| 경로 | 내용 |
|---|---|
| `scripts/bench.py` | 모델 하나, 조건 하나를 실행 |
| `scripts/textnorm.py` | 정규화와 지표 (`test_textnorm.py`로 확인) |
| `scripts/numnorm.py` | 숫자 표기를 무시하는 CER (`test_numnorm.py`로 확인) |
| `scripts/kocer_check.py` | [kocer](https://pypi.org/project/kocer/) 0.5.3으로 다시 채점 (별도 환경, 파일 머리의 설명 참고) |
| `scripts/count_gloss.py` | 정답의 괄호를 세고, 읽은 것만 남겨 채점 |
| `scripts/feature_check.py` | 부가 기능을 한 발화로 호출 |
| `scripts/chunk_layout.py` | 3분 파일이 실제로 잘리는 위치 추출 |
| `scripts/run_snippets.py` | 페이지에 실은 코드(`ui/snippets.json`)를 실행해 확인 |
| `scripts/score.py` | 점수, 신뢰구간, 오류 분류 |
| `results/SCHEMA.md` | 결과 파일의 필드 설명 |
| `results/design-audit.md` | 화면 감사에서 지우고 고친 항목 |
| `results/raw/` | 실행별 모델 출력 원문과 설정 |
| `docs/` | GitHub Pages 사이트 |
| `ui/` | `docs/ui.js`, `ui.css`를 만드는 React 코드. 발화 카드와 입력 요소는 [Astryx](https://www.npmjs.com/package/@astryxdesign/core) |

## 라이선스

- FLEURS 음성과 문장: Google, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). `docs/audio/`는 MP3로 변환한 사본입니다.
- 모델 가중치는 포함하지 않습니다. 각 모델 카드의 라이선스를 따릅니다.
