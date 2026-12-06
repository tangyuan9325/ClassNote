import React from 'react';
import { useStore } from './useStore.js';
import { init, loadSlots, closeLightbox } from './store.js';
import { initLiquid } from './lib/liquid.js';
import { initPerf } from './lib/perf.js';
import { GlassStyles } from './components/liquid-glass/index.js';
import { Backdrop } from './ui/Backdrop.jsx';
import { Rail, Topbar, Inspector, Composer } from './ui/Shell.jsx';
import { ShotModal, Lightbox, Toasts } from './ui/Overlays.jsx';
import { Onboarding } from './Onboarding.jsx';
import { SettingsDrawer } from './settings/Drawer.jsx';
import { LiveView } from './pages/Live.jsx';
import { HistoryView } from './pages/History.jsx';
import { TimetableView } from './pages/Timetable.jsx';
import { AgentPage } from './pages/Agent.jsx';
import { PluginsPage } from './pages/Plugins.jsx';
import { ThemesPage } from './pages/Themes.jsx';

// 只挂当前这一页：六个视图同时存在时，任何状态变化都要把六份 DOM 全协调一遍，
// 而其中五份是 hidden 的。切换页面本来就该是一次挂载。
function ActiveView({ page, view }) {
  if (page === 'agent') return <AgentPage />;
  if (page === 'plugins') return <PluginsPage />;
  if (page === 'themes') return <ThemesPage />;
  if (view === 'history') return <HistoryView />;
  if (view === 'timetable') return <TimetableView />;
  return <LiveView />;
}

export default function App() {
  const s = useStore();
  const [booted, setBooted] = React.useState(false);

  React.useEffect(() => { init().finally(() => setBooted(true)); }, []);
  React.useEffect(() => initLiquid(), []);
  React.useEffect(() => initPerf(), []);
  React.useEffect(() => { if (booted) loadSlots(); }, [booted, s.page]);

  if (s.fatal) {
    return (
      <div style={{ padding: 60, fontFamily: 'sans-serif' }}>
        无法连接本地服务：{s.fatal}
      </div>
    );
  }
  if (!booted || !s.boot) {
    return <div style={{ padding: 60, fontFamily: 'sans-serif', color: 'var(--ink-3)' }}>正在加载…</div>;
  }
  if (s.onboarding) return <Onboarding />;

  return (
    <>
      <GlassStyles />
      <Backdrop />
      <div className={'app' + (s.railCollapsed ? ' rail-collapsed' : '')} id="app" data-page={s.page}>
        <main className="main">
          <Topbar />
          <div className="scroll" id="scroll">
            <ActiveView page={s.page} view={s.view} />
          </div>
          <Composer />
        </main>
        <Inspector />
        <Rail />
      </div>
      <SettingsDrawer />
      <ShotModal />
      <Lightbox onClose={closeLightbox} />
      <Toasts />
    </>
  );
}
