// 全局状态与所有副作用（请求 / SSE / 主题）。
//
// 只有一个可订阅的 S；组件通过 useStore() 读，任何变更整棵树重渲染。
// 这个应用的重渲染成本远低于手写 DOM 补丁的维护成本，也就没必要上更细的颗粒度。
import { api, connectEvents } from './lib/api.js';
import { clone } from './lib/format.js';

export const UI_STYLES = [
  { id: 'legacy', name: '经典', note: 'ClassNote 原有布局：左导航 + 实录 + 右侧画面栏' },
  { id: 'dsh', name: 'DSH', note: '借鉴 DeepSeek Harness 的三栏布局与会话式输入面板' },
];

export const VIEW_TITLE = { live: '课堂实录', history: '历史课堂', timetable: '今日课表' };
export const PAGE_TITLE = { home: '课堂实录', agent: 'Agent 对话', plugins: '插件商城', themes: '主题商店' };

export const S = {
  boot: null,
  cfg: null,
  status: null,
  sessions: [],
  session: null,
  live: false,
  page: 'home',
  view: 'live',
  transcript: '',
  slideImage: '',
  classState: null,
  railCollapsed: false,
  asking: false,
  askPending: null,
  shot: null,
  toasts: [],
  settings: { open: false, tab: 'model', saveTick: 0 },
  onboarding: false,
  themeIndex: 0,
  agentInfo: null,
  agent: { running: false, question: '', steps: [], approval: null, answer: '', stop: '', error: '' },
  agentMsgs: [],
  dshLogs: [],
  slots: [],
  asrTask: null,
  updateTask: null,
  fatal: '',
  lightbox: '',
  title: '',
  // 外观页里拖着滑块时的背景预览（不落盘，关掉设置就丢弃）
  bgPreview: null,
};

let state = S;
const listeners = new Set();

export const getState = () => state;
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// 通知合并到一个微任务里：SSE 一次翻页往往连带 session / slide / status 三条事件，
// 逐条通知会让 React 在同一帧里连做几次协调。状态本身仍然同步更新（getState 立刻可见），
// 只是把「告诉订阅者」这一步攒到一起。
let flushing = false;

function flush() {
  flushing = false;
  listeners.forEach((fn) => {
    try { fn(); } catch (e) { console.error(e); }
  });
}

function set(patch) {
  state = typeof patch === 'function' ? patch(state) : { ...state, ...patch };
  if (flushing) return;
  flushing = true;
  queueMicrotask(flush);
}

export const update = (fn) => set((s) => ({ ...s, ...fn(s) }));

/* ---------------- 小工具 ---------------- */

let toastSeed = 0;
export function toast(message, kind = '') {
  if (!message) return;
  const id = ++toastSeed;
  set((s) => ({ ...s, toasts: [...s.toasts, { id, message, kind }] }));
  setTimeout(() => {
    set((s) => ({ ...s, toasts: s.toasts.filter((t) => t.id !== id) }));
  }, kind === 'err' ? 5200 : 2800);
}

export function applyTheme(name, customThemes) {
  const list = customThemes || state.cfg?.ui?.customThemes || [];
  const custom = list.find((t) => t.id === name);
  const root = document.documentElement;
  let el = document.getElementById('custom-theme-vars');
  if (!el) {
    el = document.createElement('style');
    el.id = 'custom-theme-vars';
    document.head.append(el);
  }
  if (custom) {
    root.dataset.theme = 'claude';
    el.textContent = ':root{\n' + Object.entries(custom.vars || {})
      .filter(([, v]) => v)
      .map(([k, v]) => `  --${k}: ${v};`).join('\n') + '\n}';
    return custom.name || name;
  }
  el.textContent = '';
  root.dataset.theme = name || 'claude';
  return name;
}

export function applyUiStyle(style) {
  const next = style === 'dsh' ? 'dsh' : 'legacy';
  document.documentElement.dataset.ui = next;
  return next;
}

export function applyDensity(density) {
  document.documentElement.dataset.density = density === 'compact' ? 'compact' : 'comfortable';
}

export function themeLabel(name) {
  const b = (state.boot?.themes || []).find((t) => t.id === name);
  if (b) return b.name;
  return (state.cfg?.ui?.customThemes || []).find((t) => t.id === name)?.name || '羊皮纸';
}

/* ---------------- 启动 ---------------- */

let inited = false;

export async function init() {
  if (inited) return;
  inited = true;
  try {
    const boot = await api.get('/api/bootstrap');
    set({
      boot,
      cfg: boot.config.config,
      status: boot.status || null,
      themeIndex: Math.max(0, (boot.themes || []).findIndex((t) => t.id === boot.config.config.ui.theme)),
      onboarding: !boot.app.onboarded,
      railCollapsed: !!boot.config.config.ui?.sidebarCollapsed,
    });
  } catch (e) {
    set({ fatal: e.message });
    return;
  }
  const ui = state.cfg.ui || {};
  applyTheme(ui.theme);
  applyUiStyle(ui.style);
  applyDensity(ui.density);

  bindHotkeys();
  connectEvents(onEvent);

  refreshStatus();
  refreshLiveSession();
  loadSessions();
  loadAgentInfo();
  // 托盘「设置…」以 ?panel=settings 打开窗口。
  const panel = new URLSearchParams(location.search).get('panel');
  if (panel === 'settings') {
    setTimeout(openSettings, 400);
    history.replaceState(null, '', location.pathname);
  }
  setInterval(() => { if (!document.hidden) refreshStatus(); }, 2000);
  setInterval(() => { if (state.live && !document.hidden) refreshLiveSession(); }, 6000);
}

export function finishOnboarding() {
  set({ onboarding: false });
  document.documentElement.dataset.ui = state.cfg?.ui?.style === 'dsh' ? 'dsh' : 'legacy';
  refreshStatus();
  refreshLiveSession();
  loadSessions();
}

/* ---------------- 状态轮询 ---------------- */

// 轮询每 2 秒回来一次，其中 level / elapsedSec 一直在变，但它们只影响
// 音量波形和「已记录多久」，不必让整棵树跟着重算。比一个去掉这两项的指纹。
function statusSig(st) {
  if (!st) return '';
  const s = st.status || {};
  const ci = st.classIsland || {};
  const sl = s.slide || {};
  return [
    s.running, s.recording, s.speaking, s.level > 0.012, s.segments, s.words, s.sessionId, s.title, s.subject,
    sl.presenting, sl.index, sl.app,
    ci.running, ci.inClass, ci.subject, ci.next, ci.nextStart,
  ].join('|');
}

export async function refreshStatus() {
  try {
    const status = await api.get('/api/status');
    if (statusSig(state.status) === statusSig(status)) return;
    set({ status });
    // 首次进入或服务端已在记录时，补拉当前会话，时间线才有内容。
    if (status?.status?.running && !state.session && status.status.sessionId) refreshLiveSession();
  } catch { /* 服务重启中忽略 */ }
}

// 会话里字段很多，逐字段比较不值当；用一个便宜的指纹判断「有没有变」。
// 空转的 6 秒轮询因此不会让时间线整条重渲染。
function sessionSig(sess) {
  if (!sess) return '';
  const segs = sess.segments || [];
  let textLen = 0;
  let states = '';
  for (const x of segs) {
    textLen += (x.notes || '').length + (x.transcript || '').length + (x.summary || '').length;
    states += (x.status || '') + ',';
  }
  return [
    sess.id, sess.status, sess.endedAt || '', segs.length, textLen, states,
    (sess.messages || []).length, sess.report?.createdAt || '', sess.stats?.words || 0,
  ].join('|');
}

export async function refreshLiveSession() {
  try {
    const d = await api.get('/api/session');
    if (!d.session) return;
    if (d.live === state.live && sessionSig(d.session) === sessionSig(state.session)) return;
    set({ session: d.session, live: !!d.live });
  } catch { /* ignore */ }
}

let sessionsAt = 0;
let sessionsTimer = null;

export function loadSessionsSoon() {
  const wait = 3000 - (Date.now() - sessionsAt);
  if (wait <= 0) {
    sessionsAt = Date.now();
    loadSessions();
    return;
  }
  if (sessionsTimer) return;
  sessionsTimer = setTimeout(() => {
    sessionsTimer = null;
    sessionsAt = Date.now();
    loadSessions();
  }, wait);
}

export async function loadSessions() {
  try {
    const d = await api.get('/api/sessions');
    set({ sessions: d.sessions || [] });
  } catch { /* ignore */ }
}

export async function openSession(id) {
  try {
    const d = await api.get(`/api/session?id=${encodeURIComponent(id)}`);
    if (!d.session) return;
    set({ session: d.session, live: !!d.live, page: 'home', view: 'live', title: d.session.title || '课堂记录' });
    if (d.session.report?.pdfPath) toast('这堂课已有报告，点右上角「报告」可重新生成');
  } catch (e) {
    toast(e.message, 'err');
  }
}

/* ---------------- 界面导航 ---------------- */

export const setPage = (page) => set({ page, title: '' });
export const setView = (view) => set({ page: 'home', view, title: '' });
export const setRail = (railCollapsed) => set({ railCollapsed });

export function toggleRail() {
  const next = !state.railCollapsed;
  set({ railCollapsed: next });
  if (state.cfg?.ui) {
    state.cfg.ui.sidebarCollapsed = next;
    saveConfig(true);
  }
}

export function cycleTheme() {
  const list = state.boot?.themes || [];
  if (!list.length) return;
  const next = (state.themeIndex + 1) % list.length;
  const t = list[next];
  set({ themeIndex: next });
  applyTheme(t.id);
  if (state.cfg?.ui) state.cfg.ui.theme = t.id;
  saveConfig(true);
  toast(`主题：${t.name}`);
}

export async function loadSlots() {
  try {
    const d = await api.get('/api/plugins/slots');
    set({ slots: d.slots || [] });
  } catch { /* 插件槽位是增强项，失败不影响主流程 */ }
}

export function changeUiStyle(style) {
  if (!state.cfg?.ui) return;
  state.cfg.ui.style = style;
  applyUiStyle(style);
  set({});
  saveConfig(true);
  loadSlots();
}

export const openSettings = (tab = 'model') => set((s) => ({ ...s, settings: { ...s.settings, open: true, tab }, bgPreview: null }));
export const closeSettings = () => set((s) => ({ ...s, settings: { ...s.settings, open: false }, bgPreview: null }));
export const setSettingsTab = (tab) => set((s) => ({ ...s, settings: { ...s.settings, tab } }));
export const requestSettingsSave = () => set((s) => ({ ...s, settings: { ...s.settings, saveTick: s.settings.saveTick + 1 } }));

/* ---------------- 配置 ---------------- */

export async function saveConfig(silent = false, cfgOverride) {
  const cfg = cfgOverride || state.cfg;
  if (!cfg) return false;
  try {
    const d = await api.post('/api/config', cfg);
    set({ cfg: d.config.config, bgPreview: null });
    if (d.hotkeyError) toast('快捷键没绑定成功：' + d.hotkeyError, 'err');
    else if (!silent) toast('设置已保存', 'ok');
    return true;
  } catch (e) {
    toast('保存失败：' + e.message, 'err');
    return false;
  }
}

/* ---------------- 背景预览 ---------------- */

// setBgPreview 只改界面，不动配置：拖动滑块时实时看到效果，点保存才落盘。
export function setBgPreview(patch) {
  set((s) => ({ bgPreview: { ...(s.bgPreview || {}), ...patch } }));
}

export function clearBgPreview() {
  set({ bgPreview: null });
}

// 背景是服务端先落盘再返回配置的，直接把这份配置认下来，省一次 /api/bootstrap。
export function adoptConfig(cfg) {
  if (cfg) set({ cfg, bgPreview: null });
}

/* ---------------- 主题商店 ---------------- */

export async function applyThemeNow(id) {
  if (!state.cfg?.ui) return;
  state.cfg.ui.theme = id;
  applyTheme(id, state.cfg.ui.customThemes);
  set({ themeIndex: Math.max(0, (state.boot?.themes || []).findIndex((t) => t.id === id)) });
  const ok = await saveConfig(true);
  if (ok) toast('已应用 ' + themeLabel(id), 'ok');
}

export async function deleteTheme(id) {
  try {
    const d = await api.post('/api/themes/delete', { id });
    if (!state.cfg?.ui) return;
    state.cfg.ui.customThemes = d.custom || (state.cfg.ui.customThemes || []).filter((x) => x.id !== id);
    if (state.cfg.ui.theme === id) {
      state.cfg.ui.theme = 'claude';
      applyTheme('claude', state.cfg.ui.customThemes);
    }
    await saveConfig(true);
    set({});
    toast('已删除', 'ok');
  } catch (e) {
    toast(e.message, 'err');
  }
}

export async function importTheme(data) {
  const d = await api.post('/api/themes/import', data);
  if (state.cfg?.ui) state.cfg.ui.customThemes = d.custom || state.cfg.ui.customThemes;
  set({});
  return d;
}

/* ---------------- 课堂操作 ---------------- */

export async function toggleLesson() {
  const running = state.status?.status?.running;
  try {
    if (running) {
      toast('正在结束并整理…');
      const d = await api.post('/api/lesson/stop', { report: false });
      set({ session: d.session || state.session, live: false, askPending: null });
      toast('已结束记录', 'ok');
      refreshStatus();
      loadSessions();
    } else {
      const subject = state.status?.classIsland?.subject || '课堂';
      await api.post('/api/lesson/start', { subject, source: 'manual' });
      set({ session: null, live: true, askPending: null, transcript: '', slideImage: '', title: '' });
      toast(`开始记录：${subject}`, 'ok');
      await refreshStatus();
      await refreshLiveSession();
    }
  } catch (e) {
    toast(e.message, 'err');
  }
}

export async function captureNow() {
  try {
    await api.post('/api/lesson/capture');
    toast('已截取当前画面', 'ok');
  } catch (e) {
    toast(e.message, 'err');
  }
}

export async function makeReport() {
  // 先同步开窗：等到请求回来再 open，浏览器会当成弹窗拦掉。
  const win = window.open('', '_blank');
  try {
    const body = state.session && !state.live ? { sessionId: state.session.id } : {};
    const d = await api.post('/api/lesson/report', body);
    const sid = d.session?.id || state.session?.id;
    toast('报告已生成', 'ok');
    const url = sid ? `/api/report-file/${sid}?type=pdf` : '';
    if (url && win) win.location.href = url;
    else if (url) window.open(url, '_blank');
  } catch (e) {
    if (win) win.close();
    toast(e.message, 'err');
  }
}

export async function ask(text) {
  const q = (text || '').trim();
  if (!q || state.asking) return;
  set({ asking: true, askPending: { q, a: '', loading: true } });
  try {
    const d = await api.post('/api/lesson/ask', { question: q });
    set({ askPending: { q, a: d.answer || '', loading: false } });
    await refreshLiveSession();
    // 已入库，临时气泡交给持久消息接管。
    set({ askPending: null });
  } catch (e) {
    set({ askPending: { q, a: '', loading: false, error: e.message } });
    setTimeout(() => { if (!state.asking) set({ askPending: null }); }, 5000);
  } finally {
    set({ asking: false });
  }
}

export async function addUtterance(text) {
  try {
    await api.post('/api/lesson/utterance', { text });
    toast('已补录', 'ok');
  } catch (e) {
    toast(e.message, 'err');
  }
}

/* ---------------- 识图 ---------------- */

let shotBusy = false;

export function openLightbox(src) {
  if (!src) return;
  set({ lightbox: src });
}

// 方便插件槽位里的原生链接调用
if (typeof window !== 'undefined') window.__openLightbox = openLightbox;

export function closeLightbox() { set({ lightbox: '' }); }

export function shotOpen() { set((s) => ({ ...s, shot: s.shot || { status: 'loading' } })); }
export function shotClose() { set({ shot: null }); }

export function shotLoading() {
  set({ shot: { status: 'loading' } });
}

export function shotError(message) {
  set({ shot: { status: 'error', error: message || '识图失败' } });
  toast(message || '识图失败', 'err');
}

export function shotResult(data) {
  set({ shot: { status: 'ready', data } });
}

export async function shotNow() {
  if (shotBusy) { shotOpen(); return; }
  shotBusy = true;
  shotLoading();
  try {
    const d = await api.post('/api/lesson/shot');
    if (d.shot) shotResult(d.shot);
    else shotError('服务没有返回识别结果');
  } catch (e) {
    shotError(e.message);
  } finally {
    shotBusy = false;
  }
}

export function copyShotText() {
  const sh = state.shot?.data;
  const text = sh?.ocrText || sh?.explain || '';
  if (!text.trim()) { toast('没有可复制的文字'); return; }
  navigator.clipboard?.writeText(text)
    .then(() => toast('已复制', 'ok'), () => toast('浏览器不允许写剪贴板', 'err'));
}

/* ---------------- Agent ---------------- */

export async function loadAgentInfo(force = false) {
  if (state.agentInfo && !force) return state.agentInfo;
  try {
    const info = await api.get('/api/agent/info');
    set({ agentInfo: info });
    return info;
  } catch {
    return null;
  }
}

export function agentReset() {
  set((s) => ({ ...s, agent: { running: false, question: '', steps: [], approval: null, answer: '', stop: '', error: '' } }));
}

export function agentClear() {
  set({ agentMsgs: [] });
  if (state.session) {
    set((s) => ({ ...s, session: { ...s.session, messages: [] } }));
  }
}

export async function approveAgent(id, allow) {
  try {
    await api.post('/api/agent/approve', { id, allow });
  } catch { /* 超时后服务端会自己拒掉 */ }
  set((s) => ({ ...s, agent: { ...s.agent, approval: null } }));
}

export async function setAgentModel(model) {
  try {
    await api.post('/api/agent/permission', { model });
    if (state.cfg?.agent) state.cfg.agent.model = model;
    const opt = (state.agentInfo?.models || []).find((m) => m.id === model);
    toast('当前模型：' + (opt?.name || model || '跟随全局设置'), 'ok');
  } catch (e) {
    toast(e.message, 'err');
  }
}

export async function askAgent(text) {
  const q = (text || '').trim();
  if (!q || state.agent.running) return;
  const history = (messageList() || []).slice(-8).map((m) => ({ role: m.role, content: m.content }));
  set({
    agent: { running: true, question: q, steps: [{ index: 0, label: '开始', note: '正在读课堂材料…' }], approval: null, answer: '', stop: '', error: '' },
  });
  try {
    const d = await api.post('/api/agent/run', {
      question: q,
      sessionId: state.session?.id || '',
      model: state.cfg?.agent?.model || '',
      history,
    });
    const answer = d.answer || '';
    const cur = state.agent;
    set({
      agent: { ...cur, running: false, answer: cur.answer || answer, stop: d.stop || '' },
    });
    const qa = [{ role: 'user', content: q }, { role: 'assistant', content: cur.answer || answer }];
    if (state.session) {
      set((s) => ({ ...s, session: { ...s.session, messages: [...(s.session.messages || []), ...qa.map((m) => ({ ...m, createdAt: new Date().toISOString() }))] } }));
    } else {
      set((s) => ({ ...s, agentMsgs: [...s.agentMsgs, ...qa] }));
    }
    set((s) => ({ ...s, agent: { ...s.agent, question: '', steps: [] } }));
    refreshLiveSession();
  } catch (e) {
    set((s) => ({ ...s, agent: { ...s.agent, running: false, error: e.message } }));
    toast(e.message, 'err');
  }
}

export function messageList() {
  if (state.session?.messages?.length) return state.session.messages;
  return state.agentMsgs;
}

/* ---------------- 事件 ---------------- */

function patchSession(fn) {
  set((s) => (s.session ? { ...s, session: fn(s.session) } : s));
}

function onEvent(type, data) {
  switch (type) {
    case 'session':
      set({ session: data, live: true, askPending: null });
      loadSessionsSoon();
      break;
    case 'session_ended':
      set({ session: data, live: false, askPending: null });
      refreshStatus();
      loadSessionsSoon();
      toast('课堂已结束，可生成报告', 'ok');
      break;
    case 'slide':
      if (data?.image) set({ slideImage: `/api/media/${data.image}?t=${Date.now()}` });
      refreshLiveSession();
      if (data?.reason === '翻页') toast(`检测到翻页 · 第 ${data.slideIndex || data.index} 页`);
      break;
    case 'transcript': {
      const full = data.full || data.text || '';
      set({ transcript: full });
      patchSession((ss) => ({
        ...ss,
        segments: (ss.segments || []).map((x) => (x.id === data.segmentId ? { ...x, transcript: full } : x)),
      }));
      break;
    }
    case 'analysis': {
      const seg = data.segment;
      if (!seg) break;
      patchSession((ss) => {
        const list = [...(ss.segments || [])];
        const i = list.findIndex((x) => x.id === seg.id);
        if (i >= 0) list[i] = seg; else list.push(seg);
        return { ...ss, segments: list };
      });
      break;
    }
    case 'segment_status':
      patchSession((ss) => ({
        ...ss,
        segments: (ss.segments || []).map((x) => (x.id === data.segmentId
          ? { ...x, status: data.status, error: data.error || x.error } : x)),
      }));
      break;
    case 'report':
      toast('报告已生成', 'ok');
      break;
    case 'error':
      toast(data?.scope === 'audio' ? '麦克风不可用：' + data.message : (data?.message || '发生错误'), 'err');
      break;
    case 'auto_start':
      toast(`检测到上课（${data.subject}），已自动开始记录`, 'ok');
      break;
    case 'auto_stop':
      toast('已下课，正在整理课堂记录', 'ok');
      break;
    case 'class_state':
      set({ classState: data });
      break;
    case 'ui_command':
      if (data?.action === 'settings') openSettings();
      else if (data?.action === 'toggle') toggleLesson();
      break;
    case 'shot_started':
      shotLoading();
      break;
    case 'quick_shot':
      shotResult(data);
      break;
    case 'shot_error':
      shotError(data?.message || '识图失败');
      break;
    case 'dsh_log':
      if (data?.line) set((s) => ({ ...s, dshLogs: [...s.dshLogs, data].slice(-300) }));
      break;
    case 'asr_model':
      set({ asrTask: data });
      break;
    case 'update_progress':
      set({ updateTask: data });
      break;
    case 'agent_step':
    case 'agent_tool':
    case 'agent_tool_result':
    case 'agent_error':
      handleAgentEvent(type, data);
      break;
    case 'agent_approval':
      if (state.agent.running) set((s) => ({ ...s, agent: { ...s.agent, approval: data } }));
      break;
    case 'agent_final':
      if (state.agent.running && data?.answer) {
        set((s) => ({ ...s, agent: { ...s.agent, answer: data.answer } }));
      }
      break;
    default:
      break;
  }
}

function handleAgentEvent(type, data) {
  if (!state.agent.running) return;
  const steps = [...state.agent.steps];
  const i = steps.findIndex((x) => x.index === data.index);
  const cur = steps[i] || { index: data.index, label: '', note: '', thought: '', result: '', state: '进行中…' };
  if (type === 'agent_step') {
    if (i < 0) steps.push({ index: data.index, label: '思考', note: '', state: '进行中…' });
  } else if (type === 'agent_tool') {
    Object.assign(cur, { label: data.tool || '工具', state: '调用中…', thought: data.thought || cur.thought });
    if (i < 0) steps.push(cur);
  } else if (type === 'agent_tool_result') {
    Object.assign(cur, { state: data.error ? '失败' : '完成', result: data.error || data.result || '', failed: !!data.error });
    if (i < 0) steps.push(cur);
  } else if (type === 'agent_error') {
    const idx = steps.findIndex((x) => x.index === (data.step || 1));
    const target = idx >= 0 ? steps[idx] : cur;
    Object.assign(target, { state: '出错', result: data.message || '未知错误', failed: true });
    if (idx < 0) steps.push(target);
  }
  set((s) => ({ ...s, agent: { ...s.agent, steps } }));
}

/* ---------------- 快捷键 ---------------- */

function bindHotkeys() {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.shot) shotClose();
      if (state.settings.open) closeSettings();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (state.settings.open) requestSettingsSave();
      else saveConfig();
    }
  });
}

export { clone };
