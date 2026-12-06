import React from 'react';
import { useStore } from '../useStore.js';
import { api } from '../lib/api.js';
import { toast } from '../store.js';
import { fmtNum } from '../lib/format.js';

const KIND_LABEL = { skill: '提示词', tool: '工具', ui: '界面', external: 'DSH 引用' };
const CHANNEL_NOTE = { classnote: '提示词型插件，装完即用', dsh: 'DeepSeek Harness 生态插件索引，需 DSH 运行时' };
const PHASE_LABEL = { idle: '未安装', download: '下载 Node', installing: '安装运行时', starting: '启动中', running: '运行中', stopped: '已就绪', error: '出错' };

const iconText = (name) => (name || '?').trim().slice(0, 1).toUpperCase();

function CapRow({ p }) {
  const out = [...(p.capabilities || []).map((c) => ['on', c]), ...(p.permissions || []).map((c) => ['', c])];
  if (!out.length) return null;
  return <div className="cap-row">{out.map(([cls, c], i) => <span key={i} className={'cap ' + cls}>{c}</span>)}</div>;
}

function DshPanel({ onInstalled }) {
  const s = useStore();
  const [st, setSt] = React.useState(null);
  const [frame, setFrame] = React.useState({ open: false, url: '' });
  const [logOpen, setLogOpen] = React.useState(false);
  const logRef = React.useRef(null);

  const pull = React.useCallback(async () => {
    try { setSt(await api.get('/api/dsh/status')); } catch (e) { setSt({ phase: 'error', error: e.message }); }
  }, []);

  React.useEffect(() => {
    pull();
    const t = setInterval(() => { if (!document.hidden) pull(); }, 3000);
    return () => clearInterval(t);
  }, [pull]);

  React.useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [s.dshLogs.length, logOpen]);

  if (!st) {
    return (
      <div className="dsh-panel" id="dsh-panel">
        <div className="dsh-panel-head"><div className="dsh-panel-title"><b>DSH 运行时</b><span className="tag">检测中</span></div></div>
      </div>
    );
  }

  const busy = st.busy || ['installing', 'download', 'starting'].includes(st.phase);
  const bits = [];
  if (st.nodeOk) bits.push('Node ' + st.nodeVersion); else if (st.minNode) bits.push('需要 Node ≥ ' + st.minNode);
  if (st.dshVersion) bits.push('DSH ' + st.dshVersion);
  if (st.running && st.port) bits.push('127.0.0.1:' + st.port);
  if (st.plugins?.length) bits.push(st.plugins.length + ' 个插件');

  const start = async () => {
    try {
      const d = await api.post('/api/dsh/start', {});
      toast('DSH 已启动', 'ok');
      if (d.url) { setFrame({ open: true, url: d.url }); }
      pull();
    } catch (e) { toast(e.message, 'err'); }
  };

  const stop = async () => {
    try {
      await api.post('/api/dsh/stop', {});
      toast('DSH 已停止', 'ok');
      setFrame({ open: false, url: '' });
      pull();
    } catch (e) { toast(e.message, 'err'); }
  };

  const install = async () => {
    try {
      await api.post('/api/dsh/install', {});
      toast('开始安装，进度在下方日志里', 'ok');
      setLogOpen(true);
      pull();
    } catch (e) { toast(e.message, 'err'); }
  };

  const toggleFrame = async () => {
    if (frame.open) { setFrame({ open: false, url: '' }); return; }
    try {
      const cur = await api.get('/api/dsh/status');
      if (!cur.url) { toast('DSH 还没启动', 'err'); return; }
      setFrame({ open: true, url: cur.url });
      onInstalled?.();
    } catch (e) { toast(e.message, 'err'); }
  };

  const external = async () => {
    try {
      const cur = await api.get('/api/dsh/status');
      if (cur.url) window.open(cur.url, '_blank', 'noopener');
      else toast('DSH 还没启动', 'err');
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <div className="dsh-panel" id="dsh-panel">
      <div className="dsh-panel-head">
        <div className="dsh-panel-title">
          <b>DSH 运行时</b>
          <span className={'tag' + (st.phase === 'running' ? ' ok' : st.phase === 'error' ? ' bad' : '')} id="dsh-phase">
            {PHASE_LABEL[st.phase] || st.phase || '未知'}
          </span>
          <span className={'hint' + (st.error && st.phase === 'error' ? ' err' : '')} id="dsh-meta">
            {st.error && st.phase === 'error' ? st.error : bits.join(' · ')}
          </span>
        </div>
        <div className="dsh-panel-actions" id="dsh-actions">
          {busy && <span className="hint">处理中…</span>}
          {!busy && !st.installed && (
            <>
              <button className="btn small primary" onClick={install}>安装 DSH 运行时</button>
              <span className="hint">约 600 MB，只需装一次</span>
            </>
          )}
          {!busy && st.installed && (
            st.running ? (
              <>
                <button className="btn small primary" onClick={toggleFrame}>{frame.open ? '收起界面' : '在页面内打开'}</button>
                <button className="btn small ghost" onClick={external}>新窗口打开</button>
                <button className="btn small ghost" onClick={stop}>停止</button>
              </>
            ) : <button className="btn small primary" onClick={start}>启动 DSH</button>
          )}
          {!busy && <button className="btn small ghost" onClick={() => setLogOpen(!logOpen)}>日志</button>}
        </div>
      </div>
      {logOpen && (
        <div className="dsh-log" id="dsh-log" ref={logRef}>
          {s.dshLogs.map((l, i) => <div key={i} className={'dsh-log-line' + (l.level === 'err' ? ' err' : '')}>{l.line}</div>)}
          {!s.dshLogs.length && <div className="dsh-log-line">（暂无日志）</div>}
        </div>
      )}
      {frame.open && (
        <div className="dsh-frame-wrap" id="dsh-frame-wrap">
          <iframe id="dsh-frame" title="DeepSeek Harness" src={frame.url} referrerPolicy="no-referrer"></iframe>
        </div>
      )}
    </div>
  );
}

async function installDshPlugin(pkg) {
  const st = await api.get('/api/dsh/status');
  if (!st.installed) throw new Error('先装 DSH 运行时（插件页顶部），再装插件');
  try {
    return await api.post('/api/dsh/plugin', { package: pkg, action: 'add' });
  } catch (e) {
    if (!e.incompatible) throw e;
    const ok = window.confirm(`${e.message}\n\n仍然安装可能让 DSH 崩溃或丢数据，只在你确定要试的时候继续。\n\n要强行安装吗？`);
    if (!ok) throw new Error('已取消安装');
    return api.post('/api/dsh/plugin', { package: pkg, action: 'add', force: true });
  }
}

export function PluginsPage() {
  const page = useStore().page;
  const [tab, setTab] = React.useState('market');
  const [filter, setFilter] = React.useState('');
  const [channel, setChannel] = React.useState('classnote');
  const [category, setCategory] = React.useState('');
  const [market, setMarket] = React.useState({ items: [], channels: [], categoryList: [], total: 0, source: '', stale: false });
  const [local, setLocal] = React.useState([]);
  const [broken, setBroken] = React.useState([]);
  const [dshNames, setDshNames] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [editor, setEditor] = React.useState({ id: '', text: '' });
  const [busyId, setBusyId] = React.useState('');

  const load = React.useCallback(async (force) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ channel, q: filter.trim(), category });
      const [mk, lc] = await Promise.all([
        api.get('/api/plugins/market?' + qs.toString()).catch((e) => ({ ok: false, error: e.message, items: [], channels: [], categoryList: [], total: 0 })),
        api.get('/api/plugins'),
      ]);
      setMarket(mk || {});
      setLocal(lc.skills || []);
      setBroken(lc.broken || []);
      if (force && !mk.ok) toast('市场清单拉取失败，已显示本地内容', 'err');
      if (channel === 'dsh') {
        try { setDshNames((await api.get('/api/dsh/status')).plugins || []); } catch { setDshNames([]); }
      }
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      setLoading(false);
    }
  }, [channel, filter, category]);

  React.useEffect(() => { if (page === 'plugins') load(); }, [page, load]);

  React.useEffect(() => {
    if (page !== 'plugins') return;
    const t = setTimeout(() => load(), 250);
    return () => clearTimeout(t);
  }, [filter]);

  const install = async (item) => {
    setBusyId(item.id || item.name);
    try {
      if (item.kind === 'external') {
        await installDshPlugin(item.package || item.name);
        toast('已装进 DSH：' + item.name, 'ok');
      } else {
        await api.post('/api/plugins/install', { item, channel });
        toast('已安装 ' + item.name, 'ok');
      }
      load();
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      setBusyId('');
    }
  };

  const copyCmd = async (item) => {
    const cmd = `dsh plugin --profile web add ${item.package || item.name}`;
    try { await navigator.clipboard.writeText(cmd); toast('已复制：' + cmd, 'ok'); }
    catch { window.prompt('复制这条命令到 DSH 里安装：', cmd); }
  };

  const toggle = async (sk, enabled) => {
    try {
      await api.post('/api/plugins/toggle', { id: sk.id, enabled });
      toast((enabled ? '已启用 ' : '已停用 ') + sk.name, 'ok');
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  const remove = async (sk) => {
    if (!window.confirm(`删除插件「${sk.name}」？`)) return;
    try { await api.post('/api/plugins/delete', { id: sk.id }); toast('已删除', 'ok'); load(); }
    catch (e) { toast(e.message, 'err'); }
  };

  const savePrompt = async (sk) => {
    try {
      await api.post('/api/plugins/save', { ...sk, prompt: editor.text, enabled: sk.enabled });
      toast('提示词已保存', 'ok');
      setEditor({ id: '', text: '' });
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  const installedSet = new Set(local.map((x) => x.id));
  const list = market.items || [];
  const channels = market.channels?.length ? market.channels : [
    { id: 'classnote', name: 'ClassNote', note: CHANNEL_NOTE.classnote, count: 0 },
    { id: 'dsh', name: 'DeepSeek Harness', note: CHANNEL_NOTE.dsh, count: 0 },
  ];

  return (
    <section className="view page-view" id="view-plugins" hidden={page !== 'plugins'}>
      <div className="page-head">
        <div>
          <span className="eyebrow">Plugins</span>
          <h2>插件商城</h2>
          <p>ClassNote 渠道的插件是声明式的：只声明提示词、要用的工具和界面槽位，由 ClassNote 解释执行，第三方代码不会在本机运行。DSH 渠道收录 DeepSeek Harness 生态的 4000+ 插件，装好 DSH 运行时后可以直接在本机安装、运行，界面也能嵌在这一页里。</p>
        </div>
        <div className="page-actions">
          <button className="btn small" id="pl-refresh" onClick={() => load(true)}>刷新</button>
        </div>
      </div>

      <div className="store-toolbar">
        <input id="pl-search" placeholder="搜索插件名称、用途、作者…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <div className="store-tabs" id="pl-tabs">
          <button data-tab="market" className={tab === 'market' ? 'active' : ''} onClick={() => setTab('market')}>发现</button>
          <button data-tab="installed" className={tab === 'installed' ? 'active' : ''} onClick={() => setTab('installed')}>
            已安装 <span id="pl-count">{local.length}</span>
          </button>
        </div>
      </div>

      <div className="market-channels" id="pl-channels">
        {channels.map((c) => (
          <button key={c.id} className={'market-channel' + (c.id === channel ? ' active' : '')} data-channel={c.id}
            onClick={() => { setChannel(c.id); setCategory(''); }}>
            <b>{c.name}</b>
            <span>{c.id === channel ? (market.total ?? c.count ?? 0) + ' 个条目' : (c.count || 0) + ' 个插件'}</span>
          </button>
        ))}
        <div className="hint" style={{ alignSelf: 'center', maxWidth: 420 }}>
          {channels.find((c) => c.id === channel)?.note || CHANNEL_NOTE[channel] || ''}
        </div>
      </div>

      <DshPanel onInstalled={() => load()} />

      {channel === 'dsh' && (
        <div className="store-toolbar" id="pl-subbar">
          <select id="pl-category" style={{ maxWidth: 200 }} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">全部分类</option>
            {(market.categoryList || []).map((c) => <option key={c.id} value={c.id}>{c.name}（{c.count}）</option>)}
          </select>
          <span className="hint" id="pl-source">索引：{market.source || 'dsh-plugin-catalog'}{market.stale ? ' · 离线快照' : ''}</span>
        </div>
      )}

      {!!broken.length && (
        <div className="broken-plugins store-empty">
          <b>有 {broken.length} 个插件文件读不进来：</b>
          {broken.slice(0, 5).map((b, i) => <div key={i}>{b.file} — {b.reason}</div>)}
        </div>
      )}

      <div className="store-list" id="pl-list">
        {loading && <div className="side-empty">加载中…</div>}

        {!loading && tab === 'installed' && !local.length && <div className="store-empty">还没有安装插件，去「发现」看看</div>}

        {!loading && tab === 'installed' && local.map((sk) => (
          <React.Fragment key={sk.id}>
            <div className="store-row">
              <div className="store-icon alt">{iconText(sk.name)}</div>
              <div className="store-main">
                <b>{sk.name} <span className="tag">{KIND_LABEL[sk.kind] || sk.kind || '提示词'}</span>
                  {sk.version && <span className="tag">v{sk.version}</span>}
                  {sk.builtIn && <span className="tag">内置</span>}</b>
                <p>{sk.description || '没有描述'}</p>
                {sk.kind === 'external'
                  ? <div className="desc" style={{ opacity: 0.7, fontSize: 11.5 }}>{sk.source || sk.homepage || ''} · 需要 DSH 才能运行</div>
                  : <CapRow p={sk} />}
              </div>
              <div className="store-actions">
                {sk.kind !== 'external' && (
                  <label className="switch" title={sk.enabled ? '已启用' : '已停用'}>
                    <input type="checkbox" checked={!!sk.enabled} onChange={(e) => toggle(sk, e.target.checked)} /><i></i>
                  </label>
                )}
                {sk.kind === 'skill' && (
                  <button className="btn small ghost" onClick={() => setEditor(editor.id === sk.id ? { id: '', text: '' } : { id: sk.id, text: sk.prompt || '' })}>编辑</button>
                )}
                <button className="btn small danger" onClick={() => remove(sk)}>删除</button>
              </div>
            </div>
            {editor.id === sk.id && (
              <div className="skill-edit">
                <div className="desc" style={{ margin: '0 0 8px' }}>编辑提示词，启用后会并入课堂助手与 Agent 的系统指令。</div>
                <textarea value={editor.text} onChange={(e) => setEditor({ ...editor, text: e.target.value })} />
                <div className="row" style={{ gap: 8, marginTop: 8 }}>
                  <button className="btn small primary" onClick={() => savePrompt(sk)}>保存</button>
                  <button className="btn small ghost" onClick={() => setEditor({ id: '', text: '' })}>取消</button>
                </div>
              </div>
            )}
          </React.Fragment>
        ))}

        {!loading && tab === 'market' && !list.length && (
          <div className="store-empty">{filter ? '没有匹配的插件' : '这个渠道暂时没有插件'}</div>
        )}

        {!loading && tab === 'market' && list.map((it) => {
          const ext = it.kind === 'external';
          const has = ext ? dshNames.includes(it.package || it.name) : installedSet.has(it.id);
          return (
            <div className="store-row" key={it.id || it.name}>
              <div className={'store-icon' + (ext ? ' alt' : '')}>{iconText(it.name)}</div>
              <div className="store-main">
                <b>{it.name} {ext && <span className="tag">DSH</span>} {it.version && <span className="tag">v{it.version}</span>}</b>
                <p>{it.description || '没有描述'}</p>
                {ext
                  ? <div className="desc" style={{ opacity: 0.7, fontSize: 11.5 }}>{it.module || it.category || ''} · {it.url || ''}</div>
                  : <CapRow p={it} />}
              </div>
              <div className="store-meta">
                {it.downloads ? <span>↓ {fmtNum(it.downloads)}</span> : null}
                {it.stars ? <span className="star">★ {fmtNum(it.stars)}</span> : null}
              </div>
              <div className="store-actions">
                <button className={'btn small ' + (has ? 'ghost' : 'primary')} disabled={has || busyId === (it.id || it.name)}
                  onClick={() => install(it)}>
                  {busyId === (it.id || it.name) ? '安装中…' : has ? '已安装' : ext ? '安装到 DSH' : '安装'}
                </button>
                {ext && <button className="btn small ghost" onClick={() => copyCmd(it)}>复制命令</button>}
                {ext && <button className="btn small ghost" onClick={() => it.url && window.open(it.url, '_blank', 'noopener')}>仓库</button>}
              </div>
            </div>
          );
        })}

        {!loading && tab === 'market' && market.total > list.length && (
          <div className="store-empty">共 {market.total} 个条目，已显示前 {list.length} 个，用搜索或分类缩小范围</div>
        )}
      </div>
    </section>
  );
}
