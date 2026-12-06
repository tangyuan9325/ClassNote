import React from 'react';
import { useStore } from '../useStore.js';
import { shotClose, shotNow, copyShotText } from '../store.js';
import { md } from '../lib/md.jsx';

export function ShotModal() {
  const s = useStore();
  const sh = s.shot;
  if (!sh) return null;
  const d = sh.data || {};
  const loading = sh.status === 'loading';
  const error = sh.status === 'error';

  const chips = [];
  if (d.ocrText) chips.push(`识别 ${[...d.ocrText].length} 字`);
  if (d.ocrMs) chips.push(`识别 ${(d.ocrMs / 1000).toFixed(1)}s`);
  if (d.elapsedMs) chips.push(`共 ${(d.elapsedMs / 1000).toFixed(1)}s`);
  if (d.model) chips.push(d.model);
  if (d.tokens) chips.push(`${d.tokens} tokens`);
  if (d.warning) chips.push('⚠ ' + d.warning);

  return (
    <div className="shot-modal" id="shot-modal">
      <div className="shot-mask" data-shot-close onClick={shotClose}></div>
      <section className="shot-card" role="dialog" aria-modal="true" aria-label="识图结果">
        <header className="shot-head">
          <div className="shot-heading">
            <span className="shot-eyebrow" id="shot-eyebrow">
              {error ? '截图识图' : d.warning ? '截图识图 · 有提示' : '截图识图'}
            </span>
            <h3 id="shot-title">
              {loading ? '正在看这张图…' : error ? '识图没有成功' : (d.title || '画面内容')}
            </h3>
          </div>
          <button className="icon-btn" id="shot-close" title="关闭" onClick={shotClose}>
            <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </button>
        </header>

        <div className="shot-body">
          <figure className="shot-thumb">
            {d.image ? <img id="shot-img" alt="截图" src={`/api/media/${d.image}`} /> : <img id="shot-img" alt="截图" />}
            <figcaption id="shot-thumb-cap">{d.width ? `${d.width} × ${d.height}` : ''}</figcaption>
          </figure>
          <div className="shot-main">
            <div className="shot-meta" id="shot-meta">
              {loading && <span className="shot-chip live">识别中</span>}
              {error && <span className="shot-chip bad">失败</span>}
              {!loading && !error && chips.map((c, i) => (
                <span key={i} className={'shot-chip' + (c.startsWith('⚠') ? ' warn' : '')}>{c}</span>
              ))}
            </div>
            <div className="shot-explain md" id="shot-explain">
              {loading
                ? <p className="shot-loading"><i></i>正在识别画面文字并交给 AI 分析，通常 5-20 秒。</p>
                : error ? null
                  : <div dangerouslySetInnerHTML={{ __html: md(d.explain || '（模型没有给出讲解）') }} />}
            </div>
            {!loading && !error && (
              <ul className="shot-points" id="shot-points">
                {(d.points || []).map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            )}
            {!loading && !error && !!(d.ask || []).length && (
              <div className="shot-ask" id="shot-ask">
                <div className="shot-ask-title">可以接着想</div>
                <ul>{d.ask.map((t, i) => <li key={i}>{t}</li>)}</ul>
              </div>
            )}
            {!loading && !error && d.ocrText && (
              <details className="shot-ocr" id="shot-ocr-wrap">
                <summary>识别出的文字</summary>
                <pre id="shot-ocr">{d.ocrText}</pre>
              </details>
            )}
            {error && <div className="shot-error" id="shot-error">{sh.error || '识图失败'}</div>}
          </div>
        </div>

        <footer className="shot-foot">
          <span className="shot-hint" id="shot-hint">{d.warning || ''}</span>
          <div className="shot-actions">
            <button className="btn" id="shot-copy" onClick={copyShotText}>复制识别文字</button>
            <button className="btn primary" id="shot-again" onClick={shotNow}>再截一张</button>
          </div>
        </footer>
      </section>
    </div>
  );
}

export function Lightbox({ onClose }) {
  const s = useStore();
  if (!s.lightbox) return null;
  return (
    <div className="lightbox" id="lightbox" onClick={onClose}>
      <img id="lightbox-img" alt="幻灯片" src={s.lightbox} />
    </div>
  );
}

export function Toasts() {
  const s = useStore();
  return (
    <div className="toasts" id="toasts">
      {s.toasts.map((t) => <div key={t.id} className={'toast ' + (t.kind || '')}>{t.message}</div>)}
    </div>
  );
}
