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
const hideTip = () => (tip.style.display = "none");
/* Tooltips are for a mouse only. On touch screens they stuck to the page, and every value is also on the chart or in a table. */
const canHover = matchMedia("(hover: hover) and (pointer: fine)");
function hover(node, text) {
  node.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse" || !canHover.matches) return;
    tip.textContent = text;
    tip.style.display = "block";
    tip.style.left = Math.max(8, Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8)) + "px";
    tip.style.top = e.clientY + 14 + "px";
  });
  node.addEventListener("pointerleave", hideTip);
}
addEventListener("scroll", hideTip, { passive: true, capture: true });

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

/* One CER bar per model and scoring rule, with its 95% confidence interval as capped error bars. */
function modelBars(host, items) {
  const W = Math.max(host.clientWidth, 280), narrow = W < 560;
  const left = narrow ? 0 : 150, right = 44, barH = 14, gap = 4;
  const groupH = (narrow ? 20 : 0) + 2 * barH + gap + 18, H = items.length * groupH + 36;
  const max = Math.ceil(Math.max(...items.flatMap(d => d.series.map(s => s.ci[1]))));
  const x = v => left + (v / max) * (W - left - right);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "모델별 CER과 95% 신뢰구간" });
  for (let v = 0; v <= max; v++) {
    svg.append(el("line", { class: v ? "grid" : "zero", x1: x(v), x2: x(v), y1: 0, y2: H - 32 }));
    svg.append(el("text", { class: "muted", x: x(v), y: H - 18, "text-anchor": "middle", text: `${v}` }));
  }
  svg.append(el("text", { class: "muted", x: x(max / 2), y: H - 2, "text-anchor": "middle", text: "CER (%), 낮을수록 정확" }));
  items.forEach((d, i) => {
    const top = i * groupH + (narrow ? 20 : 4);
    svg.append(el("text", { x: 0, y: narrow ? top - 6 : top + barH + 6, text: d.label }));
    d.series.forEach((s, k) => {
      const y = top + k * (barH + gap), mid = y + barH / 2, g = el("g");
      g.append(el("rect", { x: x(0), y, width: x(s.value) - x(0), height: barH, fill: d.color, "fill-opacity": k ? 0.4 : 1 }));
      const whisker = el("g", { stroke: "var(--ink)", "stroke-width": 1.5 });
      whisker.append(el("line", { x1: x(s.ci[0]), x2: x(s.ci[1]), y1: mid, y2: mid }));
      s.ci.forEach(v => whisker.append(el("line", { x1: x(v), x2: x(v), y1: mid - 4, y2: mid + 4 })));
      g.append(whisker);
      g.append(el("text", { x: x(s.ci[1]) + 6, y: mid + 4, text: s.value.toFixed(2) }));
      hover(g, s.tip);
      svg.append(g);
    });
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

/* Right-edge marker for the section on screen, and a way back to the top. */
function whereAmI() {
  const links = [...document.querySelectorAll(".rail a")];
  const targets = links.map(a => document.querySelector(a.getAttribute("href")));
  const totop = document.querySelector(".totop"), here = document.querySelector(".here");
  let queued = false;
  function update() {
    queued = false;
    const line = innerHeight * 0.35;
    const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    let current = 0;
    targets.forEach((t, i) => { if (t.getBoundingClientRect().top <= line) current = i; });
    if (atEnd) current = links.length - 1;
    links.forEach((a, i) => (i === current ? a.setAttribute("aria-current", "location") : a.removeAttribute("aria-current")));
    totop.classList.toggle("shown", scrollY > innerHeight);
    here.textContent = links[current].textContent;
    here.classList.toggle("shown", scrollY > innerHeight);
  }
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener("resize", update);
  update();
}

/* Error characters per model, stacked by kind. */
const KINDS = ["word", "particle", "number", "latin", "gloss"];
function stacked(host, cats) {
  const W = Math.max(host.clientWidth, 280), narrow = W < 560;
  const left = narrow ? 68 : 140, right = 44, rowH = 36, H = MODELS.length * rowH + 24;
  const total = m => KINDS.reduce((sum, k) => sum + cats[m][k], 0);
  const max = niceMax(Math.max(...MODELS.map(total)));
  const x = v => left + (v / max) * (W - left - right);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "모델별 오류 글자 수와 종류" });
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    svg.append(el("line", { class: i ? "grid" : "zero", x1: x(v), x2: x(v), y1: 0, y2: H - 20 }));
    svg.append(el("text", { class: "muted", x: x(v), y: H - 6, "text-anchor": "middle", text: `${v}` }));
  }
  MODELS.forEach((m, i) => {
    const y = i * rowH + 8;
    svg.append(el("text", { x: 0, y: y + 14, text: narrow ? SHORT[m] : NAME[m] }));
    let from = 0;
    KINDS.forEach(k => {
      const n = cats[m][k];
      const seg = el("rect", { x: x(from) + 1, y, width: Math.max(x(from + n) - x(from) - 2, 1), height: 20, fill: `var(--c-${k})` });
      hover(seg, `${NAME[m]}\n${CATS[k]} ${n}글자`);
      svg.append(seg);
      from += n;
    });
    svg.append(el("text", { x: x(from) + 6, y: y + 14, text: `${from}` }));
  });
  host.replaceChildren(svg);
}

/* CER against one cost, both axes from zero. cost: {key, label, scale, digits} */
const SPEEDS = [
  { key: "rtfx_b1", label: "GPU, 한 건씩", axis: "속도 RTFx" },
  { key: "rtfx_b16", label: "GPU, 16건씩", axis: "속도 RTFx" },
  { key: "cpu_rtfx", label: "CPU, 한 건씩", axis: "속도 RTFx" },
];
const COSTS = [
  { key: "vram_peak_b1_mb", label: "GPU 메모리, 한 건씩", axis: "GPU 메모리 GB", scale: 1024 },
  { key: "vram_peak_b16_mb", label: "GPU 메모리, 16건씩", axis: "GPU 메모리 GB", scale: 1024 },
  { key: "ram_peak_cpu_mb", label: "CPU RAM", axis: "CPU RAM GB", scale: 1024 },
  { key: "weights_bytes", label: "가중치 크기", axis: "가중치 GB", scale: 1e9 },
  { key: "wh_per_audio_hour_b1", label: "전력량", axis: "Wh / 음성 1시간" },
];
function tradeoff(host, S, { key, axis, scale = 1 }) {
  const W = Math.max(host.clientWidth, 280), H = 300, L = 36, B = 36, T = 16, R = 16;
  const value = m => S[m][key] / scale;
  const xmax = niceMax(Math.max(...MODELS.map(value)) * 1.2);
  const ymax = niceMax(Math.max(...MODELS.map(m => S[m].cer_noparen * 100)) * 1.1);
  const x = v => L + (v / xmax) * (W - L - R), y = v => T + (1 - v / ymax) * (H - T - B);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `CER과 ${axis}` });
  for (let i = 0; i <= 4; i++) {
    const vx = (xmax / 4) * i, vy = (ymax / 4) * i;
    svg.append(el("line", { class: i ? "grid" : "zero", x1: x(vx), x2: x(vx), y1: T, y2: H - B }));
    svg.append(el("line", { class: i ? "grid" : "zero", x1: L, x2: W - R, y1: y(vy), y2: y(vy) }));
    svg.append(el("text", { class: "muted", x: x(vx), y: H - B + 16, "text-anchor": "middle", text: `${+vx.toFixed(2)}` }));
    svg.append(el("text", { class: "muted", x: L - 6, y: y(vy) + 4, "text-anchor": "end", text: `${+vy.toFixed(2)}` }));
  }
  svg.append(el("text", { class: "muted", x: W - R, y: H - 4, "text-anchor": "end", text: axis }));
  svg.append(el("text", { class: "muted", x: 0, y: 10, text: "CER %" }));
  MODELS.forEach(m => {
    const px = x(value(m)), py = y(S[m].cer_noparen * 100), flip = px > W * 0.7;
    const g = el("g");
    g.append(el("circle", { cx: px, cy: py, r: 12, fill: "transparent" }));
    g.append(el("circle", { cx: px, cy: py, r: 6, fill: color(m), stroke: "var(--bg)", "stroke-width": 2 }));
    g.append(el("text", { x: px + (flip ? -10 : 10), y: py - 6, "text-anchor": flip ? "end" : "start", text: SHORT[m] }));
    hover(g, `${NAME[m]}
CER ${pct(S[m].cer_noparen)}%
${axis} ${value(m).toFixed(1)}`);
    svg.append(g);
  });
  host.replaceChildren(svg);
}

/* Buttons that pick which cost the scatter shows; returns a redraw function. */
function chooser(buttons, host, S, options) {
  let current = options[0];
  const draw = () => tradeoff(host, S, current);
  options.forEach(option => {
    const button = el("button", { type: "button", "aria-pressed": option === current, text: option.label });
    button.addEventListener("click", () => {
      current = option;
      buttons.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b === button));
      draw();
    });
    buttons.append(button);
  });
  return draw;
}

/* Where each family cuts the long clip, on one time axis. Rows are processing steps. */
function chunkDiagram(host, data) {
  const W = Math.max(host.clientWidth, 280), L = 8, R = 8, rowH = 22, barH = 16;
  const total = data.audio_s, x = t => L + (Math.min(t, total) / total) * (W - L - R);
  const starts = data.whisper_window_starts_s, lengths = data.cohere_chunks_s;
  const topW = 28, bottomW = topW + starts.length * rowH, topC = bottomW + 52, axis = topC + barH + 12;
  const svg = el("svg", { viewBox: `0 0 ${W} ${axis + 24}`, role: "img",
    "aria-label": `Whisper는 30초 창 ${starts.length}개를 차례대로, Transcribe 2는 ${lengths.length}조각을 한 번에 처리` });
  for (let t = 0; t <= 150; t += 30) {
    svg.append(el("line", { class: "grid", x1: x(t), x2: x(t), y1: topW - 4, y2: axis }));
    svg.append(el("text", { class: "muted", x: x(t), y: axis + 16, "text-anchor": t ? "middle" : "start", text: `${t}초` }));
  }
  svg.append(el("text", { x: L, y: 12, "font-weight": 700, text: `Whisper: 창 ${starts.length}개, 위에서부터 차례대로` }));
  starts.forEach((start, i) => {
    const y = topW + i * rowH, next = starts[i + 1] ?? total;
    const end = Math.min(start + data.whisper_window_s, total);
    const g = el("g");
    // solid: text kept from this window; outline: read now and read again by the next window
    g.append(el("rect", { x: x(start), y, width: Math.max(x(next) - x(start), 2), height: barH, rx: 2, fill: "var(--whisper)" }));
    if (end > next) g.append(el("rect", { x: x(next), y, width: x(end) - x(next), height: barH, rx: 2, fill: "var(--whisper)", "fill-opacity": 0.18, stroke: "var(--whisper)", "stroke-dasharray": "4 3" }));
    const left = x(start) > W / 2;
    g.append(el("text", { x: left ? x(start) - 6 : x(end) + 6, y: y + 12, "text-anchor": left ? "end" : "start", text: `${i + 1}` }));
    hover(g, `창 ${i + 1}\n${start.toFixed(1)}초부터 ${end.toFixed(1)}초까지 읽음`);
    svg.append(g);
  });
  svg.append(el("text", { x: L, y: topC - 12, "font-weight": 700, text: `Transcribe 2: ${lengths.length}조각을 동시에` }));
  let from = 0;
  lengths.forEach((length, i) => {
    const g = el("g");
    g.append(el("rect", { x: x(from) + 1, y: topC, width: Math.max(x(from + length) - x(from) - 2, 2), height: barH, rx: 2, fill: "var(--cohere)" }));
    g.append(el("text", { x: (x(from) + x(from + length)) / 2, y: topC + 12, "text-anchor": "middle", style: "fill: var(--bg); stroke: none", text: `${i + 1}` }));
    hover(g, `조각 ${i + 1}\n길이 ${length.toFixed(1)}초`);
    svg.append(g);
    from += length;
  });
  host.replaceChildren(svg);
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

/* ---------- page ---------- */
const RULES = [
  ["cer_noparen", "기본 CER", "괄호 속 영문, 문장부호, 띄어쓰기를 뺀 음절 단위"],
  ["cer_numnorm", "숫자 TN 적용 CER", "기본에서 ‘30’과 ‘삼십’을 같게 셈"],
  ["cer_plain", "숫자·영어 없는 257발화", "표기 차이가 끼어들지 않는 문장만"],
  ["cer_nospace", "병기 포함 CER", "(Bishkek) 같은 괄호 속 영어까지 적어야 맞음"],
  ["cer_whisper", "Whisper 정규화 CER", "Whisper의 BasicTextNormalizer 후 띄어쓰기 제거"],
  ["reported", "Cohere 발표값", "모델 카드의 FLEURS 한국어, 규칙 비공개"],
  ["read_aloud", "읽은 괄호만 남긴 CER", "네 모델이 모두 적지 않은 괄호만 지움"],
  ["kocer", "kocer CER", "kocer 0.5.3, 괄호 속 영문 제거. 숫자와 영문 약어 읽기 인정"],
  ["kocer_default", "kocer 기본 설정", "괄호를 지우지 않음"],
  ["cer_basic", "띄어쓰기 포함 CER", "띄어쓰기도 한 글자, 병기 포함"],
  ["swer_basic", "sWER", "정답의 띄어쓰기에 맞춘 어절 단위, 병기 포함"],
  ["wer_basic", "WER", "어절 단위, 띄어쓰기만 달라도 오류"],
  ["jer", "자모 오류율", "자음과 모음 단위"],
  ["ser", "문장 오류율", "한 글자라도 틀린 발화의 비율"],
];
const CATS = {
  word: "단어", particle: "조사·어미", number: "숫자 표기", latin: "영문 표기", gloss: "괄호 속 영문 병기",
};

fetch("data.json", { cache: "no-cache" }).then(r => r.json()).then(D => {
  const S = D.summary;
  const col = key => MODELS.map(m => S[m][key]);
  board(D);

  const scores = (host, keys, caption) => matrix($(host), keys.map(key => {
    const [, label, note] = RULES.find(r => r[0] === key);
    return {
      label, note, best: key === "reported" ? null : "min", primary: key === "cer_noparen",
      values: MODELS.map(m => key === "reported" ? D.reported[m] : D.extra[key] ? D.extra[key][m] * 100 : key === "jer" || key === "ser" ? S[m][key] * 100 : D.ci[key][m].value * 100),
      fmt: v => v.toFixed(key === "ser" ? 1 : 2),
    };
  }), caption);
  scores("t-rules-main", ["cer_noparen", "cer_numnorm", "cer_plain"], "CER %");
  scores("t-rules-cond", ["cer_nospace", "cer_basic", "cer_whisper", "read_aloud", "kocer", "kocer_default", "reported"], "CER %");
  scores("t-rules-unit", ["swer_basic", "wer_basic", "jer", "ser"], "오류율 %");

  matrix($("t-ranks"), [["cer_noparen", "기본 CER"], ["cer_numnorm", "숫자 TN 적용"], ["cer_plain", "숫자·영어 없는 257발화"],
    ["cer_nospace", "병기 포함"], ["cer_basic", "띄어쓰기 포함"], ["cer_whisper", "Whisper 정규화"], ["swer_basic", "sWER"], ["wer_basic", "WER"]]
    .map(([key, label]) => ({
      label, values: MODELS.map(m => D.ranks[key][m]), best: null,
      fmt: ([rank, lo, hi]) => (lo === hi ? `${rank}위` : `${rank}위 (${lo}~${hi})`),
    })), "순위");

  const of = metric => D.pairs.filter(p => p.metric === metric);
  const all = of("cer_noparen"), num = of("cer_numnorm"), plain = of("cer_plain");
  const range = p => `${p.diff > 0 ? "+" : ""}${pct(p.diff)} (${pct(p.ci[0])} ~ ${pct(p.ci[1])})`;
  const label = p => `${SHORT[p.a]} − ${SHORT[p.b]}`;
  table($("t-pairs"), ["비교 (앞 − 뒤)", "정규화 없음", "숫자 TN 적용", "숫자·영어 없는 257발화"],
    all.map((p, i) => [label(p), range(p), range(num[i]), range(plain[i])]));

  matrix($("m-cats"), Object.entries(CATS).map(([key, name]) => ({
    label: name, values: MODELS.map(m => D.categories[m][key]), fmt: v => `${v}`, best: "min",
  })), "틀린 글자 수");

  const gb = v => (v / 1024).toFixed(1);
  const GROUPS = {
    "g-rate": [["GPU, 한 건씩", "rtfx_b1", v => v.toFixed(0)], ["GPU, 16건씩", "rtfx_b16", v => v.toFixed(0)],
      ["CPU, 한 건씩", "cpu_rtfx", v => v.toFixed(1)]],
    "g-long": [["GPU (RTX 4090)", "long_gpu_s", v => `${v.toFixed(1)}초`], ["CPU (8스레드)", "long_cpu_s", v => `${v.toFixed(0)}초`]],
    "g-res": [["GPU 메모리, 한 건씩 (GB)", "vram_peak_b1_mb", gb, 1024], ["GPU 메모리, 16건씩 (GB)", "vram_peak_b16_mb", gb, 1024],
      ["CPU RAM (GB)", "ram_peak_cpu_mb", gb, 1024], ["가중치 크기 (GB)", "weights_bytes", v => (v / 1e9).toFixed(1), 1e9],
      ["GPU 전력량 (Wh / 음성 1시간)", "wh_per_audio_hour_b1", v => v.toFixed(1)]],
  };
  function barCharts() {
    for (const [host, list] of Object.entries(GROUPS)) {
      $(host).replaceChildren(...list.map(([title]) => el("div", {}, el("h4", { text: title }), el("div"))));
      list.forEach(([title, key, fmt, scale = 1], i) => rows($(host).children[i].lastChild, MODELS.map(m => ({
        label: SHORT[m], color: color(m), value: S[m][key] / scale, text: fmt(S[m][key]),
        tip: `${NAME[m]}\n${title}: ${fmt(S[m][key])}`,
      })), { fmt: v => +v.toFixed(1), labelWidth: 68, label: title }));
    }
  }
  matrix($("m-time"), [["발화 지연 p50 (초)", "latency_p50_s", 2], ["발화 지연 p90 (초)", "latency_p90_s", 2],
    ["발화 지연 p99 (초)", "latency_p99_s", 2], ["모델 로드 (초)", "load_s", 1]]
    .map(([label, key, digits]) => ({ label, values: col(key), fmt: v => v.toFixed(digits), best: "min" })), "항목");
  matrix($("t-style"), [
    { label: "마침표로 끝난 발화 (382개 중)", values: MODELS.map(m => D.style[m].punct), fmt: v => `${v}` },
    { label: "쉼표를 쓴 발화", values: MODELS.map(m => D.style[m].comma), fmt: v => `${v}` },
    { label: "숫자를 숫자로 적음 (86개 중)", values: MODELS.map(m => D.style[m].digits), fmt: v => `${v}` },
  ], "출력 습관");
  const int = v => `${v}`;
  matrix($("t-stable"), [["16건씩에서 달라짐", "n_changed_b16"], ["반복 의심", "n_repetition"], ["빈 출력", "n_empty"]]
    .map(([label, key]) => ({ label, values: col(key), fmt: int })), "항목");
  matrix($("t-features"), [
    { label: "언어 자동 감지 CER %", values: MODELS.map(m => S[m].cer_autolang), fmt: v => pct(v), missing: "측정 안 함" },
    { label: "clean 모드 CER %", values: MODELS.map(m => S[m].cer_clean), fmt: v => pct(v) },
    { label: "clean에서 달라짐", values: MODELS.map(m => S[m].n_changed_clean), fmt: int },
  ], "항목");

  const drawSpeed = chooser($("trade-rules"), $("c-trade"), S, SPEEDS);
  const drawCost = chooser($("cost-rules"), $("c-cost"), S, COSTS);
  function draw() {
    barCharts();
    chunkDiagram($("d-chunks"), D.chunks);
    stacked($("c-stack"), D.categories);
    drawSpeed();
    drawCost();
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
    modelBars($("c-models"), MODELS.map(m => ({
      label: NAME[m], color: color(m),
      series: [["cer_noparen", "정규화 없음"], ["cer_numnorm", "숫자 TN 적용"]].map(([key, name]) => {
        const v = D.ci[key][m];
        return {
          value: v.value * 100, ci: v.ci.map(u => u * 100),
          tip: `${NAME[m]}, ${name}
CER ${pct(v.value)}%
95% 신뢰구간 ${pct(v.ci[0])} ~ ${pct(v.ci[1])}`,
        };
      }),
    })));
  }
  draw();
  scrollHints();
  document.querySelectorAll("details").forEach(d => d.addEventListener("toggle", scrollHints));
  whereAmI();
  let width = innerWidth, timer;
  addEventListener("resize", () => {
    if (innerWidth === width) return;
    width = innerWidth;
    clearTimeout(timer);
    timer = setTimeout(() => { draw(); scrollHints(); }, 150);
  });
});
