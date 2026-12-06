import React from 'react';
import { useStore } from '../useStore.js';
import { api } from '../lib/api.js';
import {
  toast, saveConfig, clone, applyTheme, applyUiStyle, applyDensity, openSettings,
  setBgPreview, clearBgPreview, adoptConfig,
} from '../store.js';
import { UpdatePanel } from './UpdatePanel.jsx';

const read = (o, p) => p.split('.').reduce((x, k) => (x ? x[k] : undefined), o);
const write = (o, p, v) => {
  const keys = p.split('.');
  let x = o;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (!x[keys[i]] || typeof x[keys[i]] !== 'object') x[keys[i]] = {};
    x = x[keys[i]];
  }
  x[keys[keys.length - 1]] = v;
};
const withValue = (cfg, p, v) => {
  const next = clone(cfg);
  write(next, p, v);
  return next;
};

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/* ---------------- 集成 ---------------- */

export function IntegrationsTab({ cfg, set }) {
  const [st, setSt] = React.useState(null);
  const [plug, setPlug] = React.useState(null);

  const refresh = React.useCallback(async () => {
    try { setSt(await api.get('/api/integrations/status')); } catch { /* ignore */ }
    try { setPlug(await api.get('/api/integrations/classisland/plugin')); } catch { setPlug(null); }
  }, []);

  React.useEffect(() => { refresh(); }, [refresh]);

  const ci = cfg.integrations?.classIsland || {};
  const icc = cfg.integrations?.icc || {};
  const ciState = st?.classIsland || {};
  const iccState = st?.icc || {};

  const pick = async (title, cb) => {
    try {
      const d = await api.get('/api/dialog/file?title=' + encodeURIComponent(title) + '&filter=' + encodeURIComponent('程序 (*.exe)|*.exe'));
      if (d.path) cb(d.path);
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <h3>ClassIsland 课表</h3>
      <div className="desc">读取 ClassIsland 的课表文件判断上下课与学科。可选择程序本体，程序会自动定位 data 目录。</div>
      <label className="field"><span>ClassIsland.exe</span>
        <input id="f-ciexe" value={ci.exePath || ''} placeholder="留空则自动探测"
          onChange={(e) => set('integrations.classIsland.exePath', e.target.value)} /></label>
      <label className="field"><span>数据目录</span>
        <input id="f-cidir" value={ci.dataDir || ''} placeholder="…\\ClassIsland\\data"
          onChange={(e) => set('integrations.classIsland.dataDir', e.target.value)} /></label>
      <div className="switch-row">
        <div><div className="label">启用课表联动</div><div className="sub">关闭后只能手动开始/结束</div></div>
        <label className="switch"><input type="checkbox" id="f-cien" checked={!!ci.enabled}
          onChange={(e) => set('integrations.classIsland.enabled', e.target.checked)} /><i></i></label>
      </div>
      <div className="panel" style={{ margin: '10px 0 18px', padding: '12px 14px' }}>
        <div className="kv"><span>当前状态</span><b id="f-cistate">
          {!st ? '检测中…' : ciState.detected ? (ciState.inClass ? `上课中 · ${ciState.current?.subject || ''}` : '已读取课表 · 当前无课') : '未检测到'}
        </b></div>
        <div className="kv"><span>课表文件</span><b id="f-cifile">{ciState.profile || '—'}</b></div>
      </div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
        <button className="btn small" id="f-cipick" onClick={() => pick('选择 ClassIsland.exe', (p) => { set('integrations.classIsland.exePath', p); toast('已选择，保存后生效', 'ok'); })}>选择 ClassIsland.exe</button>
        <button className="btn small ghost" id="f-cireload" onClick={refresh}>刷新状态</button>
      </div>

      <h3>ClassIsland 注入插件</h3>
      <div className="desc">把联动插件装进 ClassIsland 后，上课/下课与当前科目会实时注入，比读取课表文件更准；ClassNote 也能让 ClassIsland 弹出课堂提醒。</div>
      <div className="panel" style={{ margin: '10px 0 12px', padding: '12px 14px' }}>
        <div className="kv"><span>安装状态</span><b id="f-ciplugin">{!plug ? '检测中…' : plug.installed ? `已安装 ${plug.version || ''}` : '未安装'}</b></div>
        <div className="kv"><span>连接</span><b id="f-cipluginlink">
          {!plug ? '—' : plug.running
            ? `已连接 · 端口 ${plug.port}${plug.state?.inClass ? ' · 上课中 ' + (plug.state.subject || '') : ' · 当前无课'}`
            : plug.installed ? '未运行（重启 ClassIsland 后加载）' : '—'}
        </b></div>
        <div className="kv"><span>插件目录</span><b id="f-ciplugindir" style={{ fontSize: 11, fontWeight: 400 }}>{plug?.pluginsDir || '—'}</b></div>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button className="btn small primary" id="f-ciinstall" onClick={async () => {
          try { const d = await api.post('/api/integrations/classisland/install', {}); toast(d.plugin?.installed ? '插件已安装，重启 ClassIsland 后生效' : '已写入插件文件', 'ok'); refresh(); }
          catch (e) { toast(e.message, 'err'); }
        }}>安装 / 更新插件</button>
        <button className="btn small" id="f-citest" onClick={async () => {
          try {
            const d = await api.get('/api/integrations/classisland/plugin');
            if (d.running) toast(`已连接 · ${d.state?.inClass ? '上课中 ' + d.state.subject : '当前无课'}`, 'ok');
            else toast(d.error || '插件未运行', 'err');
            refresh();
          } catch (e) { toast(e.message, 'err'); }
        }}>测试连接</button>
        <button className="btn small" id="f-cinotify" onClick={async () => {
          try { await api.post('/api/integrations/classisland/notify', { title: 'ClassNote', body: '这是一条来自课记的测试提醒。' }); toast('已在 ClassIsland 弹出提醒', 'ok'); }
          catch (e) { toast(e.message, 'err'); }
        }}>发送测试提醒</button>
        <button className="btn small danger" id="f-ciuninstall" onClick={async () => {
          if (!window.confirm('从 ClassIsland 卸载 ClassNote 联动插件？')) return;
          try { await api.post('/api/integrations/classisland/uninstall', {}); toast('已卸载', 'ok'); refresh(); }
          catch (e) { toast(e.message, 'err'); }
        }}>卸载插件</button>
      </div>
      <div className="desc" style={{ marginTop: 10 }}>安装后需要重启 ClassIsland 才会加载插件；状态接口只监听本机 127.0.0.1。</div>

      <h3>InkCanvasForClass CE</h3>
      <div className="desc">ICC 运行时注入桥接插件，可实时接收放映/翻页事件；未注入也能正常检测放映。</div>
      <label className="field"><span>InkCanvasForClass.exe</span>
        <input id="f-iccexe" value={icc.exePath || ''} placeholder="留空则自动从进程定位"
          onChange={(e) => set('integrations.icc.exePath', e.target.value)} /></label>
      <label className="field"><span>插件目录</span>
        <input id="f-iccdir" value={icc.pluginDir || ''} placeholder="…\\InkCanvasForClass\\Plugins"
          onChange={(e) => set('integrations.icc.pluginDir', e.target.value)} /></label>
      <div className="switch-row">
        <div><div className="label">启用 ICC 联动</div><div className="sub">检测进程与插件状态</div></div>
        <label className="switch"><input type="checkbox" id="f-iccen" checked={!!icc.enabled}
          onChange={(e) => set('integrations.icc.enabled', e.target.checked)} /><i></i></label>
      </div>
      <div className="panel" style={{ margin: '10px 0 14px', padding: '12px 14px' }}>
        <div className="kv"><span>运行状态</span><b id="f-iccstate">{!st ? '检测中…' : iccState.running ? `运行中 · ${iccState.windowTitle || ''}` : '未运行'}</b></div>
        <div className="kv"><span>插件</span><b id="f-iccplugin">{!st ? '—' : iccState.pluginInstalled ? `已安装（${iccState.pluginVersion}）` : '未安装'}</b></div>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button className="btn small" id="f-iccinject" onClick={async () => {
          try { const d = await api.post('/api/integrations/icc/inject', {}); toast(d.ok ? (d.message || '已注入') : (d.error || '注入失败'), d.ok ? 'ok' : 'err'); refresh(); }
          catch (e) { toast(e.message, 'err'); }
        }}>注入插件</button>
        <button className="btn small" id="f-icceject" onClick={async () => {
          try { await api.post('/api/integrations/icc/eject', {}); toast('已移除', 'ok'); refresh(); }
          catch (e) { toast(e.message, 'err'); }
        }}>移除插件</button>
        <button className="btn small ghost" id="f-iccpick" onClick={() => pick('选择 InkCanvasForClass.exe', (p) => { set('integrations.icc.exePath', p); toast('已选择，保存后生效', 'ok'); })}>选择 ICC.exe</button>
      </div>
      <div className="desc" style={{ marginTop: 12 }}>插件随包提供（plugins/ClassNote.Bridge.dll）。ICC 未运行时启动 ClassNote 会自动注入并启用；ICC 正在运行请先退出，否则配置文件会被它覆盖。</div>
    </>
  );
}

/* ---------------- 外观 ---------------- */

export function AppearanceTab({ cfg, set, s, editTheme, setEditTheme }) {
  const themes = s.boot?.themes || [];
  const custom = cfg.ui?.customThemes || [];
  const uiStyle = cfg.ui?.style || 'legacy';

  const pickUi = (style) => {
    const next = withValue(cfg, 'ui.style', style);
    set('ui.style', style);
    applyUiStyle(style);
    saveConfig(true, next);
    toast(style === 'dsh' ? '已切换到 DSH 样式' : '已切换到经典样式', 'ok');
  };

  const pickTheme = (id) => {
    const next = withValue(cfg, 'ui.theme', id);
    set('ui.theme', id);
    applyTheme(id, next.ui.customThemes);
    saveConfig(true, next);
    toast('已切换到 ' + (themes.find((t) => t.id === id)?.name || custom.find((t) => t.id === id)?.name || id), 'ok');
  };

  const syncColor = (k, v) => {
    if (!/^#[0-9a-fA-F]{6}$/.test(v)) return;
    const vars = { ...editTheme.vars, [k]: v.toLowerCase() };
    setEditTheme({ ...editTheme, vars });
    applyTheme('__preview__', [{ id: '__preview__', name: 'preview', vars }]);
  };

  const saveTheme = async () => {
    const id = (editTheme.id || 'my-theme').trim() || 'my-theme';
    const name = (editTheme.name || '自定义主题').trim() || '自定义主题';
    const vars = { ...editTheme.vars };
    try {
      await api.post('/api/themes/save', { id, name, vars });
      const list = (cfg.ui.customThemes || []).filter((x) => x.id !== id).concat([{ id, name, vars }]);
      const next = withValue(cfg, 'ui.theme', id);
      next.ui.customThemes = list;
      set('ui.customThemes', list);
      set('ui.theme', id);
      saveConfig(true, next);
      applyTheme(id, list);
      setEditTheme({ ...editTheme, id, name });
      toast('已保存并应用', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  const exportTheme = () => {
    const id = (editTheme.id || 'my-theme').trim() || 'my-theme';
    const name = (editTheme.name || '自定义主题').trim() || '自定义主题';
    const t = custom.find((x) => x.id === id) || { id, name, vars: editTheme.vars };
    const blob = new Blob([JSON.stringify({ format: 'classnote-theme', version: 1, theme: t }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'classnote-theme-' + id + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('已导出', 'ok');
  };

  const fileRef = React.useRef(null);

  /* ---- 背景：纯色 / 图片 / 视频 ---- */

  const bg = { kind: 'none', opacity: 100, dim: 35, blur: 0, fit: 'cover', ...(cfg.ui?.background || {}) };
  const bgFileRef = React.useRef(null);
  const bgKindRef = React.useRef('image');
  const [bgBusy, setBgBusy] = React.useState(false);

  const chooseBg = (kind) => {
    const el = bgFileRef.current;
    if (!el) return;
    bgKindRef.current = kind;
    el.accept = kind === 'video' ? 'video/mp4,video/webm,video/quicktime' : 'image/*';
    el.value = '';
    el.click();
  };

  const uploadBg = async (file) => {
    if (!file) return;
    if (file.size > 80 * 1024 * 1024) { toast('文件超过 80MB，换小一点的背景吧', 'err'); return; }
    setBgBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const d = await api.postForm('/api/ui/background', fd);
      const next = d.config?.config || d.config;
      adoptConfig(next);
      set('ui.background', { ...(next.ui?.background || {}) });
      toast('背景已更换', 'ok');
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      setBgBusy(false);
    }
  };

  const removeBg = async () => {
    if (bg.kind === 'none') return;
    try {
      const d = await api.del('/api/ui/background/clear');
      adoptConfig(d.config?.config || d.config);
      set('ui.background', { kind: 'none', file: '' });
      toast('已回到纯色背景', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  // 拖动滑块时先只改界面（bgPreview），点保存才写进配置。
  const patchBg = (k, v) => {
    set('ui.background.' + k, v);
    setBgPreview({ [k]: v });
  };

  const colors = [['bg', '背景'], ['bg-panel', '面板'], ['ink', '正文'], ['ink-2', '次要'], ['line', '边线'], ['accent', '强调']];

  return (
    <>
      <h3>背景</h3>
      <div className="desc">默认是纯色纸面：浅色为米白，深色为黑灰。换成图片或视频后，玻璃面板会在画面上重新折射。</div>
      <div className="bg-grid">
        <button className={'bg-choice' + (bg.kind === 'none' ? ' active' : '')} id="bg-kind-solid" onClick={removeBg}>
          <span className="swatch"></span>
          <span className="t">纯色</span>
          <span className="d">跟随主题的米白 / 黑灰</span>
        </button>
        <button className={'bg-choice' + (bg.kind === 'image' ? ' active' : '')} id="bg-kind-image" onClick={() => chooseBg('image')}>
          <span className="swatch media"></span>
          <span className="t">图片</span>
          <span className="d">JPG / PNG / WebP / GIF</span>
        </button>
        <button className={'bg-choice' + (bg.kind === 'video' ? ' active' : '')} id="bg-kind-video" onClick={() => chooseBg('video')}>
          <span className="swatch dark"></span>
          <span className="t">视频</span>
          <span className="d">MP4 / WebM，循环静音播放</span>
        </button>
      </div>
      <input ref={bgFileRef} type="file" hidden id="bg-file"
        onChange={(e) => uploadBg(e.target.files && e.target.files[0])} />

      {bg.kind !== 'none' && bg.file ? (
        <>
          <div className="bg-preview" id="bg-preview">
            {bg.kind === 'video' ? (
              <video src={'/api/ui/background/file?v=' + encodeURIComponent(bg.file)} muted loop autoPlay playsInline style={{ objectFit: bg.fit, opacity: bg.opacity / 100, filter: `blur(${bg.blur}px)` }} />
            ) : (
              <img src={'/api/ui/background/file?v=' + encodeURIComponent(bg.file)} alt=""
                style={{ objectFit: bg.fit, opacity: bg.opacity / 100, filter: `blur(${bg.blur}px)` }} />
            )}
            <span className="tag">{bg.kind === 'video' ? '视频背景' : '图片背景'}{bgBusy ? ' · 上传中…' : ''}</span>
          </div>
          <div className="bg-actions">
            <button className="btn" id="bg-replace" disabled={bgBusy} onClick={() => chooseBg(bg.kind === 'video' ? 'video' : 'image')}>更换文件</button>
            <button className="btn ghost" id="bg-remove" onClick={removeBg}>移除背景</button>
          </div>
          <div className="range-row">
            <span>不透明度</span>
            <input type="range" id="bg-opacity" min="0" max="100" value={bg.opacity} onChange={(e) => patchBg('opacity', +e.target.value)} />
            <span className="val">{bg.opacity}%</span>
          </div>
          <div className="range-row">
            <span>压暗遮罩</span>
            <input type="range" id="bg-dim" min="0" max="100" value={bg.dim} onChange={(e) => patchBg('dim', +e.target.value)} />
            <span className="val">{bg.dim}%</span>
          </div>
          <div className="range-row">
            <span>背景虚化</span>
            <input type="range" id="bg-blur" min="0" max="40" value={bg.blur} onChange={(e) => patchBg('blur', +e.target.value)} />
            <span className="val">{bg.blur}px</span>
          </div>
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <label className="field" style={{ maxWidth: 200, marginBottom: 0 }}><span>填充方式</span>
              <select id="bg-fit" value={bg.fit} onChange={(e) => patchBg('fit', e.target.value)}>
                <option value="cover">铺满（裁切）</option>
                <option value="contain">完整显示</option>
              </select></label>
          </div>
        </>
      ) : (
        <div className="desc" id="bg-hint">当前使用纯色背景。选「图片」或「视频」会立即打开文件选择，文件只保存在本机。</div>
      )}

      <h3>界面样式</h3>
      <div className="desc">两套骨架共用同一份数据与功能，只是排版不同；切换立即生效，不刷新页面。</div>
      <div className="theme-grid ui-grid" style={{ marginTop: 8 }}>
        <button className={'theme-card' + (uiStyle === 'legacy' ? ' active' : '')} data-ui-style="legacy" onClick={() => pickUi('legacy')}>
          <div className="theme-swatch"><i style={{ background: '#f3f1ea' }}></i><i style={{ background: '#faf9f5' }}></i><i style={{ background: '#c96442' }}></i></div>
          <b>经典</b><span>ClassNote 原有布局</span>
        </button>
        <button className={'theme-card' + (uiStyle === 'dsh' ? ' active' : '')} data-ui-style="dsh" onClick={() => pickUi('dsh')}>
          <div className="theme-swatch"><i style={{ background: '#1f1f1e' }}></i><i style={{ background: '#2b2b29' }}></i><i style={{ background: '#d97757' }}></i></div>
          <b>DSH</b><span>三栏 + 会话式输入面板</span>
        </button>
      </div>
      <div className="desc" style={{ marginTop: 6 }}>DSH 布局参考 <a href="https://github.com/deepseek-ai/deepseek-harness" target="_blank" rel="noreferrer">DeepSeek Harness</a>（MIT License）的排版与圆角规范，配色仍使用下面的主题。</div>
      <div className="switch-row">
        <div><div className="label">在侧栏显示来源标注</div><div className="sub">关闭后 DSH 布局不再显示「布局参考 DeepSeek Harness」</div></div>
        <label className="switch"><input type="checkbox" id="f-stylenotice" checked={!cfg.ui?.hideStyleNotice}
          onChange={(e) => {
            const next = withValue(cfg, 'ui.hideStyleNotice', !e.target.checked);
            set('ui.hideStyleNotice', !e.target.checked);
            saveConfig(true, next);
          }} /><i></i></label>
      </div>

      <h3>主题</h3>
      <div className="desc">界面同时适用于本地窗口与浏览器访问，切换后立即生效。</div>
      <div className="theme-grid theme-list">
        {themes.map((t) => (
          <button key={t.id} className={'theme-card' + (cfg.ui?.theme === t.id ? ' active' : '')} data-theme={t.id} onClick={() => pickTheme(t.id)}>
            <div className="theme-swatch">
              <i style={{ background: t.id === 'claude' ? '#faf9f5' : t.id === 'graphite' ? '#1a1a19' : t.id === 'mist' ? '#f4f6f8' : '#141815' }}></i>
              <i style={{ background: t.swatch }}></i>
              <i style={{ background: t.id === 'claude' ? '#e6e1d5' : t.id === 'graphite' ? '#312e2a' : t.id === 'mist' ? '#dde4ea' : '#2a332c' }}></i>
            </div>
            <b>{t.name}</b><span>{t.note}</span>
          </button>
        ))}
        {custom.map((t) => (
          <button key={t.id} className={'theme-card' + (cfg.ui?.theme === t.id ? ' active' : '')} data-theme={t.id} onClick={() => pickTheme(t.id)}>
            <div className="theme-swatch">
              <i style={{ background: (t.vars || {}).bg || '#fff' }}></i>
              <i style={{ background: (t.vars || {}).accent || '#888' }}></i>
              <i style={{ background: (t.vars || {}).line || '#ddd' }}></i>
            </div>
            <b>{t.name}</b><span>自定义</span>
          </button>
        ))}
      </div>

      <h3>自定义主题</h3>
      <div className="theme-editor">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <label className="field" style={{ flex: 1, minWidth: 150, marginBottom: 0 }}><span>主题名称</span>
            <input id="ct-name" value={editTheme.name} placeholder="例如：深夜备课"
              onChange={(e) => setEditTheme({ ...editTheme, name: e.target.value })} /></label>
          <label className="field" style={{ flex: 1, minWidth: 150, marginBottom: 0 }}><span>主题 ID</span>
            <input id="ct-id" value={editTheme.id} placeholder="my-theme"
              onChange={(e) => setEditTheme({ ...editTheme, id: e.target.value })} /></label>
        </div>
        <div className="color-grid">
          {colors.map(([k, label]) => (
            <div className="color-cell" key={k}>
              <span>{label}</span>
              <input type="color" data-ck={k} value={editTheme.vars[k] || '#ffffff'}
                onChange={(e) => syncColor(k, e.target.value)} />
              <input className="color-hex" data-ck={k} spellCheck="false" value={editTheme.vars[k] || '#ffffff'}
                onChange={(e) => setEditTheme({ ...editTheme, vars: { ...editTheme.vars, [k]: e.target.value } })}
                onBlur={(e) => syncColor(k, e.target.value.trim())} />
            </div>
          ))}
        </div>
        <div className="theme-preview" id="ct-preview">
          <i style={{ background: editTheme.vars.bg }}></i>
          <i style={{ background: editTheme.vars['bg-panel'] }}></i>
          <i style={{ background: editTheme.vars.ink }}></i>
          <i style={{ background: editTheme.vars.accent }}></i>
        </div>
        <div className="row" style={{ gap: 8, marginTop: 10 }}>
          <button className="btn small primary" id="ct-save" onClick={saveTheme}>保存并应用</button>
          <button className="btn small" id="ct-export" onClick={exportTheme}>导出 JSON</button>
          <button className="btn small" id="ct-import" onClick={() => fileRef.current?.click()}>导入 JSON</button>
          <input type="file" id="ct-file" ref={fileRef} accept="application/json" hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const d = await api.post('/api/themes/import', JSON.parse(await f.text()));
                const list = d.custom || cfg.ui.customThemes || [];
                set('ui.customThemes', list);
                if (d.theme?.vars) setEditTheme({ id: d.theme.id || editTheme.id, name: d.theme.name || editTheme.name, vars: { ...editTheme.vars, ...d.theme.vars } });
                toast('已导入 ' + (d.theme?.name || '主题'), 'ok');
              } catch (err) { toast(err.message, 'err'); }
              e.target.value = '';
            }} />
        </div>
        <div className="desc" style={{ marginTop: 8 }}>改动颜色会立即预览；保存后可在上方主题列表选用。社区主题在左侧「主题商店」页。</div>
      </div>

      <h3>显示</h3>
      <label className="field"><span>信息密度</span>
        <select id="f-density" value={cfg.ui?.density || 'comfortable'} onChange={(e) => {
          const next = withValue(cfg, 'ui.density', e.target.value);
          set('ui.density', e.target.value);
          applyDensity(e.target.value);
          saveConfig(true, next);
        }}>
          <option value="comfortable">舒展</option>
          <option value="compact">紧凑</option>
        </select>
      </label>
      <div className="desc">浏览器访问地址：<b>{s.boot?.app?.url}</b><br />本地窗口与网页端共用同一套界面与数据。</div>
    </>
  );
}

/* ---------------- 访问 ---------------- */

export function AccessTab({ cfg, set }) {
  const s = useStore();
  const srv = s.boot?.server || {};
  const sc = cfg.server || {};
  const [token, setToken] = React.useState(sc.token || '');

  const copy = (text) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => toast('已复制', 'ok'), () => toast('复制失败', 'err'));
  };

  const setAccess = (v) => {
    const next = withValue(cfg, 'server.access', v);
    set('server.access', v);
    setToken(next.server.token);
    saveConfig(true, next);
    toast(v === 'lan' ? '已允许局域网访问，立即生效' : '已限制为仅本机', 'ok');
  };

  return (
    <>
      <h3>访问控制</h3>
      <div className="field">
        <label>访问范围</label>
        <div className="seg" id="f-access">
          <button data-v="local" className={sc.access !== 'lan' ? 'active' : ''} onClick={() => setAccess('local')}>仅本机</button>
          <button data-v="lan" className={sc.access === 'lan' ? 'active' : ''} onClick={() => setAccess('lan')}>允许局域网</button>
        </div>
        <div className="desc">开启局域网后，同一 WiFi 下的手机/平板可以用下方链接访问。所有外部访问都需要密钥。若手机仍打不开，请在 Windows 防火墙允许 ClassNote 通过公用/专用网络。</div>
      </div>
      <div className="field">
        <label>访问密钥</label>
        <div className="row" style={{ gap: 6, alignItems: 'center' }}>
          <input id="f-token" value={token} readOnly style={{ flex: 1, fontFamily: 'monospace' }} />
          <button className="btn small" id="btn-copy-token" onClick={() => copy(token)}>复制</button>
          <button className="btn small" id="btn-new-token" onClick={() => {
            if (!window.confirm('重新生成密钥后，旧链接会立刻失效。确定吗？')) return;
            const v = 'cn_' + Array.from(crypto.getRandomValues(new Uint8Array(12))).map((x) => x.toString(16).padStart(2, '0')).join('');
            const next = withValue(cfg, 'server.token', v);
            set('server.token', v);
            setToken(v);
            saveConfig(true, next);
            toast('已生成新密钥', 'ok');
          }}>重新生成</button>
        </div>
        <div className="desc">密钥在首次启动时随机生成，修改后永久保存到配置。链接里带 <code>?token=密钥</code> 即可免密进入。</div>
      </div>
      <h3>访问链接</h3>
      <div className="stack" style={{ gap: 6 }}>
        {!(srv.urls || []).length && <div className="desc">暂无可用链接</div>}
        {(srv.urls || []).map((u) => (
          <div className="row" style={{ gap: 6, alignItems: 'center' }} key={u}>
            <code style={{ flex: 1, fontSize: 11, background: 'var(--bg-sunken)', padding: '6px 8px', borderRadius: 6, overflow: 'auto', whiteSpace: 'nowrap' }}>{u}</code>
            <button className="btn small" data-copy={u} onClick={() => copy(u)}>复制</button>
          </div>
        ))}
      </div>
      <div className="desc" style={{ marginTop: 10 }}>本机访问 <code>{(srv.urls || [''])[0]}</code> 无需密钥。</div>
    </>
  );
}

/* ---------------- 通知 ---------------- */

const NOTIFY_TYPES = {
  wecom: '企业微信', dingtalk: '钉钉', feishu: '飞书', telegram: 'Telegram',
  serverchan: 'Server酱', discord: 'Discord', slack: 'Slack', bark: 'Bark',
  pushplus: 'PushPlus', ntfy: 'ntfy', gotify: 'Gotify', webhook: '自定义',
};

export function NotifyTab({ cfg, set, s }) {
  const nc = cfg.notify || { enabled: false, providers: [] };
  const providers = nc.providers || [];
  const [q, setQ] = React.useState('');
  const [test, setTest] = React.useState('');

  const persist = (next) => saveConfig(true, next);

  const update = (i, patch) => {
    const list = providers.map((p, k) => (k === i ? { ...p, ...patch } : p));
    const next = clone(cfg);
    next.notify = { ...nc, providers: list };
    set('notify.providers', list);
    persist(next);
  };

  const add = (id) => {
    const meta = (s.boot?.notifyPresets || []).find((x) => x.id === id) || {};
    const list = providers.concat([{ name: meta.name || id, type: id, enabled: true }]);
    const next = clone(cfg);
    next.notify = { ...nc, providers: list };
    set('notify.providers', list);
    persist(next);
    toast('已添加 ' + (meta.name || id) + '，填好凭据后保存', 'ok');
  };

  const remove = (i) => {
    const list = providers.filter((_, k) => k !== i);
    const next = clone(cfg);
    next.notify = { ...nc, providers: list };
    set('notify.providers', list);
    persist(next);
  };

  return (
    <>
      <h3>机器人通知</h3>
      <div className="np-master">
        <label className="switch"><input type="checkbox" id="np-master" checked={!!nc.enabled}
          onChange={(e) => { const next = clone(cfg); next.notify = { ...nc, enabled: e.target.checked }; set('notify.enabled', e.target.checked); persist(next); }} /><i></i></label>
        <div><div className="label">启用通知</div><div className="sub">课堂开始、下课、报告生成时推送到群里</div></div>
      </div>

      <h3>快速添加</h3>
      <input id="np-search" placeholder="搜索渠道，如：微信 / 推送 / iOS…" style={{ width: '100%', marginBottom: 8 }}
        value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="np-presets" id="np-presets">
        {(s.boot?.notifyPresets || []).filter((p) => !q.trim() || `${p.name}${p.hint || ''}`.toLowerCase().includes(q.trim().toLowerCase())).map((p) => (
          <button className="np-preset" key={p.id} data-preset={p.id} title={p.hint || ''} onClick={() => add(p.id)}>
            <b>{p.name}</b><span>{p.hint || ''}</span>
          </button>
        ))}
      </div>

      <h3>已添加渠道</h3>
      <div id="np-list">
        {!providers.length && <div className="desc">还没有通知渠道，点上方按钮添加。</div>}
        {providers.map((p, i) => {
          const t = p.type || 'webhook';
          const needWebhook = ['wecom', 'dingtalk', 'feishu', 'discord', 'slack', 'ntfy', 'gotify', 'webhook'].includes(t);
          const needSecret = ['wecom', 'dingtalk'].includes(t);
          const needToken = ['telegram', 'serverchan', 'bark', 'pushplus', 'gotify'].includes(t);
          const needChat = t === 'telegram';
          return (
            <div className="card np-card" data-i={i} key={i}>
              <div className="np-head">
                <label className="switch"><input type="checkbox" className="np-enabled" checked={!!p.enabled}
                  onChange={(e) => update(i, { enabled: e.target.checked })} /><i></i></label>
                <input className="np-name" style={{ flex: 1 }} value={p.name || ''} placeholder="渠道名称"
                  onChange={(e) => update(i, { name: e.target.value })} />
                <select className="np-type" value={t} onChange={(e) => update(i, { type: e.target.value })}>
                  {Object.entries(NOTIFY_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <button className="btn small danger np-del" onClick={() => remove(i)}>删除</button>
              </div>
              <div className="np-fields">
                {needWebhook && (
                  <label className="np-field"><span>{t === 'ntfy' ? '主题地址' : t === 'gotify' ? '服务器地址' : 'Webhook'}</span>
                    <input className="np-webhook" value={p.webhook || ''} placeholder={t === 'ntfy' ? 'https://ntfy.sh/my-topic' : 'https://…'}
                      onChange={(e) => update(i, { webhook: e.target.value })} /></label>
                )}
                {needSecret && (
                  <label className="np-field"><span>加签密钥（可选）</span>
                    <input className="np-secret" value={p.secret || ''} placeholder="加签模式的密钥"
                      onChange={(e) => update(i, { secret: e.target.value })} /></label>
                )}
                {needToken && (
                  <label className="np-field"><span>{t === 'bark' ? 'DeviceKey' : t === 'pushplus' ? 'Token' : t === 'gotify' ? 'App Token' : 'Token / SendKey'}</span>
                    <input className="np-token" value={p.token || ''} placeholder="…"
                      onChange={(e) => update(i, { token: e.target.value })} /></label>
                )}
                {needChat && (
                  <label className="np-field"><span>ChatID</span>
                    <input className="np-chat" value={p.chatId || ''} placeholder="Telegram ChatID"
                      onChange={(e) => update(i, { chatId: e.target.value })} /></label>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button className="btn" id="np-test" onClick={async () => {
          setTest('发送中…');
          try {
            const d = await api.post('/api/notify/test');
            setTest(Object.entries(d.results || {}).map(([k, v]) => k + ': ' + v).join(' | '));
          } catch (e) { setTest(e.message); }
        }}>发送测试消息</button>
        <span className="hint" id="np-test-result">{test}</span>
      </div>
    </>
  );
}

/* ---------------- Agent ---------------- */

export function AgentTab({ cfg, set, s }) {
  const [info, setInfo] = React.useState(s.agentInfo);
  const [skills, setSkills] = React.useState(null);
  const agent = cfg.agent || { permission: 'remind', maxSteps: 6 };
  const levels = [
    ['all', '全部访问', 'Agent 可直接使用全部本地能力，不再询问'],
    ['remind', '敏感操作提醒', '写笔记、生成报告前先确认（推荐）'],
    ['review', '全部人工审查', '每一步工具调用都要人工确认'],
  ];

  React.useEffect(() => {
    api.get('/api/agent/info').then(setInfo).catch(() => {});
    loadSkills();
  }, []);

  const loadSkills = async () => {
    try {
      const d = await api.get('/api/plugins');
      setSkills(d.skills || []);
    } catch (e) { setSkills([]); }
  };

  const permNote = (levels.find((x) => x[0] === (agent.permission || 'remind')) || levels[1])[2];

  return (
    <>
      <h3>Agent 权限</h3>
      <div className="desc">控制课堂 Agent 调用本地工具（读记录、改笔记、出报告）时的审批强度。</div>
      <div className="seg" id="ag-perm" style={{ margin: '10px 0' }}>
        {levels.map(([id, name]) => (
          <button key={id} data-v={id} className={agent.permission === id ? 'active' : ''} onClick={async () => {
            set('agent.permission', id);
            try { await api.post('/api/agent/permission', { permission: id }); toast('权限已更新', 'ok'); }
            catch (e) { toast(e.message, 'err'); }
          }}>{name}</button>
        ))}
      </div>
      <div className="desc" id="ag-perm-note">{permNote}</div>

      <h3>模型</h3>
      <label className="field"><span>Agent 使用的模型</span>
        <select id="ag-model" value={agent.model || ''} onChange={async (e) => {
          set('agent.model', e.target.value);
          try { await api.post('/api/agent/permission', { model: e.target.value }); toast('模型已切换', 'ok'); }
          catch (err) { toast(err.message, 'err'); }
        }}>
          <option value="">跟随全局设置</option>
          {(info?.models || []).map((m) => <option key={m.id} value={m.id}>{m.name}{m.ready ? '' : '（未配置）'}</option>)}
        </select>
      </label>
      <div className="desc">「网页版」不需要 API Key，用浏览器登录一次即可；它和课堂分析共用同一套登录态。</div>

      <h3>单次运行步数</h3>
      <label className="field"><span>最多几步（工具往返）</span>
        <input id="ag-steps" type="number" min="1" max="12" value={agent.maxSteps || 6} onChange={async (e) => {
          const n = parseInt(e.target.value, 10);
          if (!n || n < 1 || n > 12) { toast('步数应在 1-12 之间', 'err'); return; }
          set('agent.maxSteps', n);
          try { await api.post('/api/agent/permission', { maxSteps: n }); } catch (err) { toast(err.message, 'err'); }
        }} />
      </label>
      <div className="desc">步数越多越能钻细节，也越慢。默认 6 步，足够「读总览 → 读两页 → 写一条笔记」。</div>

      <h3>插件</h3>
      <div className="desc">插件只声明提示词、工具与界面槽位，由 ClassNote 解释执行；第三方代码不会在本机运行。插件文件放在 <code>data/plugins/skills/</code>。</div>
      <div id="ag-skills">
        {skills == null && <div className="desc">加载中…</div>}
        {skills && !skills.length && <div className="desc">还没有插件，去「发现」页看看</div>}
        {(skills || []).map((sk) => {
          const kind = { skill: '提示词', tool: '工具', ui: '界面', external: 'DSH 引用' }[sk.kind] || '提示词';
          return (
            <div className="card" style={{ marginBottom: 8 }} key={sk.id}>
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <label className="switch"><input type="checkbox" className="sk-on" checked={!!sk.enabled} disabled={sk.kind === 'external'}
                  onChange={async (e) => {
                    await api.post('/api/plugins/toggle', { id: sk.id, enabled: e.target.checked });
                    toast(e.target.checked ? '已启用' : '已停用', 'ok');
                    loadSkills();
                  }} /><i></i></label>
                <b style={{ flex: 1 }}>{sk.name}</b>
                <span className="tag">{kind}</span>
                {sk.version && <span className="tag">v{sk.version}</span>}
                <button className="btn small danger sk-del" onClick={async () => {
                  if (!window.confirm('确定删除插件 ' + sk.id + ' 吗？')) return;
                  await api.post('/api/plugins/delete', { id: sk.id });
                  loadSkills();
                }}>删除</button>
              </div>
              <div className="desc" style={{ marginTop: 6 }}>{sk.description || ''}</div>
              {(sk.capabilities || sk.permissions || []).length > 0 && (
                <div className="cap-row">
                  {(sk.capabilities || []).map((c) => <span key={c} className="cap on">{c}</span>)}
                  {(sk.permissions || []).map((c) => <span key={c} className="cap">{c}</span>)}
                </div>
              )}
              <div className="desc" style={{ marginTop: 4 }}>工具：{(sk.tools || []).join('、') || '无'}</div>
            </div>
          );
        })}
      </div>

      <h3>可用工具</h3>
      <div className="desc" id="ag-tools">
        {!info && '加载中…'}
        {info && !(info.tools || []).length && '没有可用工具'}
        {(info?.tools || []).map((t) => (
          <div className="card" style={{ marginBottom: 6, padding: '8px 10px' }} key={t.name}>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <b>{t.title || t.name}</b><span className="tag">{t.name}</span>
              <span className="tag">{t.readOnly ? '只读' : '写操作'}</span>
            </div>
            <div className="desc" style={{ marginTop: 4 }}>{t.description || ''}</div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------------- 关于 ---------------- */

export function AboutTab({ cfg, set, save }) {
  const s = useStore();
  const a = s.boot?.app || {};
  const paths = a.paths || {};

  const open = async (target) => {
    try { await api.post('/api/open', { target }); } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <h3>ClassNote</h3>
      <div className="kv"><span>版本</span><b>{a.version} ({a.build})</b></div>
      <div className="kv"><span>平台</span><b>{a.platform}</b></div>
      <div className="kv"><span>本地地址</span><b>{a.url}</b></div>
      <div className="kv"><span>工作目录</span><b>{paths.root}</b></div>
      <div className="kv"><span>课堂记录</span><b>{paths.sessions}</b></div>
      <div className="kv"><span>报告输出</span><b>{paths.reports}</b></div>

      <UpdatePanel cfg={cfg} set={set} save={save} />

      <h3>维护</h3>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button className="btn small" data-open="data" onClick={() => open('data')}>打开数据目录</button>
        <button className="btn small" data-open="reports" onClick={() => open('reports')}>打开报告目录</button>
        <button className="btn small" data-open="logs" onClick={() => open('logs')}>查看日志</button>
        <button className="btn small" id="f-reset" onClick={async () => {
          if (!window.confirm('重置所有设置？课堂记录不会被删除。')) return;
          try { await api.post('/api/config/reset', {}); location.reload(); } catch (e) { toast(e.message, 'err'); }
        }}>重置配置</button>
        <button className="btn small" id="f-quit" onClick={async () => {
          if (!window.confirm('退出 ClassNote？')) return;
          await api.post('/api/shutdown', {});
          document.body.innerHTML = '<div style="padding:60px;font-family:sans-serif;color:#666">ClassNote 已退出，可以关闭此页面。</div>';
        }}>退出程序</button>
      </div>
      <div className="desc" style={{ marginTop: 14 }}>本程序以 MIT 许可证开源，第三方组件许可见 README。课堂录音与截图仅保存在本机。</div>
    </>
  );
}
