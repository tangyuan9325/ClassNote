// 与本地服务通信。
// 所有请求都带 Content-Type，鉴权走 X-ClassNote-Token（cookie 或 localStorage）。

function readCookie(name) {
  const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

export function authToken() {
  return readCookie('cn_token') || localStorage.getItem('cn_token') || '';
}

async function request(path, options = {}) {
  // FormData 让浏览器自己带 boundary，手写的 Content-Type 会把上传弄坏。
const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
const headers = { ...(isForm ? {} : { 'Content-Type': 'application/json' }), ...(options.headers || {}) };
  const tok = authToken();
  if (tok) headers['X-ClassNote-Token'] = tok;
  const res = await fetch(path, { ...options, headers });
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json().catch(() => ({})) : await res.text();
  if (!res.ok) {
    const msg = (data && data.error) || (typeof data === 'string' ? data : `请求失败 ${res.status}`);
    const err = new Error(msg);
    err.status = res.status;
    err.code = (data && data.code) || '';
    err.data = data;
    err.incompatible = err.code === 'incompatible';
    throw err;
  }
  return data;
}

export const api = {
  get: (p) => request(p),
  post: (p, body = {}) => request(p, { method: 'POST', body: JSON.stringify(body) }),
  postForm: (p, form) => request(p, { method: 'POST', body: form }),
  del: (p) => request(p, { method: 'DELETE' }),
};

const EVENT_TYPES = [
  'session', 'session_ended', 'slide', 'transcript', 'analysis', 'segment_status',
  'report', 'error', 'class_state', 'auto_start', 'auto_stop', 'icc', 'classisland',
  'test', 'ui_command', 'dsh_log', 'asr_model', 'update_progress',
  'quick_shot', 'shot_error', 'shot_started',
  'agent_step', 'agent_tool', 'agent_tool_result', 'agent_approval', 'agent_final', 'agent_error',
];

export function connectEvents(dispatch) {
  let es;
  try {
    es = new EventSource('/api/events');
  } catch {
    return () => {};
  }
  for (const t of EVENT_TYPES) {
    es.addEventListener(t, (ev) => {
      let payload = {};
      try { payload = JSON.parse(ev.data); } catch { /* 忽略坏帧 */ }
      dispatch(t, payload.data !== undefined ? payload.data : payload, payload);
    });
  }
  es.onerror = () => { /* EventSource 自动重连 */ };
  return () => es.close();
}
