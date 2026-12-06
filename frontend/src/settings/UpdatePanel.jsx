import React from 'react';
import { useStore } from '../useStore.js';
import { api } from '../lib/api.js';
import { toast, saveConfig, clone } from '../store.js';
import { mb, speedText } from '../lib/format.js';

const withValue = (cfg, p, v) => {
  const next = clone(cfg);
  const keys = p.split('.');
  let x = next;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (!x[keys[i]] || typeof x[keys[i]] !== 'object') x[keys[i]] = {};
    x = x[keys[i]];
  }
  x[keys[keys.length - 1]] = v;
  return next;
};

function pickAsset(info) {
  const assets = info?.assets || [];
  return assets.find((a) => /windows-amd64\.zip$/i.test(a.name))
    || assets.find((a) => /\.zip$/i.test(a.name))
    || assets[0];
}

export function UpdatePanel({ cfg, set, save }) {
  const s = useStore();
  const g = cfg.github || {};
  const [st, setSt] = React.useState({
    info: null, nodes: [], cached: false, last: null, hasLast: false, running: false,
    speedTestOff: false, lastNode: '', downloadedPath: '',
  });
  const [testing, setTesting] = React.useState(false);
  const [result, setResult] = React.useState({ text: '', cls: '' });

  const pull = React.useCallback(async () => {
    try {
      const d = await api.get('/api/update/status');
      setSt((prev) => ({
        ...prev,
        task: d.task || { state: 'idle' }, last: d.last || null, hasLast: !!d.hasLast,
        running: !!d.running, speedTestOff: !!d.speedTestOff, lastNode: d.lastNode || '',
      }));
    } catch { /* 状态拉不到不影响检查更新 */ }
  }, []);

  React.useEffect(() => { pull(); }, [pull]);

  // SSE 的 update_progress 落在 store，转进本地状态。
  React.useEffect(() => {
    if (!s.updateTask) return;
    setSt((prev) => ({ ...prev, task: s.updateTask }));
    if (s.updateTask.state === 'done') {
      setSt((prev) => ({ ...prev, downloadedPath: s.updateTask.path || '' }));
      toast('更新包已下载完成，可以安装', 'ok');
    }
    if (s.updateTask.state === 'error') toast('下载失败：' + (s.updateTask.error || '未知错误') + '（可点「节点测速」换一个节点）', 'warn');
  }, [s.updateTask]);

  const task = st.task || { state: 'idle' };
  const busy = ['probing', 'downloading', 'verifying'].includes(task.state);
  React.useEffect(() => {
    if (!busy) return;
    const t = setTimeout(pull, 2500);
    return () => clearTimeout(t);
  }, [busy, task, pull]);

  const check = async () => {
    setResult({ text: '检查中…', cls: '' });
    try {
      const d = await api.get('/api/update/check');
      setSt((prev) => ({ ...prev, info: d.info || null, nodes: d.nodes || [], cached: !!d.cached, running: !!d.running }));
      setResult({ text: '', cls: '' });
      if (d.info?.error) toast(d.info.error, 'warn');
    } catch (e) {
      setResult({ text: e.message, cls: 'err' });
    }
  };

  const speedTest = async () => {
    const url = pickAsset(st.info)?.url;
    if (!url) { toast('先检查更新，拿到更新包地址后再测速', 'warn'); return; }
    if (testing) return;
    setTesting(true);
    try {
      const d = await api.post('/api/update/nodes', { url, force: true });
      setSt((prev) => ({ ...prev, nodes: d.nodes || [], cached: !!d.cached }));
      const ok = (d.nodes || []).filter((n) => n.ok).length;
      toast(ok ? `${ok} 个节点可用，已按速度排序` : '所有节点都测不通，仍可直连试试', ok ? 'ok' : 'warn');
    } catch (e) {
      toast('测速失败：' + e.message, 'warn');
    } finally {
      setTesting(false);
    }
  };

  const download = async () => {
    const asset = pickAsset(st.info);
    if (!asset) { toast('这个 Release 没有可下载的更新包，请到发布页手动下载', 'warn'); return; }
    try {
      const d = await api.post('/api/update/download', {
        url: asset.url, name: asset.name, size: asset.size || 0,
        node: g.mirror && g.mirror !== 'auto' ? g.mirror : '',
      });
      toast(d.first ? `开始下载（${d.first}）` : '开始下载', 'ok');
      setSt((prev) => ({ ...prev, task: d.task || { state: 'probing' } }));
    } catch (e) {
      toast('下载失败：' + e.message, 'warn');
    }
  };

  const apply = async () => {
    const path = st.downloadedPath || task.path;
    if (!path) { toast('还没有下载好的更新包', 'warn'); return; }
    if (st.running) { toast('正在上课，结束课堂后再安装', 'warn'); return; }
    if (!window.confirm('将退出程序、替换文件并自动重启。建议先结束当前课堂。继续吗？')) return;
    try {
      await api.post('/api/update/apply', { path, version: st.info?.latest || '' });
      document.body.innerHTML = '<div style="display:flex;height:100vh;align-items:center;justify-content:center;flex-direction:column;gap:12px;font-family:system-ui,sans-serif;color:#666">'
        + '<div style="font-size:18px">正在安装更新…</div>'
        + '<div style="font-size:13px">程序已退出，升级助手正在替换文件，完成后会自动重新打开。</div></div>';
    } catch (e) {
      toast('安装失败：' + e.message, 'warn');
    }
  };

  const info = st.info;
  const asset = pickAsset(info);
  const pct = task.total > 0 ? Math.min(100, (task.done * 100) / task.total) : 0;
  const nodeOptions = [{ id: 'auto', name: '自动测速（推荐）' }, { id: 'off', name: '只连 GitHub' }]
    .concat((st.nodes || []).map((n) => ({ id: n.id, name: '固定：' + n.name })));

  return (
    <>
      <h3>更新</h3>
      <div className="field-row two">
        <label className="field"><span>GitHub 仓库</span>
          <input id="f-repo" value={g.repo || ''} placeholder="owner/name"
            onChange={(e) => set('github.repo', e.target.value)} onBlur={() => save(true)} /></label>
        <label className="field"><span>Token（可选，私有仓库需要）</span>
          <input id="f-ghtoken" type="password" value={g.token || ''} placeholder="ghp_..."
            onChange={(e) => set('github.token', e.target.value)} onBlur={() => save(true)} /></label>
      </div>
      <div className="desc">从 GitHub Releases 检查新版本。国内直连 GitHub 下载常常只有几十 KB/s，下载时会自动挑选最快的加速节点。</div>

      <div className="up-toolbar">
        <button className="btn small primary" id="btn-update-check" onClick={check}>检查更新</button>
        <button className="btn small ghost" id="btn-update-speedtest" onClick={speedTest} disabled={testing}>
          {testing ? '测速中…' : '节点测速'}
        </button>
        <label className="up-inline"><span>节点策略</span>
          <select id="f-upmirror" value={g.mirror || 'auto'} onChange={(e) => {
            const next = withValue(cfg, 'github.mirror', e.target.value);
            set('github.mirror', e.target.value);
            saveConfig(true, next);
            toast(e.target.value === 'off' ? '只用直连 GitHub' : '自动测速选节点', 'ok');
          }}>
            {nodeOptions.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
        </label>
        <label className="up-inline up-auto">
          <span>启动时自动检查</span>
          <span className="switch"><input type="checkbox" id="f-checkupdates" checked={!!g.checkUpdates}
            onChange={(e) => {
              const next = withValue(cfg, 'github.checkUpdates', e.target.checked);
              set('github.checkUpdates', e.target.checked);
              saveConfig(true, next);
            }} /><i></i></span>
        </label>
      </div>

      <div className="up-nodes" id="up-nodes">
        <div className="up-node-head">
          <span>加速节点</span>
          <span className="hint">{st.cached ? '（缓存结果，可重新测速）' : st.speedTestOff ? '（已关闭自动测速）' : ''}</span>
        </div>
        {!(st.nodes || []).length && <div className="up-empty">还没有节点信息。点「检查更新」或「节点测速」获取。</div>}
        {(st.nodes || []).map((n, i) => {
          const best = i === 0 && n.ok;
          return (
            <div className={'up-node' + (best ? ' on' : '')} key={n.id || i}>
              <div className="up-node-name">
                <b>{n.name}</b>{n.custom && <span className="tag">自定义</span>}{best && <span className="tag ok">最快</span>}
              </div>
              <div className="up-node-note">{n.note || ''}</div>
              <div className="up-node-meta">
                <span>{n.tested && n.ok ? `首字 ${n.latency} ms` : '—'}</span>
                <span>{n.size ? mb(n.size) : ''}</span>
                {!n.tested ? <span className="tag">未测速</span>
                  : n.ok ? <span className="tag ok">{speedText(n.speed)}</span>
                    : <span className="tag bad">{n.error || '不可用'}</span>}
              </div>
            </div>
          );
        })}
      </div>

      {result.text && <div className={'up-result ' + result.cls} id="up-result">{result.text}</div>}

      {!result.text && info && (
        <div className={'up-result ' + (info.hasUpdate ? 'ok' : '')} id="up-result">
          <div className="up-ver">
            {info.error ? info.error : [
              info.hasUpdate ? `发现新版本 ${info.latest}（当前 ${info.current}）` : `已是最新版本（${info.current}）`,
              info.source ? `检查方式：${info.source}` : '',
              info.publishedAt ? `发布时间：${info.publishedAt}` : '',
              asset ? `更新包：${asset.name}（${mb(asset.size || 0)}）` : (info.hasUpdate ? '这个 Release 里没有找到更新包，请到发布页手动下载。' : ''),
            ].filter(Boolean).join(' · ')}
          </div>
          {info.notes && <pre className="up-notes">{info.notes.slice(0, 1200)}</pre>}
        </div>
      )}

      {(busy || task.state === 'done' || task.state === 'error' || task.state === 'canceled') && (
        <div className="asr-prog up-prog" id="up-prog">
          <div className="asr-bar"><i id="up-bar-fill" style={{ width: pct.toFixed(1) + '%' }}></i></div>
          <div className="asr-prog-meta">
            <span id="up-prog-text">
              {task.state === 'probing' ? '正在测速选节点…'
                : task.state === 'verifying' ? '校验更新包…'
                  : task.state === 'done' ? `已下载 ${mb(task.done || 0)}${task.node ? '（' + task.node + '）' : ''}`
                    : task.state === 'error' ? '失败：' + (task.error || '未知错误')
                      : task.state === 'canceled' ? '已取消'
                        : `${mb(task.done || 0)} / ${mb(task.total || 0)} · ${pct.toFixed(0)}% · ${speedText(task.speed)}${task.node ? ' · ' + task.node : ''}`}
            </span>
            {busy && <button className="btn small ghost" id="up-cancel" onClick={async () => {
              await api.post('/api/update/cancel', {});
              toast('已取消下载', '');
              pull();
            }}>取消</button>}
          </div>
        </div>
      )}

      {info?.hasUpdate && (
        <div className="row up-actions" id="up-actions">
          <button className="btn small primary" id="btn-update-download" disabled={!asset} onClick={download}>下载更新包</button>
          <button className="btn small primary" id="btn-update-apply" hidden={!(task.state === 'done' && task.path)} onClick={apply}>安装并重启</button>
          <button className="btn small ghost" id="btn-update-page" disabled={!info.url} onClick={() => info.url && window.open(info.url, '_blank')}>打开发布页</button>
        </div>
      )}

      <details className="up-adv">
        <summary>高级：自定义加速节点</summary>
        <div className="field">
          <label>每行一个 https 前缀，例如 https://ghfast.top/</label>
          <textarea id="f-upmirrors" rows={3} placeholder="https://your-proxy.example/"
            value={(g.mirrors || []).join('\n')}
            onChange={(e) => set('github.mirrors', e.target.value.split('\n'))}
            onBlur={() => {
              const list = (cfg.github?.mirrors || []).map((x) => x.trim()).filter(Boolean);
              const next = withValue(cfg, 'github.mirrors', list);
              set('github.mirrors', list);
              saveConfig(true, next);
              toast('自定义节点已保存，点「节点测速」验证', 'ok');
            }} />
          <div className="desc">自定义节点同样参与测速。私有仓库带 Token 时只走直连——第三方节点拿不到你的鉴权。</div>
        </div>
        <div className="desc" id="up-last">
          {st.hasLast && st.last && (st.last.ok
            ? `上次升级：${(st.last.at || '').replace('T', ' ').slice(0, 16)} 从 ${st.last.from || '?'} 到 ${st.last.to || '?'} 成功（${st.last.files || 0} 个文件）。日志：${st.last.log || '—'}`
            : `上次升级：${(st.last.at || '').replace('T', ' ').slice(0, 16)} 失败 —— ${st.last.error || '未知原因'}（已回滚到旧版本）。日志：${st.last.log || '—'}`)}
        </div>
      </details>
    </>
  );
}
