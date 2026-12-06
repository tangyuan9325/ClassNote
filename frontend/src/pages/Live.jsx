import React from 'react';
import { useStore } from '../useStore.js';
import { toggleLesson, openSettings, openLightbox } from '../store.js';
import { fmtTime, fmtDur } from '../lib/format.js';
import { md } from '../lib/md.jsx';
import { GlassCard } from '../components/liquid-glass/index.js';
import { usePerfTier } from '../lib/perf.js';

export const visibleSegments = (session) => (session?.segments || [])
  .filter((x) => x.imageFile || x.summary || x.notes || (x.transcript || '').length > 20);

const imageURL = (seg, session) => {
  if (!seg.imageFile) return '';
  if (seg.imageFile.includes('/')) return '/api/media/' + seg.imageFile;
  return session?.id ? `/api/media/${session.id}/${seg.imageFile}` : '';
};

function SegmentCard({ seg, session }) {
  const img = imageURL(seg, session);
  const scored = typeof seg.copyScore === 'number' && seg.copyScore >= 0;
  const copyClass = !scored ? 'unknown' : seg.copyScore >= 70 ? 'high' : seg.copyScore >= 40 ? 'mid' : '';
  const copyText = seg.status === 'done'
    ? (!scored ? '未判定' : seg.copyScore >= 70 ? '疑似照搬' : seg.copyScore >= 40 ? '部分照搬' : '讲解为主')
    : '';

  let foot = null;
  if (seg.status === 'analyzing') foot = <span className="analyzing">AI 正在整理本页</span>;
  else if (seg.status === 'pending') foot = <span className="hint">排队等待整理…</span>;
  else if (seg.status === 'failed') foot = <span className="card-error">整理失败：{seg.error || '未知错误'}</span>;
  else if (seg.status === 'skipped') foot = <span className="hint">未启用 AI 整理</span>;
  else if (seg.status === 'recording') foot = <span className="analyzing">记录中，翻页后自动整理</span>;
  else if (copyText) foot = <span className={'copy-badge ' + copyClass}><i></i>{copyText}</span>;

  return (
    <article className="card" data-id={seg.id}>
      <div className="card-top">
        <span className="card-no">
          PAGE {String(seg.index).padStart(2, '0')}
          {seg.slideIndex && seg.slideIndex !== seg.index ? ` · 幻灯片 ${seg.slideIndex}` : ''}
        </span>
        <span className="card-time">{fmtTime(seg.createdAt)}{seg.durationSec ? ' · ' + fmtDur(seg.durationSec) : ''}</span>
      </div>
      {img && (
        <img className="card-shot" src={img} alt={`第 ${seg.index} 页`} loading="lazy"
          onClick={() => openLightbox(img)} />
      )}
      {seg.summary && <p className="card-summary">{seg.summary}</p>}
      {seg.notes
        ? <div className="card-body" dangerouslySetInnerHTML={{ __html: md(seg.notes) }} />
        : (seg.status === 'analyzing' && <><div className="card-skeleton" style={{ width: '88%' }}></div><div className="card-skeleton" style={{ width: '66%' }}></div></>)}
      {!!(seg.keyPoints || []).length && (
        <div className="points">{seg.keyPoints.map((p, i) => <span className="point" key={i}>{p}</span>)}</div>
      )}
      {!!(seg.tips || []).length && <div className="card-note">提示：{seg.tips.join(' · ')}</div>}
      <div className="card-foot">
        {foot}
        {seg.copyEvidence && <><span>·</span><span>{seg.copyEvidence}</span></>}
      </div>
    </article>
  );
}

function ReportCard({ session }) {
  const rep = session.report;
  const tier = usePerfTier();
  if (!rep) return null;
  const open = (type) => window.open(`/api/report-file/${session.id}?type=${type}`, '_blank');

  const body = (
    <>
      <div className="card-top">
        <span className="card-no">课堂报告</span>
        <span className="card-time">{fmtTime(rep.createdAt)}</span>
      </div>
      <p className="card-summary">{rep.title || session.title}</p>
      <div className="card-body"><p>{rep.summary || ''}</p></div>
      <div className="card-foot">
        <span className={'copy-badge ' + (rep.copyRate >= 60 ? 'high' : rep.copyRate >= 40 ? 'mid' : '')}>
          <i></i>照搬度 {rep.copyRate}%
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          {rep.pdfPath && <button className="btn small" onClick={() => open('pdf')}>打开 PDF</button>}
          <button className="btn small" onClick={() => open('html')}>打开 HTML</button>
        </span>
      </div>
    </>
  );

  // 低档位不画 WebGL：卡片直接退回原来的 CSS 玻璃。
  if (tier === 'low') {
    return <article className="card" id="report-card">{body}</article>;
  }

  // 报告卡是全应用唯一一张真正的液态玻璃卡片：它盖在时间线上，
  // 边缘会把背后的画面折射进来（自定义背景时尤其明显）。
  return (
    <GlassCard className="card glass-card" id="report-card" tint={0.74} blur={0}>
      {body}
    </GlassCard>
  );
}

function EmptyState() {
  return (
    <div className="empty-state" id="empty-state">
      <div className="empty-art">
        <svg viewBox="0 0 96 96" fill="none">
          <rect x="10" y="18" width="76" height="54" rx="7" stroke="currentColor" strokeWidth="2" />
          <path d="M24 34h32M24 45h22M24 56h15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <circle cx="70" cy="52" r="10" stroke="currentColor" strokeWidth="2" />
          <path d="M70 47v5l3.5 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>
      <h3>还没有开始记录</h3>
      <p>当 ClassIsland 显示上课时，会自动开始；也可以点击左侧「开始记录」。</p>
      <div className="empty-actions">
        <button className="btn primary" id="btn-empty-start" onClick={toggleLesson}>立即开始</button>
        <button className="btn" id="btn-empty-settings" onClick={() => openSettings()}>检查集成</button>
      </div>
    </div>
  );
}

export function LiveView() {
  const s = useStore();
  const firstScroll = React.useRef(true);
  const st = s.status?.status || {};
  const running = !!st.running;
  const segs = visibleSegments(s.session);
  const slots = (s.slots || []).filter((x) => x.slot === 'dashboard');
  const quiet = !(st.recording && st.level > 0.012);
  const segCount = visibleSegments(s.session).length;

  // 首次进入或停留在底部时跟随最新一页；用户向上翻看时不打扰。
  React.useEffect(() => {
    const el = document.getElementById('scroll');
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 260;
    if (firstScroll.current) {
      // 图片是异步解码的，立刻滚会停在旧高度；等一帧再对一次。
      firstScroll.current = false;
      el.scrollTop = el.scrollHeight;
      setTimeout(() => { el.scrollTop = el.scrollHeight; }, 400);
    } else if (nearBottom) {
      el.scrollTop = el.scrollHeight;
    }
  }, [segCount]);

  const parts = [];
  if (st.segments) parts.push(`已记录 ${st.segments} 个片段`);
  if (st.words) parts.push(`${st.words} 字`);
  if (st.slide?.presenting) parts.push('正在放映');
  else if (st.recording) parts.push('录音中');

  return (
    <section className="view" id="view-live" hidden={s.page !== 'home' || s.view !== 'live'}>
      {!!slots.length && (
        <div className="plugin-slot">
          {slots.map((x, i) => (
            <div key={i}><b>{x.title || x.pluginId}</b>{x.body || ''}{x.href && <> <a href={x.href} target="_blank" rel="noreferrer">打开</a></>}</div>
          ))}
        </div>
      )}
      <div className="live-hero" id="live-hero" hidden={!running}>
        <div className="live-meta">
          <span className="eyebrow">正在记录</span>
          <h2 id="live-title">{st.title || st.subject || '课堂记录'}</h2>
          <div className="live-sub" id="live-sub">{parts.join(' · ') || '等待幻灯片与语音…'}</div>
        </div>
        <div className={'wave' + (quiet ? ' quiet' : '')} id="wave" aria-hidden="true">
          {Array.from({ length: 12 }).map((_, i) => <span key={i}></span>)}
        </div>
      </div>

      <div className="timeline" id="timeline">
        {segs.map((seg) => <SegmentCard key={seg.id} seg={seg} session={s.session} />)}
        {s.session && <ReportCard session={s.session} />}
        {!running && !segs.length && <EmptyState />}
      </div>
    </section>
  );
}
