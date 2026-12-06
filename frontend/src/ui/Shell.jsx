import React from 'react';
import { useStore } from '../useStore.js';
import {
  VIEW_TITLE, PAGE_TITLE, UI_STYLES,
  toggleLesson, captureNow, makeReport, shotNow, openSettings, cycleTheme,
  toggleRail, setPage, setView, loadSlots, themeLabel, changeUiStyle, openSession, ask, addUtterance, openLightbox,
} from '../store.js';
import { fmtDate, fmtDur, fmtWords } from '../lib/format.js';
import { md } from '../lib/md.jsx';

const Icon = ({ d, ...rest }) => (
  <svg viewBox="0 0 24 24" {...rest}>{d}</svg>
);

/* ---------------- 顶栏 ---------------- */

function chips(status) {
  const st = status?.status || {};
  const ci = status?.classIsland || {};
  let klass;
  if (ci.inClass && ci.subject) klass = { text: `上课中 · ${ci.subject}`, on: true };
  else if (ci.preparing && ci.next) klass = { text: `即将上课 · ${ci.next} ${ci.nextStart || ''}` };
  else if (ci.next) klass = { text: `下节 ${ci.next} ${ci.nextStart || ''}` };
  else klass = { text: ci.running ? '非上课时间' : '课表未连接' };

  const slide = st.slide || {};
  const slideChip = slide.presenting
    ? { text: `${slide.app || '放映'} · ${slide.index > 0 ? `第 ${slide.index} 页` : '放映中'}`, on: true }
    : { text: '未放映' };

  let rec;
  if (st.recording) rec = { text: `录音中 ${st.speaking ? '· 讲话' : ''}`, on: true };
  else if (st.audioError) rec = { text: '麦克风异常' };
  else rec = { text: '未录音' };
  return { klass, slideChip, rec };
}

export function Topbar() {
  const s = useStore();
  const running = !!s.status?.status?.running;
  const c = chips(s.status);
  const slots = (s.slots || []).filter((x) => x.slot === 'statusbar');

  // 选中镜片：量一次当前按钮的位置，切换时靠 transform 滑过去。
  // 比每个按钮各画一块背景更像一块真的玻璃，也比动画宽度便宜。
  const vsRef = React.useRef(null);
  const [lens, setLens] = React.useState(null);
  React.useLayoutEffect(() => {
    const wrap = vsRef.current;
    if (!wrap) return;
    const measure = () => {
      const btn = wrap.querySelector('button.active');
      if (!btn) { setLens(null); return; }
      setLens({ x: btn.offsetLeft, w: btn.offsetWidth });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [s.view, s.page]);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <h1 id="page-title">{s.title || (s.page === 'home' ? (VIEW_TITLE[s.view] || '课堂实录') : (PAGE_TITLE[s.page] || 'ClassNote'))}</h1>
        <div className="chips" id="status-chips">
          <span className={'chip' + (c.klass.on ? ' on' : '')}><i></i>{c.klass.text}</span>
          <span className={'chip' + (c.slideChip.on ? ' on' : '')}><i></i>{c.slideChip.text}</span>
          <span className={'chip' + (c.rec.on ? ' on' : '')}><i></i>{c.rec.text}</span>
          {slots.map((x, i) => (
            <span className="chip" key={i} title={x.body || ''}><i></i>{x.title || x.pluginId}</span>
          ))}
        </div>
      </div>
      <div className="topbar-right">
        <div className="view-switch" id="view-switch" title="主页视图" ref={vsRef}>
          <span
            className={'view-lens' + (lens ? '' : ' off')}
            aria-hidden="true"
            style={lens ? { transform: `translateX(${lens.x}px)`, width: lens.w } : undefined}
          />
          {['live', 'history', 'timetable'].map((v) => (
            <button key={v} data-view={v} className={s.page === 'home' && s.view === v ? 'active' : ''}
              onClick={() => setView(v)}>
              {{ live: '实录', history: '历史', timetable: '课表' }[v]}
            </button>
          ))}
        </div>
        <button className="btn" id="btn-shot" title="识图：截屏 → 识别文字 → AI 讲解" onClick={shotNow}>
          <Icon d={<><path d="M4 8V6a2 2 0 0 1 2-2h2M20 8V6a2 2 0 0 0-2-2h-2M4 16v2a2 2 0 0 0 2 2h2M20 16v2a2 2 0 0 1-2 2h-2" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" /><circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.6" fill="none" /><path d="M7.5 12c1.2-1.9 2.8-2.9 4.5-2.9s3.3 1 4.5 2.9c-1.2 1.9-2.8 2.9-4.5 2.9s-3.3-1-4.5-2.9Z" stroke="currentColor" strokeWidth="1.2" fill="none" opacity=".55" /></>} />
          识图
        </button>
        <button className="btn" id="btn-capture" title="立即截取当前幻灯片" disabled={!running} onClick={captureNow}>
          <Icon d={<><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1-1.6A2 2 0 0 1 10.4 3.5h3.2a2 2 0 0 1 1.7 1l1 1.5h1.2A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-8Z" stroke="currentColor" strokeWidth="1.6" fill="none" /><circle cx="12" cy="12.4" r="3.3" stroke="currentColor" strokeWidth="1.6" fill="none" /></>} />
          截图
        </button>
        <button className="btn" id="btn-report" title="生成课堂报告" disabled={!running && !s.session} onClick={makeReport}>
          <Icon d={<><path d="M7 3.5h7l4 4v13h-11z" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" /><path d="M14 3.5V8h4M9.5 12.5h5M9.5 16h3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></>} />
          报告
        </button>
      </div>
    </header>
  );
}

/* ---------------- 左侧导航 ---------------- */

const NAV_ICONS = {
  home: <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinejoin="round" />,
  agent: <><path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18.2l-1.8-5.6L4.5 10.8 10.2 9z" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinejoin="round" /><path d="M18.5 16.5 19.3 19l2.2.8-2.2.8-.8 2.2" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" /></>,
  plugins: <><rect x="4" y="4" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.7" fill="none" /><rect x="13" y="4" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.7" fill="none" /><rect x="4" y="13" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.7" fill="none" /><path d="M16.5 13v7M13 16.5h7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></>,
  themes: <><path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-.8 2-1.8 0-.8-.5-1.4-.5-2.2 0-1.2 1-2 2.4-2H18a2.5 2.5 0 0 0 2.5-2.5c0-4.7-3.8-8.5-8.5-8.5Z" stroke="currentColor" strokeWidth="1.6" fill="none" /><circle cx="8" cy="10" r="1.2" fill="currentColor" /><circle cx="12" cy="7.5" r="1.2" fill="currentColor" /><circle cx="16" cy="9.5" r="1.2" fill="currentColor" /></>,
  settings: <><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.7" fill="none" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 13.6H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.7 7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" stroke="currentColor" strokeWidth="1.3" fill="none" /></>,
};

export function Rail() {
  const s = useStore();
  const running = !!s.status?.status?.running;
  const cfg = s.cfg;

  return (
    <aside className={'rail' + (s.railCollapsed ? ' collapsed' : '')} id="rail" aria-label="主导航">
      <div className="rail-head">
        <button className="rail-toggle" id="rail-toggle" title={s.railCollapsed ? '展开侧边栏' : '收拢侧边栏'}
          aria-expanded={!s.railCollapsed} onClick={toggleRail}>
          <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="4" stroke="currentColor" strokeWidth="1.7" fill="none" /><path d="M9 4.6v14.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
        </button>
        <div className="rail-brand"><b>ClassNote</b><span>课记</span></div>
      </div>

      <button className={'rail-start' + (running ? '' : ' primary')} id="btn-toggle-lesson"
        title={running ? '结束记录' : '开始记录'} onClick={toggleLesson}>
        {/* 收窄成图标栏时文字会被隐藏，这个图标保证按钮仍然可辨认 */}
        <svg className="rail-start-icon" viewBox="0 0 24 24" aria-hidden="true">
          {running
            ? <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
            : <path d="M9 6.5v11l8-5.5z" fill="currentColor" />}
        </svg>
        <span className={running ? 'dot-rec' : 'dot-idle'}></span>
        <span id="btn-toggle-text">{running ? '结束记录' : '开始记录'}</span>
      </button>

      <nav className="rail-nav">
        <button className={'rail-group' + (s.page === 'home' ? ' active' : '')} id="rail-home" data-page="home" title="主页"
          onClick={() => (s.page === 'home' ? undefined : setPage('home'))}>
          <svg viewBox="0 0 24 24">{NAV_ICONS.home}</svg><span>主页</span><i className="rail-chev">›</i>
        </button>
        <div className={'rail-sub' + (s.page === 'home' ? '' : ' hidden')} id="rail-home-sub">
          {[
            ['live', '课堂实录', <path d="M4 18V6m0 12h16M8 15V9m4 6V5m4 10v-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" fill="none" />],
            ['history', '历史课堂', <path d="M12 8v5l3 2M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" />],
            ['timetable', '今日课表', <><rect x="4" y="5" width="16" height="15" rx="3" stroke="currentColor" strokeWidth="1.7" fill="none" /><path d="M4 10h16M9 5V3m6 2V3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></>],
          ].map(([v, label, icon]) => (
            <button key={v} className={'rail-sub-item' + (s.view === v && s.page === 'home' ? ' active' : '')}
              data-view={v} onClick={() => setView(v)}>
              <svg viewBox="0 0 24 24">{icon}</svg>{label}
            </button>
          ))}
        </div>

        <button className={'rail-item' + (s.page === 'agent' ? ' active' : '')} data-page="agent" title="Agent 对话" onClick={() => setPage('agent')}>
          <svg viewBox="0 0 24 24">{NAV_ICONS.agent}</svg><span>Agent 对话</span><em className="rail-badge">AI</em>
        </button>
        <button className={'rail-item' + (s.page === 'plugins' ? ' active' : '')} data-page="plugins" title="插件商城" onClick={() => setPage('plugins')}>
          <svg viewBox="0 0 24 24">{NAV_ICONS.plugins}</svg><span>插件商城</span>
        </button>
        <button className={'rail-item' + (s.page === 'themes' ? ' active' : '')} data-page="themes" title="主题商店" onClick={() => setPage('themes')}>
          <svg viewBox="0 0 24 24">{NAV_ICONS.themes}</svg><span>主题商店</span>
        </button>
      </nav>

      {s.page === 'home' && !s.railCollapsed && (
        <div className="dsh-sessions" id="rail-sessions">
          <div className="dsh-sessions-head"><span>最近课堂</span><span>{(s.sessions || []).slice(0, 12).length || ''}</span></div>
          <div>
            {!(s.sessions || []).length && <div className="side-empty" style={{ padding: '6px 9px' }}>还没有课堂记录</div>}
            {(s.sessions || []).slice(0, 12).map((x) => (
              <button key={x.id} className={'dsh-session' + (s.session?.id === x.id ? ' active' : '')}
                data-id={x.id} title={x.title || x.subject}
                onClick={() => openSession(x.id)}>
                <i className="dot"></i>
                <span className="s-main">
                  <span className="s-title">{x.title || x.subject || '未命名'}</span>
                  <span className="s-sub">{fmtDate(x.startedAt)} · {x.slides || 0} 页</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="rail-foot">
        <div className="style-switch" id="style-switch" title="切换界面样式">
          {UI_STYLES.map((x) => (
            <button key={x.id} data-style={x.id} title={x.note}
              className={(cfg?.ui?.style === x.id) ? 'active' : ''}
              onClick={() => changeUiStyle(x.id)}>{x.name}</button>
          ))}
        </div>
        <div className="dsh-credit" id="dsh-credit" hidden={!!cfg?.ui?.hideStyleNotice}>
          布局参考 <a href="https://github.com/deepseek-ai/deepseek-harness" target="_blank" rel="noreferrer">DeepSeek Harness</a>（MIT）
        </div>
        <button className="rail-item" id="btn-theme" title="切换主题" onClick={cycleTheme}>
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.7" fill="none" /><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10 1.4 1.4m0-12.8-1.4 1.4m-10 10L5.6 18.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
          <span id="theme-name">{themeLabel(cfg?.ui?.theme)}</span>
        </button>
        <button className="rail-item" id="btn-settings" title="设置" onClick={() => openSettings()}>
          <svg viewBox="0 0 24 24">{NAV_ICONS.settings}</svg><span>设置</span>
        </button>
      </div>
    </aside>
  );
}

/* ---------------- 右侧检查器 ---------------- */

export function Inspector() {
  const s = useStore();
  const segs = (s.session?.segments || []).filter((x) => x.imageFile || x.summary || x.notes || (x.transcript || '').length > 20);
  const last = segs[segs.length - 1];
  const img = s.slideImage || (last?.imageFile ? (last.imageFile.includes('/') ? '/api/media/' + last.imageFile : `/api/media/${s.session?.id}/${last.imageFile}`) : '');
  const words = segs.reduce((a, x) => a + (x.transcript || '').length, 0);
  const start = s.session ? new Date(s.session.startedAt).getTime() : 0;
  const end = s.session?.endedAt ? new Date(s.session.endedAt).getTime() : Date.now();
  const scored = segs.filter((x) => x.status === 'done' && x.copyScore >= 0);
  const avg = scored.length ? Math.round(scored.reduce((a, x) => a + x.copyScore, 0) / scored.length) : null;
  const running = !!s.status?.status?.running;
  const stats = running && s.status?.status
    ? { pages: s.status.status.segments || 0, words: s.status.status.words || 0, time: s.status.status.elapsedSec || 0 }
    : { pages: segs.length, words, time: s.session ? (end - start) / 1000 : 0 };

  return (
    <aside className="inspector" id="inspector">
      <div className="insp-head">
        <span className="eyebrow">当前画面</span>
        <button className="icon-btn" id="btn-zoom" title="放大" onClick={() => img && openLightbox(img)}>
          <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6" stroke="currentColor" strokeWidth="1.7" fill="none" /><path d="M16 16l4 4M11 8.5v5M8.5 11h5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
        </button>
      </div>
      <div className="slide-frame" id="slide-frame">
        {!img && <div className="slide-empty">尚未捕获画面</div>}
        {img && <img id="slide-img" alt="当前幻灯片" src={img} onClick={() => openLightbox(img)} />}
      </div>

      <div className="insp-section">
        <div className="insp-title">实时转写 <span className={'live-dot' + (s.status?.status?.recording && s.status?.status?.speaking ? ' on' : '')} id="live-dot"></span>
          <button className="link-btn" id="btn-utterance" style={{ marginLeft: 'auto', fontSize: 11 }} title="手动补录一段转写"
            onClick={() => {
              const text = window.prompt('补录一段课堂转写（会归入当前这一页）：');
              if (text && text.trim()) addUtterance(text.trim());
            }}>补录</button>
        </div>
        <div className="transcript" id="transcript">{s.transcript || last?.transcript || '等待语音…'}</div>
      </div>

      <div className="insp-section">
        <div className="insp-title">本课概览</div>
        <div className="stat-grid">
          <div className="stat"><b id="stat-pages">{stats.pages}</b><span>片段</span></div>
          <div className="stat"><b id="stat-words">{fmtWords(stats.words)}</b><span>字数</span></div>
          <div className="stat"><b id="stat-time">{fmtDur(stats.time)}</b><span>时长</span></div>
          <div className="stat"><b id="stat-copy">{avg == null ? '–' : avg + '%'}</b><span>照搬度</span></div>
        </div>
      </div>

      <div className="insp-section grow">
        <div className="insp-title">本课对话</div>
        <div className="insp-chat" id="insp-chat">
          {!(s.session?.messages || []).length && <div className="side-empty">还没有提问</div>}
          {pairs(s.session?.messages || []).map(([q, a], i) => (
            <div className="qa" key={i}>
              <div className="q">{q.content}</div>
              {a && <div className="a" dangerouslySetInnerHTML={{ __html: md(a.content) }} />}
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}

function pairs(msgs) {
  const out = [];
  for (let i = 0; i < msgs.length; i += 2) if (msgs[i]) out.push([msgs[i], msgs[i + 1]]);
  return out;
}

/* ---------------- 底部输入 ---------------- */

// 窄屏时占位文案要换短句：textarea 只有一行高，长句子换行后会被裁掉半截。
function useNarrow(px) {
  const [narrow, setNarrow] = React.useState(
    () => (typeof window !== 'undefined' ? window.matchMedia(`(max-width:${px}px)`).matches : false),
  );
  React.useEffect(() => {
    const mq = window.matchMedia(`(max-width:${px}px)`);
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [px]);
  return narrow;
}

export function Composer() {
  const s = useStore();
  const [text, setText] = React.useState('');
  const ref = React.useRef(null);
  const narrow = useNarrow(520);
  const msgs = s.session?.messages || [];
  const pending = s.askPending;

  const submit = () => {
    const q = text.trim();
    if (!q || s.asking) return;
    setText('');
    if (ref.current) ref.current.style.height = 'auto';
    ask(q);
  };

  return (
    <footer className="composer-wrap" id="composer-wrap">
      <div className="agent-head">
        <span className="eyebrow">Agent 对话</span>
        <span className="hint" id="agent-hint">
          {s.classState?.inClass && s.classState?.subject
            ? `正在上 ${s.classState.subject}，可以随时提问`
            : '结合当前课堂内容回答，记录保存在这节课里'}
        </span>
      </div>
      <div className="chat-thread" id="chat-thread">
        {/* 只留最近一轮：完整的对话记录在右侧「本课对话」里，底部不抢时间线的高度 */}
        {pairs(msgs).slice(-1).map(([q, a], i) => (
          <React.Fragment key={i}>
            <div className="bubble user">{q.content}</div>
            {a && <div className="bubble assistant" dangerouslySetInnerHTML={{ __html: md(a.content) }} />}
          </React.Fragment>
        ))}
        {pending && (
          <>
            <div className="bubble user">{pending.q}</div>
            <div className={'bubble assistant' + (pending.error ? ' error' : '')}>
              {pending.loading ? '正在结合本课内容思考…'
                : pending.error ? <span style={{ color: 'var(--danger)' }}>{pending.error}</span>
                  : <span dangerouslySetInnerHTML={{ __html: md(pending.a) }} />}
            </div>
          </>
        )}
      </div>
      <div className="composer">
        <textarea id="ask-input" rows={1} ref={ref} value={text}
          placeholder={narrow ? '向 Agent 提问…' : '向 Agent 提问，比如：这页的重点是什么？老师讲清楚了吗？'}
          onChange={(e) => {
            setText(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = Math.min(120, e.target.scrollHeight) + 'px';
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
          }} />
        <button className="send-btn" id="btn-ask" title="发送" disabled={s.asking} onClick={submit}>
          <svg viewBox="0 0 24 24"><path d="M4 12h14m0 0-5-5m5 5-5 5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" /></svg>
        </button>
      </div>
      <div className="composer-tips">
        <span id="composer-hint">课堂助手会结合当前页笔记与录音回答</span>
        <span className="kbd-hint">Enter 发送 · Shift+Enter 换行</span>
      </div>
    </footer>
  );
}
