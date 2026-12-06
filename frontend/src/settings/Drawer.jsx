import React from 'react';
import { useStore } from '../useStore.js';
import { api } from '../lib/api.js';
import {
  applyTheme, applyDensity, clone, saveConfig, closeSettings, setSettingsTab, themeLabel, toast, getState,
} from '../store.js';
import { ModelTab, AsrTab, CaptureTab, LessonTab } from './TabsA.jsx';
import { IntegrationsTab, AppearanceTab, AccessTab, NotifyTab, AgentTab, AboutTab } from './TabsB.jsx';
import {
  IconSliders, IconCpu, IconMic, IconCamera, IconBook, IconPlug,
  IconPalette, IconShield, IconBell, IconBot, IconInfo,
} from './icons.jsx';

const TABS = [
  { group: '通用', id: 'appearance', label: '外观', icon: IconPalette, desc: '背景、主题、界面骨架与信息密度。' },
  { group: '通用', id: 'access', label: '访问', icon: IconShield, desc: '本机或局域网访问，以及访问密钥。' },
  { group: '通用', id: 'notify', label: '通知', icon: IconBell, desc: '下课后把课堂报告推到哪里。' },
  { group: '模型与课堂', id: 'model', label: '模型', icon: IconCpu, desc: '课堂助手与识图共用的模型接入。' },
  { group: '模型与课堂', id: 'asr', label: '语音', icon: IconMic, desc: '本地 Whisper 或接口转写，决定时间线记下什么。' },
  { group: '模型与课堂', id: 'capture', label: '截图', icon: IconCamera, desc: '轮询间隔、清晰度，以及截图识图的快捷键。' },
  { group: '模型与课堂', id: 'lesson', label: '课堂', icon: IconBook, desc: '学科、自动记录与报告偏好。' },
  { group: '扩展', id: 'integrations', label: '集成', icon: IconPlug, desc: 'ClassIsland 课表与 ICC 投屏的联动。' },
  { group: '扩展', id: 'agent', label: 'Agent', icon: IconBot, desc: '权限、步数、插件与工具清单。' },
  { group: '', id: 'about', label: '关于', icon: IconInfo, desc: '版本、更新与维护。' },
];

const BASE_SUBJECTS = ['语文', '数学', '英语', '物理', '化学', '生物', '政治', '历史', '地理', '信息技术', '体育', '音乐', '美术'];

export function SettingsDrawer() {
  const s = useStore();
  const open = s.settings.open;
  const [tab, setTab] = React.useState(s.settings.tab || 'model');
  const [draft, setDraft] = React.useState(() => clone(s.cfg || {}));
  const [saved, setSaved] = React.useState('');
  const [subjects, setSubjects] = React.useState({ pool: BASE_SUBJECTS, source: '' });
  const [editTheme, setEditTheme] = React.useState({
    id: 'my-theme', name: '自定义主题',
    vars: { bg: '#faf9f5', 'bg-panel': '#ffffff', ink: '#29261f', 'ink-2': '#6f675c', line: '#e3ddd1', accent: '#c96442' },
  });

  const navRef = React.useRef(null);
  const [lens, setLens] = React.useState({ y: 0, h: 34, ready: false });

  // 打开时从当前配置复制一份草稿；取消关闭不会影响运行中的设置。
  React.useEffect(() => {
    if (!open) return;
    setDraft(clone(s.cfg || {}));
    setTab(s.settings.tab || 'model');
    setSaved('');
    api.get('/api/ci/subjects')
      .then((d) => {
        const list = (d.subjects || []).filter(Boolean);
        const extra = list.filter((x) => !BASE_SUBJECTS.includes(x));
        setSubjects({ pool: extra.concat(BASE_SUBJECTS), source: d.source || '' });
      })
      .catch(() => setSubjects({ pool: BASE_SUBJECTS, source: '' }));
  }, [open, s.settings.tab]);

  React.useEffect(() => {
    if (open && s.settings.saveTick) save(false);
  }, [s.settings.saveTick]);

  // 选中镜片跟着当前项走：量一次位置，交给 CSS 过渡去做滑移动画。
  React.useLayoutEffect(() => {
    if (!open) return;
    const nav = navRef.current;
    const el = nav && nav.querySelector(`[data-tab="${tab}"]`);
    if (!el) return;
    setLens((prev) => ({ y: el.offsetTop, h: el.offsetHeight, ready: prev.ready }));
    if (el.offsetTop < nav.scrollTop || el.offsetTop + el.offsetHeight > nav.scrollTop + nav.clientHeight) {
      el.scrollIntoView({ block: 'nearest' });
    }
    const id = requestAnimationFrame(() => setLens((p) => (p.ready ? p : { ...p, ready: true })));
    return () => cancelAnimationFrame(id);
  }, [tab, open]);

  if (!open || !s.cfg) return null;

  const set = (path, value) => {
    setDraft((prev) => {
      const next = clone(prev);
      const keys = path.split('.');
      let o = next;
      for (let i = 0; i < keys.length - 1; i += 1) {
        if (!o[keys[i]] || typeof o[keys[i]] !== 'object') o[keys[i]] = {};
        o = o[keys[i]];
      }
      o[keys[keys.length - 1]] = value;
      return next;
    });
  };

  // save 落盘；silent 用于「改一下立即生效」的开关（主题、背景、权限等）。
  const save = async (silent = false) => {
    const ok = await saveConfig(silent, draft);
    if (ok) {
      setDraft(clone(getState().cfg));
      if (!silent) setSaved('已保存 · ' + new Date().toLocaleTimeString());
    }
    return ok;
  };

  const close = () => {
    // 关闭时丢弃取色预览，还原真实主题
    applyTheme(s.cfg.ui?.theme, s.cfg.ui?.customThemes);
    closeSettings();
    setSaved('');
  };

  const switchTab = (id) => {
    setTab(id);
    setSettingsTab(id);
  };

  const revealConfig = async () => {
    try {
      const d = await api.post('/api/config/reveal', {});
      toast(d.path ? '配置文件：' + d.path : '已打开配置目录', 'ok');
    } catch (e) {
      toast(e.message, 'err');
    }
  };

  const common = { cfg: draft, set, save, s, subjects, themeLabel };
  const cur = TABS.find((t) => t.id === tab) || TABS[3];

  let lastGroup = '';
  const nav = TABS.map((t) => {
    const caption = t.group && t.group !== lastGroup ? (
      <div className="nav-group" key={'g-' + t.group}>{t.group}</div>
    ) : null;
    lastGroup = t.group;
    const Icon = t.icon;
    return (
      <React.Fragment key={t.id}>
        {caption}
        <button className={'nav-item' + (tab === t.id ? ' active' : '')} data-tab={t.id} onClick={() => switchTab(t.id)}>
          <Icon />
          <span>{t.label}</span>
        </button>
      </React.Fragment>
    );
  });

  return (
    <>
      <div className="drawer-mask" id="drawer-mask" onClick={close}></div>
      <div className="drawer" id="drawer" role="dialog" aria-modal="true" aria-label="设置">
        <aside className="settings-nav" id="drawer-tabs" ref={navRef}>
          <div className="settings-nav-head">
            <IconSliders />
            <span>设置</span>
          </div>
          <span
            className={'nav-lens' + (lens.ready ? '' : ' no-anim')}
            style={{ height: lens.h, transform: `translateY(${lens.y}px)`, top: 0 }}
          />
          {nav}
          <div className="settings-nav-foot">
            改动会在点「保存」后写入本机 config.json。<br />Esc 关闭。
          </div>
        </aside>

        <section className="settings-pane">
          <header className="settings-head">
            <div>
              <h2 id="settings-title">{cur.label}</h2>
              <p className="desc">{cur.desc}</p>
            </div>
            <div className="settings-head-actions">
              <button className="btn ghost" id="btn-open-config" onClick={revealConfig}>打开配置文件</button>
              <button className="icon-btn" id="drawer-close" onClick={close} title="关闭">
                <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
              </button>
            </div>
          </header>

          <div className="drawer-body" id="drawer-body">
            {tab === 'model' && <ModelTab {...common} />}
            {tab === 'asr' && <AsrTab {...common} />}
            {tab === 'capture' && <CaptureTab {...common} />}
            {tab === 'lesson' && <LessonTab {...common} />}
            {tab === 'integrations' && <IntegrationsTab {...common} />}
            {tab === 'appearance' && <AppearanceTab {...common} editTheme={editTheme} setEditTheme={setEditTheme} />}
            {tab === 'access' && <AccessTab {...common} />}
            {tab === 'notify' && <NotifyTab {...common} />}
            {tab === 'agent' && <AgentTab {...common} />}
            {tab === 'about' && <AboutTab {...common} />}
          </div>

          <footer className="drawer-foot">
            <span className="hint" id="drawer-saved">{saved}</span>
            <button className="btn" id="drawer-cancel" onClick={close}>取消</button>
            <button className="btn primary" id="drawer-save" onClick={() => save(false)}>保存设置</button>
          </footer>
        </section>
      </div>
    </>
  );
}

export { applyDensity };
