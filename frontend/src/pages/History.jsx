import React from 'react';
import { useStore } from '../useStore.js';
import { openSession } from '../store.js';
import { api } from '../lib/api.js';
import { fmtDate } from '../lib/format.js';
import { md } from '../lib/md.jsx';

function ChatLog({ id }) {
  const [open, setOpen] = React.useState(false);
  const [rows, setRows] = React.useState(null);
  const [err, setErr] = React.useState('');

  React.useEffect(() => {
    if (!open || rows) return;
    api.get(`/api/session?id=${encodeURIComponent(id)}`)
      .then((d) => setRows(d.session?.messages || []))
      .catch((e) => setErr(e.message));
  }, [open, id, rows]);

  return (
    <div className="hist-chat">
      <button className="hist-chat-toggle" onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
        {open ? '▾' : '▸'} Agent 对话记录
      </button>
      {open && (
        <div className="hist-chat-list">
          {err && <div className="side-empty">{err}</div>}
          {!err && rows == null && <div className="side-empty">加载中…</div>}
          {rows && !rows.length && <div className="side-empty">这节课没有对话</div>}
          {(rows || []).map((m, i) => (m.role === 'user'
            ? <div className="q" key={i}>{m.content}</div>
            : <div className="a" key={i} dangerouslySetInnerHTML={{ __html: md(m.content) }} />))}
        </div>
      )}
    </div>
  );
}

export function HistoryView() {
  const s = useStore();
  const items = s.sessions || [];
  return (
    <section className="view" id="view-history" hidden={s.page !== 'home' || s.view !== 'history'}>
      <div className="history-grid" id="history-grid">
        {!items.length && <div className="side-empty">还没有课堂记录</div>}
        {items.map((x) => (
          <div className="hist-card" key={x.id} onClick={() => openSession(x.id)}>
            <h3>{x.title || x.subject}</h3>
            <div className="h-meta">{fmtDate(x.startedAt)} · {x.slides || 0} 片段 · {x.words || 0} 字</div>
            <div className="h-foot">{x.hasReport ? '查看报告 →' : '查看记录 →'}</div>
            <ChatLog id={x.id} />
          </div>
        ))}
      </div>
    </section>
  );
}
