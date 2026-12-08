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

/* Before and after number normalisation, one row per model. */
function dumbbell(host, items) {
  const W = Math.max(host.clientWidth, 280), narrow = W < 560;
  const left = narrow ? 0 : 150, rowH = narrow ? 46 : 32, H = items.length * rowH + 22;
  const max = niceMax(Math.max(...items.map(d => d.before)) * 1.15);
  const x = v => left + 6 + (v / max) * (W - left - 52);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "숫자 정규화 전후의 CER" });
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    svg.append(el("line", { class: i ? "grid" : "zero", x1: x(v), x2: x(v), y1: 0, y2: H - 20 }));
    svg.append(el("text", { class: "muted", x: x(v), y: H - 6, "text-anchor": "middle", text: +v.toFixed(2) }));
  }
  items.forEach((d, i) => {
    const y = i * rowH + (narrow ? 30 : 16);
    const g = el("g");
    g.append(el("text", { x: 0, y: narrow ? y - 14 : y + 4, text: d.label }));
    g.append(el("line", { x1: x(d.after), x2: x(d.before), y1: y, y2: y, stroke: d.color, "stroke-width": 2 }));
    g.append(el("circle", { cx: x(d.before), cy: y, r: 5, fill: "var(--bg)", stroke: d.color, "stroke-width": 2 }));
    g.append(el("circle", { cx: x(d.after), cy: y, r: 6, fill: d.color, stroke: "var(--bg)", "stroke-width": 2 }));
    g.append(el("text", { x: x(d.after) - 10, y: y + 4, "text-anchor": "end", text: d.after.toFixed(2) }));
    g.append(el("text", { class: "muted", x: x(d.before) + 10, y: y + 4, text: d.before.toFixed(2) }));
    hover(g, `${d.label}\n정규화 전 ${d.before.toFixed(2)}%\n정규화 후 ${d.after.toFixed(2)}%`);
    svg.append(g);
  });
  host.replaceChildren(svg);
}

/* Paired differences around zero. */
function forest(host, items) {
  const W = Math.max(host.clientWidth, 280), narrow = W < 560;
  const left = narrow ? 0 : 170, rowH = narrow ? 48 : 34, H = items.length * rowH + 40;
  const bound = niceMax(Math.max(...items.flatMap(d => d.ci.map(Math.abs))) * 1.05);
  const x = v => left + ((v + bound) / (2 * bound)) * (W - left - 8);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "모델 쌍의 CER 차이와 95% 신뢰구간" });
  [-bound, -bound / 2, 0, bound / 2, bound].forEach(v => {
    svg.append(el("line", { class: v ? "grid" : "zero", x1: x(v), x2: x(v), y1: 0, y2: H - 36 }));
    svg.append(el("text", { class: "muted", x: x(v), y: H - 22, "text-anchor": "middle", text: (v > 0 ? "+" : "") + v.toFixed(2) }));
  });
  svg.append(el("text", { class: "muted", x: x(-bound), y: H - 4, text: "← 앞 모델이 정확" }));
  svg.append(el("text", { class: "muted", x: x(bound), y: H - 4, "text-anchor": "end", text: "뒤 모델이 정확 →" }));
  items.forEach((d, i) => {
    const y = i * rowH + (narrow ? 32 : 16);
    const g = el("g");
    g.append(el("text", { x: 0, y: narrow ? y - 14 : y + 4, text: d.label }));
    g.append(el("line", { x1: x(d.ci[0]), x2: x(d.ci[1]), y1: y, y2: y, stroke: "var(--ink)", "stroke-width": 2 }));
    g.append(el("circle", { cx: x(d.value), cy: y, r: 5, fill: "var(--ink)", stroke: "var(--bg)", "stroke-width": 2 }));
    hover(g, d.tip);
    svg.append(g);
  });
  host.replaceChildren(svg);
}

/* Accuracy against speed, one labelled point per model. */
function scatter(host, S) {
  const W = Math.max(host.clientWidth, 280), H = 320, L = 40, B = 40, T = 14, R = 14;
  const xmax = niceMax(Math.max(...MODELS.map(m => S[m].rtfx_b1)) * 1.15);
  const ymax = niceMax(Math.max(...MODELS.map(m => S[m].cer_noparen * 100)) * 1.15);
  const x = v => L + (v / xmax) * (W - L - R), y = v => T + (1 - v / ymax) * (H - T - B);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "처리 속도와 CER" });
  for (let i = 0; i <= 4; i++) {
    const vx = (xmax / 4) * i, vy = (ymax / 4) * i;
    svg.append(el("line", { class: i ? "grid" : "zero", x1: x(vx), x2: x(vx), y1: T, y2: H - B }));
    svg.append(el("line", { class: i ? "grid" : "zero", x1: L, x2: W - R, y1: y(vy), y2: y(vy) }));
    svg.append(el("text", { class: "muted", x: x(vx), y: H - B + 16, "text-anchor": "middle", text: Math.round(vx) }));
    svg.append(el("text", { class: "muted", x: L - 6, y: y(vy) + 4, "text-anchor": "end", text: +vy.toFixed(2) }));
  }
  svg.append(el("text", { class: "muted", x: W - R, y: H - 4, "text-anchor": "end", text: "속도 RTFx (batch 1, 오른쪽이 빠름)" }));
  svg.append(el("text", { class: "muted", x: 0, y: 8, text: "CER %" }));
  const placed = [];
  [...MODELS].sort((a, b) => S[a].cer_noparen - S[b].cer_noparen).reverse().forEach(m => {
    const px = x(S[m].rtfx_b1), py = y(S[m].cer_noparen * 100);
    const flip = px > W * 0.6;
    let ly = py - 9;
    while (placed.some(p => Math.abs(p[1] - ly) < 14 && Math.abs(p[0] - px) < 140)) ly -= 14;
    placed.push([px, ly]);
    const g = el("g");
    g.append(el("circle", { cx: px, cy: py, r: 12, fill: "transparent" }));
    g.append(el("circle", { cx: px, cy: py, r: 6, fill: color(m), stroke: "var(--bg)", "stroke-width": 2 }));
    g.append(el("text", { x: px + (flip ? -8 : 8), y: ly, "text-anchor": flip ? "end" : "start", text: W < 560 ? SHORT[m] : NAME[m] }));
    hover(g, `${NAME[m]}\nCER ${pct(S[m].cer_noparen)}%\nRTFx ${S[m].rtfx_b1.toFixed(0)}`);
    svg.append(g);
  });
  host.replaceChildren(svg);
}

function table(host, head, body) {
  const t = el("table");
  t.append(el("thead", {}, el("tr", {}, ...head.map(h => el("th", { text: h, scope: "col" })))));
  const tb = el("tbody");
  body.forEach(cells => tb.append(el("tr", {}, ...cells.map((c, i) => {
    const td = el(i ? "td" : "th", i ? {} : { scope: "row" });
    if (c && c.model) td.append(el("span", { class: "key", style: `background:${color(c.model)}` }), NAME[c.model]);
    else if (c && c.best) { td.className = "best"; td.textContent = c.v; }
    else td.textContent = c ?? "";
    return td;
  }))));
  t.append(tb);
  host.replaceChildren(t);
}

function column(S, key, fmt, lower = true) {
  const values = MODELS.map(m => S[m][key]);
  const best = lower ? Math.min(...values) : Math.max(...values);
  return values.map(v => (v === best ? { best: true, v: fmt(v) } : fmt(v)));
}

/* ---------- utterance explorer ---------- */
const keep = ch => /[\p{L}\p{N}%]/u.test(ch);

function aligned(ref, hyp) {
  // skip Latin glosses like (Bishkek) on both sides, as the score does
  const norm = s => {
    const out = [];
    const masked = s.replace(/\([^()]*[A-Za-z][^()]*\)/g, g => " ".repeat(g.length));
    [...masked].forEach((ch, i) => { if (keep(ch)) out.push([ch.normalize("NFKC").toLowerCase(), i]); });
    return out;
  };
  const a = norm(ref), b = norm(hyp), n = a.length, m = b.length;
  const d = Array.from({ length: n + 1 }, (_, i) => { const r = new Array(m + 1).fill(0); r[0] = i; return r; });
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1][0] !== b[j - 1][0]));
  const bad = new Set(), gaps = new Set();
  let i = n, j = m;
  while (i || j) {
    if (i && j && d[i][j] === d[i - 1][j - 1] + (a[i - 1][0] !== b[j - 1][0])) {
      if (a[i - 1][0] !== b[j - 1][0]) bad.add(b[j - 1][1]);
      i--; j--;
    } else if (j && d[i][j] === d[i][j - 1] + 1) { bad.add(b[j - 1][1]); j--; }
    else { gaps.add(j < m ? b[j][1] : hyp.length); i--; }
  }
  const frag = document.createDocumentFragment();
  const chars = [...hyp];
  let run = "", marked = false;
  const flush = () => {
    if (run) frag.append(marked ? el("mark", { text: run }) : document.createTextNode(run));
    run = "";
  };
  for (let k = 0; k <= chars.length; k++) {
    if (gaps.has(k)) { flush(); frag.append(el("i", { class: "gap", title: "빠진 글자", text: "‸" })); }
    if (k === chars.length) break;
    if (bad.has(k) !== marked) { flush(); marked = bad.has(k); }
    run += chars[k];
  }
  flush();
  return frag;
}

function explorer(D) {
  const state = { filter: "diff", query: "", shown: 10 };
  const FILTERS = {
    diff: ["2B와 large-v3가 갈린 것", u => u.cer.cohere2b !== u.cer.whisper_v3],
    big: ["모델 간 차이가 큰 것", u => u.spread >= 0.05],
    particle: ["조사·어미에서 갈림", u => u.type === "particle"],
    word: ["단어에서 갈림", u => u.type === "word"],
    number: ["숫자 표기에서 갈림", u => u.type === "number"],
    gloss: ["괄호 병기에서 갈림", u => u.type === "gloss"],
    all: ["전체", () => true],
  };
  const sel = $("filter"), q = $("query"), host = $("utts"), more = $("more");
  for (const [k, [label, fn]] of Object.entries(FILTERS))
    sel.append(el("option", { value: k, text: `${label} (${D.utts.filter(fn).length})` }));

  function render() {
    const fn = FILTERS[state.filter][1];
    const list = D.utts.filter(u => fn(u) && (!state.query ||
      u.ref.includes(state.query) || MODELS.some(m => u.pred[m].includes(state.query))))
      .sort((a, b) => b.spread - a.spread || a.id.localeCompare(b.id));
    $("count").textContent = `${list.length}개 중 ${Math.min(state.shown, list.length)}개 표시`;
    host.replaceChildren(...list.slice(0, state.shown).map(u => {
      const box = el("div", { class: "utt" });
      box.append(el("audio", { controls: "", preload: "none", src: `audio/${u.id}.mp3`, "aria-label": `음성: ${u.ref}` }));
      box.append(el("div", { class: "line" }, el("b", { text: "정답" }), el("div", { text: u.ref })));
      MODELS.forEach(m => {
        const name = el("b", {}, el("span", { class: "key", style: `background:${color(m)}` }), NAME[m],
          el("span", { class: "cer", text: `CER ${pct(u.cer[m], 1)}%` }));
        box.append(el("div", { class: "line" }, name, el("div", {}, aligned(u.ref, u.pred[m]))));
      });
      return box;
    }));
    more.hidden = list.length <= state.shown;
  }
  sel.addEventListener("change", () => { state.filter = sel.value; state.shown = 10; render(); });
  q.addEventListener("input", () => { state.query = q.value.trim(); state.shown = 10; render(); });
  more.addEventListener("click", () => { state.shown += 20; render(); });
  render();
}

/* ---------- page ---------- */
const RULES = {
  cer_noparen: ["CER", "이 페이지의 주 지표입니다. 음절 단위 오류율이며 정답의 (Bishkek) 같은 괄호 속 영문 병기와 문장부호, 띄어쓰기는 빼고 셉니다."],
  cer_numnorm: ["숫자 정규화 CER", "‘30’과 ‘삼십’을 같은 것으로 셉니다. 그 밖의 조건은 주 지표와 같습니다."],
  cer_nospace: ["병기 포함 CER", "괄호 속 영문까지 받아 적어야 맞는 것으로 셉니다. 읽지 않았을 가능성이 큰 글자라 모든 모델의 값이 크게 올라갑니다."],
  cer_whisper: ["Whisper 정규화 CER", "Whisper의 BasicTextNormalizer를 쓴 뒤 띄어쓰기를 뺐습니다. 시험한 방식 중 발표값에 가장 가까웠지만 정확히 일치하지는 않습니다."],
  cer_plain: ["숫자·영어 없는 문장", "정답에 아라비아 숫자와 알파벳이 없는 257발화만 셌습니다. 표기 방식의 영향을 덜 받는 비교입니다."],
  cer_basic: ["띄어쓰기 포함 CER", "띄어쓰기도 한 글자로 셉니다. 괄호 병기도 포함합니다."],
  swer_basic: ["sWER", "정답의 띄어쓰기에 맞춘 뒤 어절 단위로 셉니다. 괄호 병기를 포함합니다."],
  wer_basic: ["WER", "어절 단위입니다. 띄어쓰기만 달라도 오류가 됩니다. 괄호 병기를 포함합니다."],
};
const CATS = {
  word: "단어", particle: "조사·어미", number: "숫자 표기", latin: "영문 표기", gloss: "괄호 속 영문 병기",
};

fetch("data.json").then(r => r.json()).then(D => {
  const S = D.summary;
  let rule = "cer_noparen";

  table($("t-summary"),
    ["모델", "CER %", "숫자 정규화 CER %", "GPU 속도 (RTFx)", "GPU 메모리 (GB)", "3분 녹음, CPU (초)"],
    (() => {
      const cols = [
        column(S, "cer_noparen", v => pct(v)),
        column(S, "cer_numnorm", v => pct(v)),
        column(S, "rtfx_b1", v => v.toFixed(0), false),
        column(S, "vram_peak_b1_mb", v => (v / 1024).toFixed(1)),
        column(S, "long_cpu_s", v => v.toFixed(0)),
      ];
      return MODELS.map((m, i) => [{ model: m }, ...cols.map(c => c[i])]);
    })());

  function accuracy() {
    $("rule-note").textContent = RULES[rule][1];
    const withCard = rule === "cer_whisper";
    $("card-key").hidden = !withCard;
    rows($("c-cer"), MODELS.map(m => {
      const c = D.ci[rule][m];
      return {
        label: NAME[m], color: color(m), value: c.value * 100, ci: c.ci.map(v => v * 100),
        ref: withCard ? D.reported[m] : null, text: pct(c.value),
        tip: `${NAME[m]}\n${pct(c.value)}%\n95% 구간 ${pct(c.ci[0])} ~ ${pct(c.ci[1])}` +
          (withCard ? `\nCohere 발표 ${D.reported[m]}%` : ""),
      };
    }), { bars: false, fmt: v => +v.toFixed(2), label: "모델별 오류율과 95% 신뢰구간" });
    document.querySelectorAll("#rules button").forEach(b => b.setAttribute("aria-pressed", b.dataset.rule === rule));
  }
  for (const [key, [label]] of Object.entries(RULES)) {
    const b = el("button", { type: "button", "data-rule": key, text: label });
    b.addEventListener("click", () => { rule = key; accuracy(); });
    $("rules").append(b);
  }
  table($("t-rules"), ["모델", "CER", "숫자 정규화", "병기 포함", "Whisper식", "숫자·영어 없음", "띄어쓰기 포함", "sWER", "WER", "자모", "문장"],
    MODELS.map(m => [{ model: m }, ...Object.keys(RULES).map(k => pct(D.ci[k][m].value)),
      pct(S[m].jer), pct(S[m].ser, 1)]));

  function diffs() {
    [["cer_noparen", "c-pairs"], ["cer_numnorm", "c-pairs-numnorm"]].forEach(([metric, id]) => forest($(id),
      D.pairs.filter(p => p.metric === metric).map(p => ({
      label: `${SHORT[p.a]} − ${SHORT[p.b]}`,
      value: p.diff * 100, ci: p.ci.map(v => v * 100),
      tip: `${NAME[p.a]} − ${NAME[p.b]}\n차이 ${pct(p.diff)}%p\n95% 구간 ${pct(p.ci[0])} ~ ${pct(p.ci[1])}\n` +
        `발화별: 앞이 나음 ${p.a_better}, 뒤가 나음 ${p.b_better}, 같음 ${p.tie}`,
      }))));
    const range = p => `${pct(p.diff)} (${pct(p.ci[0])} ~ ${pct(p.ci[1])})`;
    const of = m => D.pairs.filter(p => p.metric === m);
    const all = of("cer_noparen"), num = of("cer_numnorm"), plain = of("cer_plain");
    table($("t-pairs"), ["모델 쌍", "전체, %p (95% 구간)", "숫자 정규화 후", "숫자·영어 없는 257발화"],
      all.map((p, i) => [`${SHORT[p.a]} − ${SHORT[p.b]}`, range(p), range(num[i]), range(plain[i])]));
  }

  function categories() {
    const max = niceMax(Math.max(...MODELS.flatMap(m => Object.values(D.categories[m]))) * 1.05);
    $("c-cats").replaceChildren(...Object.entries(CATS).map(([key, label]) => {
      const wrap = el("div");
      wrap.append(el("h3", { text: label }), el("div"));
      return wrap;
    }));
    [...$("c-cats").children].forEach((wrap, i) => {
      const key = Object.keys(CATS)[i];
      rows(wrap.lastChild, MODELS.map(m => ({
        label: NAME[m], color: color(m), value: D.categories[m][key], text: D.categories[m][key],
        tip: `${NAME[m]}\n${CATS[key]} 오류 ${D.categories[m][key]}글자`,
      })), { max, fmt: v => Math.round(v), label: `${CATS[key]} 오류 글자 수` });
    });
    table($("t-cats"), ["모델", ...Object.values(CATS), "합계"], MODELS.map(m => [{ model: m },
      ...Object.keys(CATS).map(k => D.categories[m][k]),
      Object.values(D.categories[m]).reduce((a, b) => a + b, 0)]));
  }

  function speed() {
    scatter($("c-scatter"), S);
    const panels = [
      ["GPU 속도, batch 16 (RTFx, 길수록 빠름)", "rtfx_b16", v => v.toFixed(0)],
      ["GPU 메모리, batch 1 (GB)", "vram_peak_b1_mb", v => (v / 1024).toFixed(1), 1024],
      ["GPU 메모리, batch 16 (GB)", "vram_peak_b16_mb", v => (v / 1024).toFixed(1), 1024],
      ["3분 녹음 처리, GPU (초)", "long_gpu_s", v => v.toFixed(1)],
      ["3분 녹음 처리, CPU (초)", "long_cpu_s", v => v.toFixed(0)],
      ["CPU 속도 (RTFx, 길수록 빠름)", "cpu_rtfx", v => v.toFixed(1)],
      ["GPU 전력량, batch 1 (Wh / 음성 1시간)", "wh_per_audio_hour_b1", v => v.toFixed(1)],
    ];
    $("c-speed").replaceChildren(...panels.map(([title]) => el("div", {}, el("h3", { text: title }), el("div"))));
    panels.forEach(([title, key, fmt, scale = 1], i) => {
      rows($("c-speed").children[i].lastChild, MODELS.map(m => ({
        label: NAME[m], color: color(m), value: S[m][key] / scale, text: fmt(S[m][key]),
        tip: `${NAME[m]}\n${title}: ${fmt(S[m][key])}`,
      })), { fmt: v => +v.toFixed(1), label: title });
    });
  }
  table($("t-speed"), ["모델", "가중치 (GB)", "지연 p50 (초)", "p90", "p99", "CPU RAM (GB)", "모델 로드 (초)"],
    MODELS.map(m => [{ model: m }, (S[m].weights_bytes / 1e9).toFixed(1), S[m].latency_p50_s.toFixed(2),
      S[m].latency_p90_s.toFixed(2), S[m].latency_p99_s.toFixed(2), (S[m].ram_peak_cpu_mb / 1024).toFixed(1),
      S[m].load_s.toFixed(1)]));

  table($("t-stability"), ["모델", "batch 16에서 달라짐", "자동 감지 CER %", "clean CER %",
    "clean에서 달라짐", "반복 의심", "빈 출력"],
    MODELS.map(m => [{ model: m }, S[m].n_changed_b16,
      S[m].cer_autolang == null ? "측정 안 함" : pct(S[m].cer_autolang),
      S[m].cer_clean == null ? "기능 없음" : pct(S[m].cer_clean),
      S[m].n_changed_clean ?? "기능 없음", S[m].n_repetition, S[m].n_empty]));

  function findings() {
    dumbbell($("f-numnorm"), MODELS.map(m => ({
      label: NAME[m], color: color(m), before: S[m].cer_noparen * 100, after: S[m].cer_numnorm * 100,
    })));
    const total = key => Math.round(S.whisper_v3[key] * S.whisper_v3.n_ref_chars) -
      Math.round(S.cohere2b[key] * S.cohere2b.n_ref_chars);
    const all = total("cer_noparen"), rest = total("cer_numnorm");
    const particle = D.categories.whisper_v3.particle - D.categories.cohere2b.particle;
    rows($("f-gap"), [["숫자 표기", all - rest], ["그 밖의 차이", rest], ["└ 조사·어미", particle]].map(([label, v]) => ({
      label, color: "var(--ink-2)", value: v, text: `${v}글자`, tip: `${label}\nlarge-v3가 2B보다 더 틀린 ${v}글자`,
    })), { fmt: v => Math.round(v), labelWidth: 100, label: "2B와 large-v3의 오류 글자 수 차이" });
    rows($("f-cpu"), MODELS.map(m => ({
      label: NAME[m], color: color(m), value: S[m].long_cpu_s, text: `${S[m].long_cpu_s.toFixed(0)}초`,
      tip: `${NAME[m]}\n3분 녹음, CPU ${S[m].long_cpu_s.toFixed(1)}초`,
    })), { fmt: v => Math.round(v), label: "3분 녹음의 CPU 처리 시간" });
  }

  const draw = () => { findings(); accuracy(); diffs(); categories(); speed(); };
  draw();
  let width = innerWidth, timer;
  addEventListener("resize", () => {
    if (innerWidth === width) return;
    width = innerWidth;
    clearTimeout(timer);
    timer = setTimeout(draw, 150);
  });
  explorer(D);
});
