const MODELS = ["cohere2b", "nano", "whisper_v3", "whisper_turbo"];
const NAME = {
  cohere2b: "Transcribe 2 (2B)", nano: "Transcribe 2 Nano",
  whisper_v3: "Whisper large-v3", whisper_turbo: "Whisper turbo",
};
const SHORT = { cohere2b: "2B", nano: "Nano", whisper_v3: "large-v3", whisper_turbo: "turbo" };
const color = m => (m.startsWith("whisper") ? "var(--whisper)" : "var(--cohere)");
const pct = (v, d = 2) => (v * 100).toFixed(d);
const NS = "http://www.w3.org/2000/svg";
const $ = id => document.getElementById(id);

function el(tag, attrs = {}, ...children) {
  const svg = ["svg", "g", "rect", "line", "circle", "text", "path"].includes(tag);
  const node = svg ? document.createElementNS(NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") node.textContent = v;
    else node.setAttribute(k, v);
  }
  node.append(...children);
  return node;
}

const tip = el("div", { id: "tip", role: "tooltip" });
document.body.append(tip);
function hover(node, text) {
  node.addEventListener("pointermove", e => {
    tip.textContent = text;
    tip.style.display = "block";
    tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + "px";
    tip.style.top = e.clientY + 14 + "px";
  });
  node.addEventListener("pointerleave", () => (tip.style.display = "none"));
}

function niceMax(v) {
  const step = Math.pow(10, Math.floor(Math.log10(v)));
  return [1, 2, 4, 6, 8, 10].map(k => k * step).find(k => k >= v);
}

/* Horizontal rows on a zero-based axis. items: {label, value, color, ci?, ref?, text, tip} */
function rows(host, items, { max, fmt, bars = true, labelWidth = 128, label }) {
  const W = Math.max(host.clientWidth, 280), R = 30, rowH = 30, right = 58;
  const H = items.length * rowH + 22;
  max = max || niceMax(Math.max(...items.map(d => Math.max(d.value, d.ci ? d.ci[1] : 0, d.ref || 0))) * 1.04);
  const x = v => labelWidth + (v / max) * (W - labelWidth - right);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": label || "" });
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    svg.append(el("line", { class: i ? "grid" : "zero", x1: x(v), x2: x(v), y1: 0, y2: H - 20 }));
    svg.append(el("text", { class: "muted", x: x(v), y: H - 6, "text-anchor": "middle", text: fmt(v, true) }));
  }
  items.forEach((d, i) => {
    const y = i * rowH + R / 2;
    const g = el("g");
    g.append(el("rect", { x: 0, y: y - rowH / 2, width: W, height: rowH, fill: "transparent" }));
    g.append(el("text", { x: 0, y: y + 4, text: d.label }));
    if (bars) {
      const w = Math.max(x(d.value) - x(0), 1), r = Math.min(4, w);
      g.append(el("path", {
        d: `M${x(0)},${y - 8}h${w - r}q${r},0 ${r},${r}v${16 - 2 * r}q0,${r} ${-r},${r}h${r - w}z`,
        fill: d.color,
      }));
    } else {
      if (d.ci) g.append(el("line", { x1: x(d.ci[0]), x2: x(d.ci[1]), y1: y, y2: y, stroke: d.color, "stroke-width": 2 }));
      g.append(el("circle", { cx: x(d.value), cy: y, r: 5, fill: d.color, stroke: "var(--bg)", "stroke-width": 2 }));
      if (d.ref != null) g.append(el("path", {
        d: `M${x(d.ref)},${y - 10}l4,-0 -4,6 -4,-6z`, fill: "var(--ink)",
      }));
    }
    const end = x(Math.max(d.value, d.ci ? d.ci[1] : 0, d.ref || 0));
    g.append(el("text", { x: end + 8, y: y + 4, text: d.text }));
    hover(g, d.tip);
    svg.append(g);
  });
  host.replaceChildren(svg);
}

/* Paired differences around zero: filled = as scored, hollow = with number TN. */
function forest(host, items) {
  const W = Math.max(host.clientWidth, 280), narrow = W < 560;
  const left = narrow ? 0 : 160, rowH = narrow ? 60 : 44, H = items.length * rowH + 40;
  const bound = niceMax(Math.max(...items.flatMap(d => d.series.flatMap(s => s.ci.map(Math.abs)))) * 1.05);
  const x = v => left + 8 + ((v + bound) / (2 * bound)) * (W - left - 28);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "모델 쌍의 CER 차이와 95% 신뢰구간" });
  [-bound, -bound / 2, 0, bound / 2, bound].forEach(v => {
    svg.append(el("line", { class: v ? "grid" : "zero", x1: x(v), x2: x(v), y1: 0, y2: H - 36 }));
    svg.append(el("text", { class: "muted", x: x(v), y: H - 22, "text-anchor": "middle", text: (v > 0 ? "+" : "") + +v.toFixed(2) }));
  });
  svg.append(el("text", { class: "muted", x: x(-bound), y: H - 4, text: "← 앞 모델이 정확" }));
  svg.append(el("text", { class: "muted", x: x(bound), y: H - 4, "text-anchor": "end", text: "뒤 모델이 정확 →" }));
  items.forEach((d, i) => {
    const top = i * rowH + (narrow ? 20 : 6);
    const g = el("g");
    g.append(el("text", { x: 0, y: narrow ? top - 4 : top + 18, text: d.label }));
    d.series.forEach((s, k) => {
      const y = top + 8 + k * 16;
      g.append(el("line", { x1: x(s.ci[0]), x2: x(s.ci[1]), y1: y, y2: y, stroke: "var(--ink)", "stroke-width": 2 }));
      g.append(el("circle", { cx: x(s.value), cy: y, r: 5, fill: k ? "var(--bg)" : "var(--ink)", stroke: "var(--ink)", "stroke-width": 2 }));
    });
    hover(g, d.tip);
    svg.append(g);
  });
  host.replaceChildren(svg);
}

const family = m => (m.startsWith("whisper") ? "whisper" : "cohere");
const modelHead = m => el("th", { scope: "col" }, el("span", { class: `key ${family(m)}` }),
  el("span", { class: "long", text: NAME[m] }), el("span", { class: "short", text: SHORT[m] }));

function table(host, head, body) {
  const t = el("table");
  t.append(el("thead", {}, el("tr", {}, ...head.map(h => el("th", { text: h, scope: "col" })))));
  const tb = el("tbody");
  body.forEach(cells => tb.append(el("tr", {}, ...cells.map((c, i) => {
    const td = el(i ? "td" : "th", i ? {} : { scope: "row" });
    if (c && c.model) td.append(el("span", { class: `key ${family(c.model)}` }), NAME[c.model]);
    else td.textContent = c ?? "";
    return td;
  }))));
  t.append(tb);
  host.replaceChildren(t);
}

/* Rows are measures, columns are models. spec: {label, note?, values, fmt, best: "min"|"max"|null, bar?, primary?} */
function matrix(host, specs, caption) {
  const t = el("table", { class: "matrix", "aria-label": caption });
  t.append(el("thead", {}, el("tr", {}, el("th", { scope: "col", text: caption }), ...MODELS.map(modelHead))));
  const tb = el("tbody");
  specs.forEach(s => {
    const head = el("th", { scope: "row", text: s.label });
    const nums = s.values.filter(v => v != null);
    const best = s.best && (s.best === "min" ? Math.min(...nums) : Math.max(...nums));
    const cells = s.values.map((v, i) => {
      const td = el("td", { text: v == null ? s.missing || "없음" : s.fmt(v) });
      if (s.best && v === best) td.className = "best";
      if (s.bar && v != null) td.append(el("i", { class: family(MODELS[i]), style: `width:${(v / Math.max(...nums)) * 100}%` }));
      return td;
    });
    tb.append(el("tr", s.primary ? { class: "primary" } : {}, head, ...cells));
  });
  t.append(tb);
  host.replaceChildren(t);
  const notes = specs.filter(s => s.note);
  if (notes.length) host.after(el("ul", { class: "defs" }, ...notes.map(s => el("li", {}, el("b", { text: s.label }), ` ${s.note}`))));
}

/* Say so when a table continues off screen. */
function scrollHints() {
  document.querySelectorAll(".scroll").forEach(box => {
    const clipped = box.clientWidth > 0 && box.scrollWidth > box.clientWidth + 1;
    let hint = box.previousElementSibling;
    if (!hint || !hint.classList.contains("hint")) {
      hint = el("p", { class: "hint", text: "표를 옆으로 밀면 나머지 열이 보입니다." });
      box.before(hint);
    }
    hint.hidden = !clipped;
  });
}

/* ---------- scoring board ---------- */
const BOARD = {
  cer_noparen: ["정규화 없음", ["bad", "good"]],
  cer_numnorm: ["숫자 TN 적용", ["good", "good"]],
  cer_nospace: ["괄호 속 영어 포함", ["bad", "bad"]],
};
const BOARD_MAX = 7; // percent, from zero; shared by all rules so bars move on one scale
const EXAMPLES = [
  ["11시 35분", "열한 시 삼십오 분"],
  ["비슈케크(Bishkek)의", "비슈케크의"],
];

function board(D) {
  const bars = $("board-bars"), parts = {};
  MODELS.forEach(m => {
    const fill = el("div", { class: `fill ${family(m)}` }), whisker = el("div", { class: "whisker" }), out = el("output");
    bars.append(el("div", { class: "score" }, el("span", { text: NAME[m].replace("Transcribe 2 (2B)", "Transcribe 2 2B") }),
      el("div", { class: "track" }, fill, whisker), out));
    parts[m] = { fill, whisker, out };
  });
  bars.append(el("div", { class: "score axis", "aria-hidden": "true" }, el("span"), el("div", { class: "ticks" },
    ...Array.from({ length: BOARD_MAX + 1 }, (_, v) => el("span", { style: `left:${(v / BOARD_MAX) * 100}%`, text: `${v}` }))), el("span")));
  function show(rule) {
    MODELS.forEach(m => {
      const c = D.ci[rule][m], at = v => (v * 100 * 100) / BOARD_MAX; // position in % of the track
      parts[m].fill.style.transform = `scaleX(${at(c.value) / 100})`;
      parts[m].whisker.style.left = `${at(c.ci[0])}%`;
      parts[m].whisker.style.width = `${at(c.ci[1]) - at(c.ci[0])}%`;
      parts[m].out.textContent = pct(c.value);
    });
    $("board-examples").replaceChildren(...EXAMPLES.map(([ref, hyp], i) => {
      const ok = BOARD[rule][1][i] === "good";
      return el("div", { class: "ex" },
        el("div", {}, el("span", { text: "정답" }), ref), el("div", {}, el("span", { text: "출력" }), hyp),
        el("div", { class: `verdict ${ok ? "good" : "bad"}`, text: ok ? "맞게 셈" : "틀리게 셈" }));
    }));
    $("board-rules").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.rule === rule));
  }
  for (const [key, [label]] of Object.entries(BOARD)) {
    const b = el("button", { type: "button", "data-rule": key, text: label });
    b.addEventListener("click", () => show(key));
    $("board-rules").append(b);
  }
  show("cer_noparen");
}

/* ---------- utterance explorer ---------- */
/* Marks come from the scorer: real errors, notation-only differences, missing text. */
function marked(hyp, [bad, form, gaps]) {
  const frag = document.createDocumentFragment();
  const chars = [...hyp], wrong = new Set(bad), same = new Set(form), missing = new Set(gaps);
  const kind = k => (wrong.has(k) ? "mark" : same.has(k) ? "u" : "");
  let run = "", current = "";
  const flush = () => {
    if (run) frag.append(current ? el(current, { text: run }) : document.createTextNode(run));
    run = "";
  };
  for (let k = 0; k <= chars.length; k++) {
    if (missing.has(k)) { flush(); frag.append(el("i", { class: "gap", title: "빠진 글자", text: "‸" })); }
    if (k === chars.length) break;
    if (kind(k) !== current) { flush(); current = kind(k); }
    run += chars[k];
  }
  flush();
  return frag;
}

function explorer(D) {
  const spreadOf = u => Math.max(...MODELS.map(m => u.num[m])) - Math.min(...MODELS.map(m => u.num[m]));
  const state = { filter: "diff", query: "", shown: 5 };
  const FILTERS = {
    diff: ["2B와 large-v3가 갈린 것", u => u.num.cohere2b !== u.num.whisper_v3],
    big: ["모델 간 차이가 큰 것", u => spreadOf(u) >= 0.05],
    particle: ["조사·어미에서 갈림", u => u.type === "particle"],
    word: ["단어에서 갈림", u => u.type === "word"],
    number: ["숫자 표기만 다른 곳이 있는 것", u => MODELS.some(m => u.marks[m][1].length)],
    gloss: ["괄호 병기에서 갈림", u => u.type === "gloss"],
    all: ["전체", () => true],
  };
  const sel = $("filter"), q = $("query"), host = $("utts"), more = $("more");
  for (const [k, [label, fn]] of Object.entries(FILTERS))
    sel.append(el("option", { value: k, text: `${label} (${D.utts.filter(fn).length})` }));

  function render() {
    const fn = FILTERS[state.filter][1];
    const list = D.utts.filter(u => fn(u) && (!state.query ||
      u.ref.includes(state.query) || u.id.includes(state.query) || MODELS.some(m => u.pred[m].includes(state.query))))
      .sort((a, b) => spreadOf(b) - spreadOf(a) || b.spread - a.spread || a.id.localeCompare(b.id));
    $("count").textContent = `${list.length}개 중 ${Math.min(state.shown, list.length)}개 표시`;
    host.replaceChildren(...list.slice(0, state.shown).map(u => {
      const box = el("div", { class: "utt" });
      box.append(el("p", { class: "file", text: `FLEURS ko_kr test/${u.id}.wav, 문장 id ${u.sid}, ${u.dur.toFixed(1)}초` }));
      box.append(el("audio", { controls: "", preload: "none", src: `audio/${u.id}.mp3`, "aria-label": `음성: ${u.ref}` }));
      box.append(el("div", { class: "line" }, el("b", { text: "정답" }), el("div", { text: u.ref })));
      MODELS.forEach(m => {
        const name = el("b", {}, el("span", { class: `key ${family(m)}` }), NAME[m],
          el("span", { class: "cer", text: `CER ${pct(u.cer[m], 1)}%` }));
        if (u.num[m] !== u.cer[m]) name.append(el("span", { class: "cer", text: `숫자 TN ${pct(u.num[m], 1)}%` }));
        box.append(el("div", { class: "line" }, name, el("div", {}, marked(u.pred[m], u.marks[m]))));
      });
      return box;
    }));
    more.hidden = list.length <= state.shown;
  }
  sel.addEventListener("change", () => { state.filter = sel.value; state.shown = 5; render(); });
  q.addEventListener("input", () => { state.query = q.value.trim(); state.shown = 5; render(); });
  more.addEventListener("click", () => { state.shown += 10; render(); });
  render();
}

/* ---------- page ---------- */
const RULES = [
  ["cer_noparen", "기본 CER", "괄호 속 영문, 문장부호, 띄어쓰기를 뺀 음절 단위"],
  ["cer_numnorm", "숫자 TN 적용 CER", "기본에서 ‘30’과 ‘삼십’을 같게 셈"],
  ["cer_plain", "숫자·영어 없는 257발화", "표기 차이가 끼어들지 않는 문장만"],
  ["cer_nospace", "병기 포함 CER", "(Bishkek) 같은 괄호 속 영어까지 적어야 맞음"],
  ["cer_whisper", "Whisper 정규화 CER", "Whisper의 BasicTextNormalizer 후 띄어쓰기 제거"],
  ["reported", "Cohere 발표값", "모델 카드의 FLEURS 한국어, 규칙 비공개"],
  ["cer_basic", "띄어쓰기 포함 CER", "띄어쓰기도 한 글자, 병기 포함"],
  ["swer_basic", "sWER", "정답의 띄어쓰기에 맞춘 어절 단위, 병기 포함"],
  ["wer_basic", "WER", "어절 단위, 띄어쓰기만 달라도 오류"],
  ["jer", "자모 오류율", "자음과 모음 단위"],
  ["ser", "문장 오류율", "한 글자라도 틀린 발화의 비율"],
];
const CATS = {
  word: "단어", particle: "조사·어미", number: "숫자 표기", latin: "영문 표기", gloss: "괄호 속 영문 병기",
};

fetch("data.json").then(r => r.json()).then(D => {
  const S = D.summary;
  const col = key => MODELS.map(m => S[m][key]);
  board(D);

  const scores = (host, keys, caption) => matrix($(host), keys.map(key => {
    const [, label, note] = RULES.find(r => r[0] === key);
    return {
      label, note, best: key === "reported" ? null : "min", primary: key === "cer_noparen",
      values: MODELS.map(m => key === "reported" ? D.reported[m] : key === "jer" || key === "ser" ? S[m][key] * 100 : D.ci[key][m].value * 100),
      fmt: v => v.toFixed(key === "ser" ? 1 : 2),
    };
  }), caption);
  scores("t-rules-main", ["cer_noparen", "cer_numnorm", "cer_plain"], "CER %");
  scores("t-rules-cond", ["cer_nospace", "cer_basic", "cer_whisper", "reported"], "CER %");
  scores("t-rules-unit", ["swer_basic", "wer_basic", "jer", "ser"], "오류율 %");

  const of = metric => D.pairs.filter(p => p.metric === metric);
  const all = of("cer_noparen"), num = of("cer_numnorm"), plain = of("cer_plain");
  const range = p => `${pct(p.diff)} (${pct(p.ci[0])} ~ ${pct(p.ci[1])})`;
  const label = p => `${SHORT[p.a]} − ${SHORT[p.b]}`;
  table($("t-pairs"), ["모델 쌍", "정규화 없음, 100글자당 (95% 구간)", "숫자 TN 적용", "숫자·영어 없는 257발화"],
    all.map((p, i) => [label(p), range(p), range(num[i]), range(plain[i])]));

  matrix($("m-cats"), Object.entries(CATS).map(([key, name]) => ({
    label: name, values: MODELS.map(m => D.categories[m][key]), fmt: v => `${v}`, best: "min",
  })), "틀린 글자 수");

  const gb = v => (v / 1024).toFixed(1);
  const resources = (host, caption, list) => matrix($(host),
    list.map(([name, key, fmt, best]) => ({ label: name, values: col(key), fmt, best, bar: true })), caption);
  resources("m-rate", "RTFx", [
    ["GPU, 한 건씩", "rtfx_b1", v => v.toFixed(0), "max"],
    ["GPU, 16건씩", "rtfx_b16", v => v.toFixed(0), "max"],
    ["CPU, 한 건씩", "cpu_rtfx", v => v.toFixed(1), "max"],
  ]);
  resources("m-time", "초", [
    ["3분 녹음, GPU", "long_gpu_s", v => v.toFixed(1), "min"],
    ["3분 녹음, CPU", "long_cpu_s", v => v.toFixed(0), "min"],
    ["발화 지연 p50", "latency_p50_s", v => v.toFixed(2), "min"],
    ["발화 지연 p90", "latency_p90_s", v => v.toFixed(2), "min"],
    ["모델 로드", "load_s", v => v.toFixed(1), "min"],
  ]);
  resources("m-res", "항목", [
    ["GPU 메모리, 한 건씩 (GB)", "vram_peak_b1_mb", gb, "min"],
    ["GPU 메모리, 16건씩 (GB)", "vram_peak_b16_mb", gb, "min"],
    ["CPU RAM (GB)", "ram_peak_cpu_mb", gb, "min"],
    ["가중치 크기 (GB)", "weights_bytes", v => (v / 1e9).toFixed(1), "min"],
    ["전력량 (Wh / 음성 1시간)", "wh_per_audio_hour_b1", v => v.toFixed(1), "min"],
  ]);

  const int = v => `${v}`;
  matrix($("t-stable"), [["16건씩에서 달라짐", "n_changed_b16"], ["반복 의심", "n_repetition"], ["빈 출력", "n_empty"]]
    .map(([label, key]) => ({ label, values: col(key), fmt: int })), "항목");
  matrix($("t-features"), [
    { label: "언어 자동 감지 CER %", values: MODELS.map(m => S[m].cer_autolang), fmt: v => pct(v), missing: "측정 안 함" },
    { label: "clean 모드 CER %", values: MODELS.map(m => S[m].cer_clean), fmt: v => pct(v) },
    { label: "clean에서 달라짐", values: MODELS.map(m => S[m].n_changed_clean), fmt: int },
  ], "항목");

  function draw() {
    const total = key => Math.round(S.whisper_v3[key] * S.whisper_v3.n_ref_chars) -
      Math.round(S.cohere2b[key] * S.cohere2b.n_ref_chars);
    const gap = total("cer_noparen"), rest = total("cer_numnorm");
    const particle = D.categories.whisper_v3.particle - D.categories.cohere2b.particle;
    rows($("f-gap"), [["숫자 표기", gap - rest], ["그 밖의 차이", rest], ["그중 조사·어미", particle]].map(([name, v]) => ({
      label: name, color: "var(--ink-2)", value: v, text: `${v}글자`, tip: `${name}\nlarge-v3가 2B보다 더 틀린 ${v}글자`,
    })), { fmt: v => Math.round(v), labelWidth: 100, label: "2B와 large-v3의 오류 글자 수 차이" });
    rows($("f-cpu"), MODELS.map(m => ({
      label: NAME[m], color: color(m), value: S[m].long_cpu_s, text: `${S[m].long_cpu_s.toFixed(0)}초`,
      tip: `${NAME[m]}\n3분 녹음, CPU ${S[m].long_cpu_s.toFixed(1)}초`,
    })), { fmt: v => Math.round(v), labelWidth: 120, label: "3분 녹음의 CPU 처리 시간" });
    forest($("c-pairs"), all.map((p, i) => ({
      label: label(p),
      series: [p, num[i]].map(q => ({ value: q.diff * 100, ci: q.ci.map(v => v * 100) })),
      tip: `${NAME[p.a]} − ${NAME[p.b]}\n정규화 없음 ${range(p)}\n숫자 TN ${range(num[i])}`,
    })));
  }
  draw();
  scrollHints();
  document.querySelectorAll("details").forEach(d => d.addEventListener("toggle", scrollHints));
  const fab = document.querySelector(".fab");
  fab.addEventListener("click", e => { if (e.target.closest("a")) fab.open = false; });
  addEventListener("keydown", e => { if (e.key === "Escape") fab.open = false; });
  addEventListener("pointerdown", e => { if (!fab.contains(e.target)) fab.open = false; });
  let width = innerWidth, timer;
  addEventListener("resize", () => {
    if (innerWidth === width) return;
    width = innerWidth;
    clearTimeout(timer);
    timer = setTimeout(() => { draw(); scrollHints(); }, 150);
  });
  explorer(D);
});
