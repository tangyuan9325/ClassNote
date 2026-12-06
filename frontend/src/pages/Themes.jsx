import React from 'react';
import { useStore } from '../useStore.js';
import { api } from '../lib/api.js';
import { toast, openSettings, applyThemeNow, deleteTheme, importTheme } from '../store.js';

const swatchOf = (t) => {
  const vars = t.vars || {};
  return {
    bg: vars.bg || (t.id === 'graphite' ? '#1a1a19' : t.id === 'mist' ? '#f4f6f8' : t.id === 'forest' ? '#141815' : '#faf9f5'),
    accent: t.swatch || vars.accent || '#c96442',
    line: vars.line || (t.id === 'graphite' ? '#312e2a' : t.id === 'mist' ? '#dde4ea' : t.id === 'forest' ? '#2a332c' : '#e6e1d5'),
  };
};

function ThemeTile({ t, kind, active }) {
  const c = swatchOf(t);
  const exportTheme = () => {
    const blob = new Blob([JSON.stringify({ format: 'classnote-theme', version: 1, theme: { id: t.id, name: t.name, vars: t.vars } }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'classnote-theme-' + t.id + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const installMarket = async () => {
    try {
      await importTheme(t);
      await applyThemeNow(t.id);
      toast('已安装并应用 ' + t.name, 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <div className={'theme-tile' + (active ? ' active' : '')}>
      <div className="theme-swatch">
        <i style={{ background: c.bg }}></i>
        <i style={{ background: c.accent }}></i>
        <i style={{ background: c.line }}></i>
      </div>
      <div className="t-name">
        <span>{t.name || t.id}</span>
        <span className="t-badge">{active ? '使用中' : kind === 'builtin' ? '内置' : kind === 'custom' ? '自定义' : '社区'}</span>
      </div>
      <span className="t-note">{t.note || t.author || ''}</span>
      <div className="t-actions">
        {kind === 'market' && <button className="btn small primary" onClick={installMarket}>安装并应用</button>}
        {kind !== 'market' && (active
          ? <button className="btn small ghost" disabled>已应用</button>
          : <button className="btn small primary" onClick={() => applyThemeNow(t.id)}>应用</button>)}
        {kind === 'custom' && <button className="btn small" onClick={exportTheme}>导出</button>}
        {kind === 'custom' && (
          <button className="btn small danger" onClick={() => {
            if (window.confirm(`删除主题「${t.name}」？`)) deleteTheme(t.id);
          }}>删除</button>
        )}
      </div>
    </div>
  );
}

export function ThemesPage() {
  const s = useStore();
  const page = s.page;
  const [tab, setTab] = React.useState('all');
  const [filter, setFilter] = React.useState('');
  const [market, setMarket] = React.useState([]);
  const [loaded, setLoaded] = React.useState(false);
  const fileRef = React.useRef(null);

  const load = React.useCallback(async (force) => {
    if (loaded && !force) return;
    try {
      const d = await api.get('/api/themes/market');
      setMarket(d.themes || []);
    } catch {
      setMarket([]);
    }
    setLoaded(true);
  }, [loaded]);

  React.useEffect(() => { if (page === 'themes') load(); }, [page, load]);

  const builtins = (s.boot?.themes || []).map((t) => ({ ...t, kind: 'builtin' }));
  const customs = (s.cfg?.ui?.customThemes || []).map((t) => ({ ...t, kind: 'custom' }));
  const f = filter.trim().toLowerCase();
  const match = (t) => !f || [t.name, t.note, t.author, t.id].join(' ').toLowerCase().includes(f);

  let sections;
  if (tab === 'all') sections = [['内置主题', builtins.filter(match), 'builtin'], ['我的主题', customs.filter(match), 'custom'], ['社区分享', market.filter(match), 'market']];
  else if (tab === 'mine') sections = [['内置主题', builtins.filter(match), 'builtin'], ['我的主题', customs.filter(match), 'custom']];
  else sections = [['社区分享', market.filter(match), 'market']];

  const total = sections.reduce((a, x) => a + x[1].length, 0);

  return (
    <section className="view page-view" id="view-themes" hidden={page !== 'themes'}>
      <div className="page-head">
        <div>
          <span className="eyebrow">Themes</span>
          <h2>主题商店</h2>
          <p>内置主题、你的自定义主题与社区分享都在这里。应用后立即生效并写入本机配置。</p>
        </div>
        <div className="page-actions">
          <button className="btn small" id="th-new" onClick={() => openSettings('appearance')}>自定义主题</button>
          <button className="btn small" id="th-refresh" onClick={() => load(true)}>刷新</button>
        </div>
      </div>

      <div className="store-toolbar">
        <input id="th-search" placeholder="搜索主题名称、作者…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <div className="store-tabs" id="th-tabs">
          {[['all', '全部'], ['mine', '我的'], ['market', '社区']].map(([id, label]) => (
            <button key={id} data-tab={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        <button className="btn small ghost" id="th-import" onClick={() => fileRef.current?.click()}>导入 JSON</button>
        <input type="file" id="th-file" ref={fileRef} accept="application/json" hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            try {
              const data = JSON.parse(await file.text());
              const d = await importTheme(data);
              toast('已导入 ' + (d.theme?.name || '主题'), 'ok');
            } catch (err) { toast(err.message, 'err'); }
          }} />
      </div>

      <div className="theme-store" id="th-list">
        {!loaded && <div className="side-empty">加载中…</div>}
        {loaded && sections.map(([title, list, kind]) => (
          <div className="theme-section" key={title}>
            <h3>{title}</h3>
            <div className="theme-store-grid">
              {!list.length && <div className="store-empty">{kind === 'market' ? '社区暂时没有主题' : '还没有主题'}</div>}
              {list.map((t) => (
                <ThemeTile key={kind + t.id} t={t} kind={kind} active={s.cfg?.ui?.theme === t.id} />
              ))}
            </div>
          </div>
        ))}
        {loaded && !total && <div className="store-empty">没有匹配的主题</div>}
      </div>
    </section>
  );
}
