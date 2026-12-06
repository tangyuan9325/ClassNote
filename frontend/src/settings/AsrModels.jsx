import React from 'react';
import { useStore } from '../useStore.js';
import { api } from '../lib/api.js';
import { toast } from '../store.js';
import { mb } from '../lib/format.js';

const stars = (n) => '●'.repeat(n) + '○'.repeat(Math.max(0, 5 - n));
const pct = (a, b) => (b > 0 ? Math.min(100, (a * 100) / b) : 0);

export function AsrModels({ mirror, onMirror }) {
  const s = useStore();
  const [st, setSt] = React.useState({ models: [], task: { state: 'idle' }, ready: false, active: '', dir: '', port: 0, default: '', mirror: '' });
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const d = await api.get('/api/asr/models');
      setSt({
        models: d.models || [], task: d.task || { state: 'idle' }, ready: !!d.ready,
        active: d.active || '', dir: d.dir || '', port: d.port || 0,
        default: d.default || '', mirror: d.mirror || '',
      });
    } catch (e) {
      toast('读取模型状态失败：' + e.message, 'err');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { load(); }, [load]);

  // SSE 推来的进度优先于自己轮询的结果
  React.useEffect(() => {
    if (!s.asrTask) return;
    setSt((prev) => ({ ...prev, task: s.asrTask }));
    if (s.asrTask.state === 'done') setTimeout(load, 500);
  }, [s.asrTask]);

  const running = ['downloading', 'verifying'].includes(st.task?.state);
  React.useEffect(() => {
    if (!running) return;
    const t = setTimeout(load, 3000);
    return () => clearTimeout(t);
  }, [running, st.task, load]);

  const act = async (m, kind) => {
    setBusy(m.id);
    try {
      if (kind === 'dl') {
        await api.post('/api/asr/models/download', { id: m.id, mirror: mirror || '' });
        toast(`开始下载 ${m.name}`, 'ok');
        load();
      } else if (kind === 'cancel') {
        await api.post('/api/asr/models/cancel', { id: m.id });
        toast('已取消', '');
        setTimeout(load, 400);
      } else if (kind === 'use') {
        await api.post('/api/asr/models/activate', { id: m.id });
        toast(`正在切换到 ${m.name}…`, 'ok');
        setTimeout(load, 2500);
      } else if (kind === 'del') {
        if (!window.confirm(`删除 ${m.name} 的本地文件？之后可以重新下载。`)) { setBusy(''); return; }
        await api.post('/api/asr/models/delete', { id: m.id });
        toast('已删除', '');
        load();
      }
    } catch (e) {
      toast(e.message || '操作失败', 'warn');
    } finally {
      setBusy('');
    }
  };

  const active = st.models.find((m) => m.active);
  const t = st.task || { state: 'idle' };
  let tag = { text: '未就绪', cls: 'bad' };
  if (running) tag = { text: t.state === 'verifying' ? '校验中' : '下载中', cls: '' };
  else if (st.ready) tag = { text: '运行中', cls: 'ok' };
  else if (active) tag = { text: '已就绪', cls: '' };

  return (
    <div className="asr-panel" id="asr-panel">
      <div className="asr-head">
        <div className="asr-head-title">
          <b>本地语音</b>
          <span className={'tag ' + tag.cls} id="asr-state">{tag.text}</span>
          <span className="hint" id="asr-meta">
            {active ? `当前 ${active.name}` : ''}{st.ready ? ` · 端口 ${st.port || '—'}` : ''}
          </span>
        </div>
        <button className="btn small ghost" id="asr-refresh" onClick={load}>刷新</button>
      </div>

      {running && (
        <div className="asr-prog" id="asr-prog">
          <div className="asr-bar"><i id="asr-bar-fill" style={{ width: pct(t.done || 0, t.total || 0).toFixed(1) + '%' }}></i></div>
          <div className="asr-prog-meta">
            <span id="asr-prog-text">
              {`${mb(t.done || 0)} / ${mb(t.total || 0)} · ${pct(t.done || 0, t.total || 0).toFixed(0)}% · `}
              {t.speed > 0 ? `${(t.speed / (1 << 20)).toFixed(1)} MB/s` : '连接中'}
            </span>
            <button className="btn small ghost" id="asr-cancel" onClick={() => act({ id: t.id }, 'cancel')}>取消</button>
          </div>
        </div>
      )}

      <div className="asr-list" id="asr-list">
        {loading && <div className="asr-empty">加载中…</div>}
        {!loading && st.models.map((m) => {
          const busyThis = running && t.id === m.id;
          const busyOther = running && t.id !== m.id;
          let badge = null;
          if (m.active) badge = <span className="tag ok">使用中</span>;
          else if (m.installed) badge = <span className="tag">已下载</span>;
          else if (m.partial > 0) badge = <span className="tag">有缓存</span>;

          return (
            <div className={'asr-item' + (m.active ? ' on' : '')} data-id={m.id} key={m.id}>
              <div className="asr-main">
                <div className="asr-title">
                  <b>{m.name}</b><span className="tag">{m.tag}</span>{badge}
                  {m.id === st.default && !m.installed && <span className="tag">默认</span>}
                </div>
                <div className="asr-spec">
                  <span>{mb(m.size)}</span>
                  <span title="中文准确率">中文 {stars(m.quality)}</span>
                  <span title="相对速度">速度 {stars(m.speed)}</span>
                </div>
                <div className="asr-note">{m.note}</div>
              </div>
              <div className="asr-act">
                {busyThis ? <button className="btn small ghost" onClick={() => act(m, 'cancel')}>取消</button> : m.installed ? (
                  <>
                    {m.active
                      ? <button className="btn small ghost" disabled>已在用</button>
                      : <button className="btn small primary" disabled={busy === m.id} onClick={() => act(m, 'use')}>使用</button>}
                    {!m.active && <button className="btn small ghost" onClick={() => act(m, 'del')}>删除</button>}
                  </>
                ) : (
                  <>
                    <button className="btn small primary" disabled={busyOther || busy === m.id} onClick={() => act(m, 'dl')}>
                      {m.partial > 0 ? '继续下载' : '下载'}
                    </button>
                    {m.partial > 0 && <button className="btn small ghost" onClick={() => act(m, 'del')}>清除</button>}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="field-row two">
        <label className="field"><span>下载源</span>
          <select id="f-asrmirror" value={mirror || ''} onChange={(e) => onMirror(e.target.value)}>
            <option value="">自动（国内镜像优先，失败回落官方）</option>
            <option value="https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main">hf-mirror.com（国内）</option>
            <option value="https://huggingface.co/ggerganov/whisper.cpp/resolve/main">huggingface.co（官方）</option>
          </select>
        </label>
        <label className="field"><span>模型目录</span><input id="f-asrdir" readOnly value={st.dir || '（未找到运行时目录）'} /></label>
      </div>
      <div className="desc">模型来自 whisper.cpp 官方仓库（MIT）。下载后按 SHA-256 校验，不完整会自动重下。删除模型只影响本地文件，随时可以再下。</div>
    </div>
  );
}
