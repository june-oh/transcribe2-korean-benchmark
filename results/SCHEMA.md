# 결과 파일 설계 (2026-12-09)

## 원칙
- 모델 출력 원문은 정규화하지 않고 저장한다. 점수는 원문에서 다시 계산한다(재추론 불필요).
- 필드 이름은 Open ASR Leaderboard / NeMo manifest와 맞춘다: audio_filepath, duration, text, pred_text, time.

## 데이터
FLEURS ko_kr test. 382발화, 270문장, 80.1분, 중앙값 12.3초, 최대 25.8초.
16 kHz mono. 숫자 포함 86발화, 라틴 문자 포함 61발화, 괄호 포함 59발화.

## 실행 조건
language=ko, greedy(num_beams=1, temperature fallback 없음), verbatim,
bfloat16 + sdpa(GPU), float32(CPU), seed 42.

| 실행 | 장치 | batch | 대상 | 목적 |
|---|---|---|---|---|
| gpu_b1 | RTX 4090 | 1 | 382 | 정확도 기준, 지연 |
| gpu_b16 | RTX 4090 | 16 | 382 | 처리량 |
| cpu_b1 | CPU, 스레드 고정 | 1 | 고정 표본 50 | CPU 전용 |
| longform | GPU, CPU | 1 | 3분 클립 | "3초대" 확인. 다른 실행과 합산하지 않음 |
| gpu_b1_autolang | RTX 4090 | 1 | 382 (Cohere 2종만) | Cohere 발표 조건(언어 자동 감지) 재현 |

- 3분 클립: 정한 발화 목록을 짧은 무음을 두고 이어 붙인다. Whisper는 return_timestamps=True(순차 long-form), Cohere는 35초 자동 분할.
- gpu_b16은 b1과 출력이 달라진 발화 수도 기록한다.
- run.json에 model.generation_config 전체를 저장한다(greedy 확인용).
- text는 raw_transcription의 따옴표 이스케이프를 한 번 풀어 저장하고, 원본 열은 text_tsv로 남긴다.
- 모든 스크립트는 저장소 안 cache/hf(HF_HOME)와 고정 revision을 쓴다.
- 전력 측정은 nvidia-ml-py가 필요하고, 화면 출력과 GPU를 같이 쓰므로 대략값이다.

- 시간: 전처리+생성+디코딩. 모델 로드와 파일 읽기는 제외. GPU는 synchronize 후 측정.
- 워밍업 10회는 버린다. 속도 실행은 3회 반복해 중앙값.
- 모델마다 새 프로세스(메모리 최고치가 섞이지 않게).

## 1. predictions.jsonl (실행×발화당 한 줄, 원본)
run_id, model, utt_id, sentence_id, audio_filepath, duration, gender,
text(raw_transcription), text_fleurs(FLEURS transcription 열), pred_text(원문),
time, batch_index, n_tokens, hit_max_tokens

## 2. run.json (실행당 하나)
- 식별: run_id, date, model, revision, n_params, weights_bytes
- 설정: device, dtype, attn, batch_size, num_beams, language, transcript_mode, warmup, seed, n_threads
- 환경: gpu, driver, cpu, ram_gb, os, python, torch, cuda, transformers(커밋)
- 속도: load_s, audio_s, infer_s, rtf, rtfx, latency_p50_s, latency_p90_s, latency_p99_s
- 메모리: vram_peak_alloc_mb, vram_peak_reserved_mb, vram_other_used_mb(시작 전), ram_peak_mb
- 전력(GPU): power_avg_w, energy_wh, wh_per_audio_hour
- manifest_sha256

## 3. scores_utterance.csv (모델×발화×정규화)
run_id, model, utt_id, sentence_id, norm, metric(cer|wer|swer|jer),
n_ref, hits, sub, del, ins, error_rate, exact_match,
len_ratio(출력/정답), compression_ratio, has_digit, has_latin, has_paren

정규화(norm)
- orth: NFKC + 공백 정리만 (문장부호, 대소문자 유지)
- basic: orth + 문장부호 제거, 소문자
- nospace: basic + 공백 제거
- noparen: nospace + 괄호 속 영문 병기(예: "(Bishkek)") 제거  ← CER 주 지표 (2026-12-09 변경: 병기가 2B 글자 오류의 60% 이상)
- whisper: Whisper BasicTextNormalizer(괄호 내용 제거) 후 공백 제거. 발표값 비교용

- numnorm: noparen + 숫자 표기 무시('30' = '삼십'). scripts/numnorm.py. 치환·삭제·삽입 구분 없이 error_rate만 기록

지표
- cer: 음절 단위. wer: 어절 단위. swer: 정답 띄어쓰기에 맞춘 뒤 WER (KsponSpeech).
- jer: 자모 단위 (참고 지표).

## 4. summary.csv (모델당 한 줄)
model, cer_nospace, cer_basic, cer_noparen, cer_orth, wer, swer, jer,
sub_rate, del_rate, ins_rate, ser(문장 오류율), cer_digit_subset, cer_latin_subset,
n_repetition(compression_ratio>2.4), n_empty,
rtfx_b1, rtfx_b16, latency_p50_s, vram_peak_mb, ram_peak_mb, cpu_rtf, load_s, weights_bytes
- 비율은 전체 오류 합 / 전체 길이 합(micro).
- 95% 신뢰구간: sentence_id 단위로 묶은 bootstrap. 모델 쌍 차이도 같은 방식.

## 5. compare.csv (발화당 한 줄, 모델 나란히. UTF-8 BOM: 엑셀용)
utt_id, sentence_id, duration, text,
pred_cohere2b, pred_nano, pred_whisper_v3, pred_whisper_turbo,
cer_cohere2b, cer_nano, cer_whisper_v3, cer_whisper_turbo,
cer_spread(최대-최소), cer_numnorm_<모델>, error_type(사람/반자동 분류), note

error_type: spacing | particle_ending | number_form | english_form | content_word | ref_issue

## 하지 않는 것
- 잡음, 대화체, 장시간 음성(FLEURS에 없음), 스트리밍(Cohere 미지원)
- 의미 기반 지표(BERTScore 등)
- 양자화 런타임(faster-whisper int8, GGUF)

## 근거
- 필드, RTFx, 워밍업: https://github.com/huggingface/open_asr_leaderboard
- manifest: https://docs.nvidia.com/nemo-framework/user-guide/latest/nemotoolkit/asr/datasets.html
- 원문 채점 병기: https://arxiv.org/abs/2210.13352
- CER/WER/sWER: https://www.mdpi.com/2076-3417/10/19/6936
- 공백·문장부호 제거 CER: https://arxiv.org/html/2604.19782v1
- 환각(참고): https://arxiv.org/abs/2402.08021
