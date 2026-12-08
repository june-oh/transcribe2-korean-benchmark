// Astryx components for the parts of the page that need controls: theme switch and the sample browser.
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Theme } from '@astryxdesign/core/theme';
import { Card } from '@astryxdesign/core/Card';
import { Blockquote } from '@astryxdesign/core/Blockquote';
import { Selector } from '@astryxdesign/core/Selector';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import snippets from './snippets.json';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

const MODELS = ['cohere2b', 'nano', 'whisper_v3', 'whisper_turbo'];
const NAME = {
  cohere2b: 'Transcribe 2 (2B)', nano: 'Transcribe 2 Nano',
  whisper_v3: 'Whisper large-v3', whisper_turbo: 'Whisper turbo',
};
const family = (m) => (m.startsWith('whisper') ? 'whisper' : 'cohere');
const pct = (v) => (v * 100).toFixed(1);
const spread = (u) => Math.max(...MODELS.map((m) => u.num[m])) - Math.min(...MODELS.map((m) => u.num[m]));

const FILTERS = {
  diff: ['2B와 large-v3가 갈린 것', (u) => u.num.cohere2b !== u.num.whisper_v3],
  big: ['모델 간 차이가 큰 것', (u) => spread(u) >= 0.05],
  particle: ['조사·어미에서 갈림', (u) => u.type === 'particle'],
  word: ['단어에서 갈림', (u) => u.type === 'word'],
  number: ['숫자 표기만 다른 곳이 있는 것', (u) => MODELS.some((m) => u.marks[m][1].length)],
  gloss: ['괄호 병기에서 갈림', (u) => u.type === 'gloss'],
  all: ['전체', () => true],
};

/* Marks come from the scorer: real errors, notation-only differences, missing text. */
function Marked({ text, marks: [bad, form, gaps] }) {
  const chars = [...text];
  const wrong = new Set(bad);
  const same = new Set(form);
  const missing = new Set(gaps);
  const kind = (k) => (wrong.has(k) ? 'mark' : same.has(k) ? 'u' : 'span');
  const out = [];
  let run = '';
  let current = 'span';
  const flush = () => {
    if (!run) return;
    const Tag = current;
    out.push(<Tag key={out.length}>{run}</Tag>);
    run = '';
  };
  for (let k = 0; k <= chars.length; k++) {
    if (missing.has(k)) {
      flush();
      out.push(<i className="gap" title="빠진 글자" key={out.length}>‸</i>);
    }
    if (k === chars.length) break;
    if (kind(k) !== current) {
      flush();
      current = kind(k);
    }
    run += chars[k];
  }
  flush();
  return out;
}

function Utterance({ u }) {
  return (
    <Card padding={4}>
      <p className="file">{`FLEURS ko_kr test/${u.id}.wav, 문장 id ${u.sid}, ${u.dur.toFixed(1)}초`}</p>
      <audio controls preload="none" src={`audio/${u.id}.mp3`} aria-label={`음성: ${u.ref}`} />
      <div className="who">정답</div>
      <Blockquote>{u.ref}</Blockquote>
      {MODELS.map((m) => (
        <div key={m}>
          <div className="who">
            <span className={`key ${family(m)}`} />
            {NAME[m]}
            <small>
              CER {pct(u.cer[m])}%{u.num[m] !== u.cer[m] ? `, 숫자 TN ${pct(u.num[m])}%` : ''}
            </small>
          </div>
          <Blockquote>
            <Marked text={u.pred[m]} marks={u.marks[m]} />
          </Blockquote>
        </div>
      ))}
    </Card>
  );
}

function Explorer({ utts }) {
  const [filter, setFilter] = useState('diff');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(5);
  const options = useMemo(
    () => Object.entries(FILTERS).map(([value, [label, fn]]) => ({ value, label: `${label} (${utts.filter(fn).length})` })),
    [utts],
  );
  const q = query.trim();
  const list = utts
    .filter((u) => FILTERS[filter][1](u) &&
      (!q || u.ref.includes(q) || u.id.includes(q) || MODELS.some((m) => u.pred[m].includes(q))))
    .sort((a, b) => spread(b) - spread(a) || b.spread - a.spread || a.id.localeCompare(b.id));
  return (
    <>
      <div className="controls">
        <Selector label="발화 고르기" isLabelHidden options={options} value={filter}
          onChange={(v) => { setFilter(v); setShown(5); }} />
        <TextInput label="문장이나 파일 이름 검색" isLabelHidden placeholder="문장이나 파일 이름 검색" value={query}
          onChange={(v) => { setQuery(v); setShown(5); }} />
      </div>
      <p className="note" aria-live="polite">{`${list.length}개 중 ${Math.min(shown, list.length)}개 표시`}</p>
      <div className="utts">
        {list.slice(0, shown).map((u) => <Utterance key={u.id} u={u} />)}
      </div>
      {list.length > shown && (
        <div className="controls"><Button label="10개 더 보기" onClick={() => setShown(shown + 10)} /></div>
      )}
    </>
  );
}

const Sun = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="4.5" />
    <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
  </svg>
);
const Moon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
  </svg>
);

/* Astryx Switch has no icon inside its thumb, so this one is drawn here. */
function ThemeToggle({ isDark, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={isDark} aria-label="다크 모드" title={isDark ? '라이트 모드로' : '다크 모드로'}
      className="theme-toggle" onClick={() => onChange(!isDark)}>
      <span className="side"><Sun /></span>
      <span className="side"><Moon /></span>
      <span className="thumb">{isDark ? <Moon /> : <Sun />}</span>
    </button>
  );
}

/* The same code that scripts/run_snippets.py executes. */
function Snippets({ blocks }) {
  return blocks.map(([title, code]) => (
    <CodeBlock key={title} title={title} code={code} language="python" size="sm" width="100%" />
  ));
}

function App() {
  const [mode, setMode] = useState(document.documentElement.dataset.theme || 'light');
  const [utts, setUtts] = useState(null);
  useEffect(() => {
    document.documentElement.dataset.theme = mode;
    try { localStorage.setItem('theme', mode); } catch { /* private mode */ }
  }, [mode]);
  useEffect(() => { fetch('data.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => setUtts(d.utts)); }, []);
  const wrap = (node) => <Theme theme={neutralTheme} mode={mode}>{node}</Theme>;
  return (
    <>
      {createPortal(<ThemeToggle isDark={mode === 'dark'} onChange={(on) => setMode(on ? 'dark' : 'light')} />,
        document.getElementById('theme-slot'))}
      {utts && createPortal(wrap(<Explorer utts={utts} />), document.getElementById('explorer'))}
      {['cohere', 'whisper'].map((family) => (
        <Fragment key={family}>
          {createPortal(wrap(<Snippets blocks={snippets[family]} />), document.getElementById(`code-${family}`))}
        </Fragment>
      ))}
    </>
  );
}

for (const id of ['explorer', 'code-cohere', 'code-whisper']) document.getElementById(id).textContent = '';
createRoot(document.getElementById('ui-root')).render(<App />);
