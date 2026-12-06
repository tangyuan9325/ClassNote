import React from 'react';
import { api } from '../lib/api.js';
import { toast, saveConfig } from '../store.js';
import { AsrModels } from './AsrModels.jsx';

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/* ---------------- 模型 ---------------- */

function WebChats({ cfg, save }) {
  const [state, setState] = React.useState({ loading: true, ok: false, hint: '', chats: [], subjects: [], busy: false });
  const [tick, setTick] = React.useState(0);

  const load = React.useCallback(async () => {
    try {
      const d = await api.get('/api/webai/chats');
      setState({ loading: false, ok: !!d.ok, hint: d.hint || '', chats: d.chats || [], subjects: d.subjects || [], busy: !!d.busy });
    } catch (e) {
      setState({ loading: false, ok: false, hint: '读取失败：' + e.message, chats: [], subjects: [], busy: false });
    }
  }, []);

  React.useEffect(() => { load(); }, [load, tick]);
  React.useEffect(() => {
    if (!state.busy) return;
    const t = setTimeout(() => setTick((x) => x + 1), 3000);
    return () => clearTimeout(t);
  }, [state.busy, tick]);

  const prime = async (force) => {
    try {
      const d = await api.post('/api/webai/prime', { force });
      toast(`开始为 ${(d.subjects || []).length} 门课准备对话`, 'ok');
      setTick((x) => x + 1);
    } catch (e) { toast(e.message, 'err'); }
  };

  if (state.loading) return <div className="chat-list" id="f-chatlist"><div className="chat-empty">加载中…</div></div>;
  if (!state.ok) return <div className="chat-list" id="f-chatlist"><div className="chat-empty">{state.hint || '当前不使用网页版 AI'}</div></div>;

  const map = new Map(state.chats.map((c) => [c.subject, c]));
  const names = [];
  (state.subjects || []).forEach((x) => { if (x && !names.includes(x)) names.push(x); });
  state.chats.forEach((c) => { if (c.subject && !names.includes(c.subject)) names.push(c.subject); });

  const short = (u) => {
    try {
      const x = new URL(u);
      const seg = x.pathname.split('/').filter(Boolean).pop() || '';
      return x.hostname + (seg ? '/' + (seg.length > 10 ? seg.slice(0, 6) + '…' : seg) : '');
    } catch { return (u || '').slice(0, 40); }
  };

  return (
    <>
      <div className="chat-list" id="f-chatlist">
        {state.busy && <div className="chat-empty">正在准备对话，浏览器会在后台跑一会儿…</div>}
        {!names.length && <div className="chat-empty">还没有要监听的科目。先到「课堂」页勾选学科。</div>}
        {names.map((name) => {
          const c = map.get(name);
          const st = !c ? '未准备' : (c.primed ? '提示词已写入' : '待写入提示词') + (c.sessions ? ` · 已记 ${c.sessions} 页` : '');
          const src = !c ? '' : ({ prewarm: '自动新建', sidebar: '侧边栏识别', manual: '手动指定', runtime: '使用中记录' }[c.source] || '');
          return (
            <div className="chat-row" key={name} data-subject={name}>
              <div className="chat-main"><b>{name}</b><span>{c ? short(c.url) : '—'}</span></div>
              <div className="chat-meta">{st}{src ? ' · ' + src : ''}</div>
              <div className="chat-ops">
                <button className="btn mini" data-act="edit" onClick={async () => {
                  const cur = c?.url || '';
                  const url = window.prompt(`把「${name}」在网页版里的对话地址粘进来（留空表示清除）：`, cur);
                  if (url === null) return;
                  try {
                    await api.post('/api/webai/chats/set', { subject: name, url: url.trim() });
                    toast(url.trim() ? '已指定对话地址' : '已清除', 'ok');
                    setTick((x) => x + 1);
                  } catch (e) { toast('保存失败：' + e.message, 'err'); }
                }}>指定地址</button>
                <button className="btn mini ghost" data-act="clear" disabled={!c} onClick={async () => {
                  try {
                    await api.post('/api/webai/chats/set', { subject: name, clear: true });
                    toast('已清除，下次会重新准备', 'ok');
                    setTick((x) => x + 1);
                  } catch (e) { toast(e.message, 'err'); }
                }}>清除</button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="chat-bar">
        <button className="btn small" id="f-chatprime" onClick={() => prime(false)}>自动准备对话</button>
        <button className="btn small ghost" id="f-chatreset" onClick={() => prime(true)}>全部重建</button>
      </div>
    </>
  );
}

export function ModelTab({ cfg, set, save, s }) {
  const p = cfg.provider || {};
  const boot = s.boot || {};
  const [test, setTest] = React.useState({ text: '', cls: '' });
  const [webStatus, setWebStatus] = React.useState(cfg.webAI?.loggedIn ? '上次检测可用' : '尚未检测');

  return (
    <>
      <div className="seg" id="s-mode">
        <button className={'seg-item' + ((p.mode || 'api') === 'api' ? ' active' : '')} data-mode="api" onClick={() => set('provider.mode', 'api')}>API 接入</button>
        <button className={'seg-item' + (p.mode === 'web' ? ' active' : '')} data-mode="web" onClick={() => set('provider.mode', 'web')}>网页版 AI</button>
      </div>

      {p.mode !== 'web' && (
        <div id="s-api">
          <div className="desc">支持任何 OpenAI 兼容接口。若模型支持视觉，可直接把幻灯片图片交给它分析。</div>
          <div className="preset-grid">
            {(boot.presets || []).map((x) => (
              <button key={x.id} className={'preset' + (x.id === p.preset ? ' active' : '')} data-preset={x.id}
                onClick={() => {
                  set('provider.preset', x.id);
                  set('provider.protocol', x.protocol);
                  if (x.baseURL) set('provider.baseURL', x.baseURL);
                  set('provider.model', (x.models && x.models[0]) || '');
                  set('provider.vision', !!x.vision);
                }}>
                <b>{x.name}</b><span>{x.note || ''}</span>
              </button>
            ))}
          </div>
          <div className="field-row two">
            <label className="field"><span>Base URL</span>
              <input id="f-base" value={p.baseURL || ''} onChange={(e) => set('provider.baseURL', e.target.value)} /></label>
            <label className="field"><span>模型</span>
              <input id="f-model" value={p.model || ''} onChange={(e) => set('provider.model', e.target.value)} /></label>
          </div>
          <label className="field"><span>API Key</span>
            <input id="f-key" type="password" autoComplete="off" value={p.apiKey || ''} onChange={(e) => set('provider.apiKey', e.target.value)} /></label>
          <div className="field-row two">
            <label className="field"><span>温度</span>
              <input id="f-temp" type="number" step="0.1" min="0" max="1.5" value={p.temperature ?? 0.3}
                onChange={(e) => set('provider.temperature', parseFloat(e.target.value))} /></label>
            <label className="field"><span>最大输出 tokens</span>
              <input id="f-maxtok" type="number" min="256" max="32000" value={p.maxTokens ?? 4096}
                onChange={(e) => set('provider.maxTokens', parseInt(e.target.value, 10) || 0)} /></label>
          </div>
          <label className="check"><input type="checkbox" id="f-vision" checked={!!p.vision}
            onChange={(e) => set('provider.vision', e.target.checked)} /> <span>模型支持图片理解</span></label>
          <button className="btn" id="f-test" onClick={async () => {
            setTest({ text: '连接中…', cls: '' });
            try {
              const d = await api.post('/api/provider/test', { config: cfg });
              setTest(d.ok
                ? { text: `连接成功（${d.latencyMs} ms）\n${d.model}\n${d.reply}`, cls: 'ok' }
                : { text: '失败：' + (d.error || ''), cls: 'err' });
            } catch (e) { setTest({ text: e.message, cls: 'err' }); }
          }}>测试连接</button>
          {test.text && <div className={'test-result ' + test.cls} id="f-test-result" style={{ whiteSpace: 'pre-wrap' }}>{test.text}</div>}
        </div>
      )}

      {p.mode === 'web' && (
        <div id="s-web">
          <div className="desc">用浏览器打开网页版 AI，模拟输入并读取回答。首次需要登录，登录态保存在本机。</div>
          <div className="preset-grid">
            {(boot.webSites || []).map((x) => (
              <button key={x.id} className={'preset' + (x.id === cfg.webAI.site ? ' active' : '')} data-site={x.id}
                onClick={() => {
                  set('webAI.site', x.id);
                  set('webAI.url', x.url);
                  set('webAI.selectors', x.selectors || {});
                }}>
                <b>{x.name}</b><span>{x.note || x.url}</span>
              </button>
            ))}
          </div>
          <label className="field"><span>页面地址</span>
            <input id="f-weburl" value={cfg.webAI.url || ''} onChange={(e) => set('webAI.url', e.target.value)} /></label>
          <label className="check"><input type="checkbox" id="f-headless" checked={!!cfg.webAI.headless}
            onChange={(e) => set('webAI.headless', e.target.checked)} /> <span>后台运行浏览器（不显示窗口）</span></label>
          <div className="web-login-box">
            <div><b>登录状态</b><p id="f-webstatus">{webStatus}</p></div>
            <div className="web-login-actions">
              <button className="btn small" id="f-webopen" onClick={async () => {
                try { const d = await api.post('/api/webai/login'); setWebStatus(d.message || d.error || ''); }
                catch (e) { toast(e.message, 'err'); }
              }}>打开登录</button>
              <button className="btn small" id="f-webcheck" onClick={async () => {
                setWebStatus('检测中…');
                try { const d = await api.post('/api/webai/check'); setWebStatus(d.message); }
                catch (e) { setWebStatus(e.message); }
              }}>检测</button>
            </div>
          </div>

          <h3>每科一条对话</h3>
          <div className="desc">同一门课固定用同一条对话：系统提示只在建对话时写一次，之后每页只发本页材料，不用重复发送，模型也能接着前几页讲。对话地址保存在本机，可以自动准备，也可以手动指定网页里已有的对话。</div>
          <WebChats cfg={cfg} save={save} />
          <label className="check"><input type="checkbox" id="f-noprime" checked={!!cfg.webAI.noPrimeOnStart}
            onChange={(e) => set('webAI.noPrimeOnStart', e.target.checked)} /> <span>启动时不要自动准备对话</span></label>
        </div>
      )}
    </>
  );
}

/* ---------------- 语音 ---------------- */

export function AsrTab({ cfg, set }) {
  const a = cfg.asr || {};
  const mode = a.mode === 'api' ? 'api' : a.mode === 'off' ? 'off' : 'local';
  const [mic, setMic] = React.useState({ text: '', cls: '' });

  return (
    <>
      <div className="desc">语音转写有两种做法：<b>本地 whisper.cpp</b>（默认，不联网、不要钱，模型按需下载）与 <b>OpenAI 兼容接口</b>（更快更准，按量计费）。</div>
      <label className="field"><span>转写方式</span>
        <select id="f-asrmode" value={mode} onChange={(e) => set('asr.mode', e.target.value)}>
          <option value="local">本地 whisper.cpp</option>
          <option value="api">接口转写（OpenAI 兼容）</option>
          <option value="off">关闭（只记幻灯片）</option>
        </select>
      </label>

      {mode !== 'api' && mode !== 'off' && <div id="f-asr-local"><AsrModels mirror={a.mirror || ''} onMirror={(v) => set('asr.mirror', v)} /></div>}

      {mode === 'api' && (
        <div id="f-asr-api">
          <div className="field-row two">
            <label className="field"><span>Base URL</span>
              <input id="f-asrbase" value={a.baseURL || ''} placeholder="https://api.siliconflow.cn/v1"
                onChange={(e) => set('asr.baseURL', e.target.value)} /></label>
            <label className="field"><span>模型</span>
              <input id="f-asrmodel" value={a.model || ''} placeholder="FunAudioLLM/SenseVoiceSmall"
                onChange={(e) => set('asr.model', e.target.value)} /></label>
          </div>
          <label className="field"><span>API Key</span>
            <input id="f-asrkey" type="password" autoComplete="off" value={a.apiKey || ''}
              onChange={(e) => set('asr.apiKey', e.target.value)} /></label>
          <div className="desc">任何兼容 <code>/audio/transcriptions</code> 的服务都能用：OpenAI、SiliconFlow、Groq、DeepInfra 等。留空 Key 时会退回本地模型。</div>
        </div>
      )}

      <div className="field-row two">
        <label className="field"><span>识别语言</span>
          <select id="f-aslang" value={a.language || 'zh'} onChange={(e) => set('asr.language', e.target.value)}>
            <option value="zh">中文（默认）</option>
            <option value="en">英语</option>
            <option value="ja">日语</option>
            <option value="auto">自动检测</option>
          </select>
        </label>
        <label className="field"><span>每批最长（秒）</span>
          <input id="f-aschunk" type="number" min="3" max="30" value={a.chunkSec ?? 10}
            title="超过长度时把最后一句留给下一批" onChange={(e) => set('asr.chunkSec', parseInt(e.target.value, 10) || 10)} /></label>
      </div>
      <div className="field-row two">
        <label className="field"><span>静音断句（毫秒）</span>
          <input id="f-assil" type="number" min="200" max="3000" step="50" value={a.silenceMs ?? 700}
            onChange={(e) => set('asr.silenceMs', parseInt(e.target.value, 10) || 700)} /></label>
        <label className="field"><span>语音阈值</span>
          <input id="f-asth" type="number" min="0.002" max="0.2" step="0.002" value={a.threshold ?? 0.012}
            onChange={(e) => set('asr.threshold', parseFloat(e.target.value) || 0.012)} /></label>
      </div>
      <div className="desc">超过批次长度时，会回溯到最近一次句间停顿，把最后一句留到下一批，再送当前批次转写。阈值越低越灵敏；教室噪声大时可适当提高。</div>
      <button className="btn" id="f-mictest" onClick={async () => {
        setMic({ text: '正在录音 2.5 秒…', cls: '' });
        try {
          const d = await api.post('/api/asr/mic');
          setMic({ text: d.ok ? `${d.message}\n录音设备 ${d.devices} 个` : d.error, cls: d.ok ? 'ok' : 'err' });
        } catch (e) { setMic({ text: e.message, cls: 'err' }); }
      }}>检测麦克风（2.5 秒）</button>
      {mic.text && <div className={'test-result ' + mic.cls} id="f-mic-result" style={{ whiteSpace: 'pre-wrap' }}>{mic.text}</div>}
    </>
  );
}

/* ---------------- 截图 ---------------- */

export function CaptureTab({ cfg, set, save, s }) {
  const c = cfg.capture || {};
  const o = cfg.ocr || {};
  const [test, setTest] = React.useState({ text: '', cls: '' });

  return (
    <>
      <h3>检测方式</h3>
      <div className="desc">优先通过 PowerPoint / WPS 的 COM 接口读取页码并导出高清图片（画面干净、无批注遮挡）；接口不可用时退回到窗口截图 + 画面差异检测。</div>
      <label className="field"><span>轮询间隔（毫秒）</span>
        <input id="f-capint" type="number" min="200" max="5000" step="100" value={c.intervalMs ?? 800}
          onChange={(e) => set('capture.intervalMs', parseInt(e.target.value, 10) || 800)} /></label>
      {[
        ['f-capa', 'capture.autoOnSlide', '翻页自动截图', '检测到换页时立即抓取'],
        ['f-caph', 'capture.exportHighRes', '高清导出（COM）', '1920×1080，不受悬浮窗与批注影响'],
        ['f-capc', 'capture.cropBlackBars', '裁掉黑边', '自动去除放映上下/左右的黑边'],
      ].map(([id, path, label, sub]) => (
        <div className="switch-row" key={id}>
          <div><div className="label">{label}</div><div className="sub">{sub}</div></div>
          <label className="switch"><input type="checkbox" id={id} checked={!!read(cfg, path)}
            onChange={(e) => set(path, e.target.checked)} /><i></i></label>
        </div>
      ))}

      <h3>图像质量</h3>
      <div className="field-row two">
        <label className="field"><span>最大宽度</span>
          <input id="f-capw" type="number" min="640" max="3840" step="80" value={c.maxWidth ?? 1600}
            onChange={(e) => set('capture.maxWidth', parseInt(e.target.value, 10) || 1600)} /></label>
        <label className="field"><span>JPEG 质量</span>
          <input id="f-capq" type="number" min="50" max="100" value={c.jpegQuality ?? 82}
            onChange={(e) => set('capture.jpegQuality', parseInt(e.target.value, 10) || 82)} /></label>
      </div>
      <label className="field"><span>画面差异阈值（0-64，越大越迟钝）</span>
        <input id="f-capd" type="number" min="0" max="40" value={c.diffThreshold ?? 8}
          onChange={(e) => set('capture.diffThreshold', parseInt(e.target.value, 10) || 0)} /></label>

      <h3>识图快捷键</h3>
      <div className="desc">按下快捷键立刻截取当前画面：先做本地文字识别，再交给 AI 讲解。不用先开始记录，改完保存即生效。</div>
      <label className="field"><span>组合键</span>
        <input id="f-caphk" autoComplete="off" value={c.hotkey || 'Ctrl+Alt+S'} placeholder="Ctrl+Alt+S"
          onChange={(e) => set('capture.hotkey', e.target.value)} /></label>

      <h3>画面文字识别（OCR）</h3>
      <div className="desc">接一个本地 Unlimited-OCR（3B 文档解析模型，一次前向解析整页）：手写板书、扫描讲义、图片里的字都能转成文字，再交给模型分析。默认只在 PPT 文件读不到文字时启用。</div>
      <div className="switch-row">
        <div><div className="label">启用本地识别</div><div className="sub">连不上时自动暂停 90 秒，不影响正常上课</div></div>
        <label className="switch"><input type="checkbox" id="f-ocren" checked={o.enabled !== false}
          onChange={(e) => set('ocr.enabled', e.target.checked)} /><i></i></label>
      </div>
      <div className="field-row two">
        <label className="field"><span>服务地址</span>
          <input id="f-ocrurl" value={o.baseUrl || 'http://127.0.0.1:10000/v1'} placeholder="http://127.0.0.1:10000/v1"
            onChange={(e) => set('ocr.baseUrl', e.target.value)} /></label>
        <label className="field"><span>模型名</span>
          <input id="f-ocrmodel" value={o.model || 'Unlimited-OCR'} onChange={(e) => set('ocr.model', e.target.value)} /></label>
      </div>
      <label className="field"><span>识别模式</span>
        <select id="f-ocrmode" value={o.mode === 'always' ? 'always' : 'fallback'} onChange={(e) => set('ocr.mode', e.target.value)}>
          <option value="fallback">兜底：PPT 读不到文字时才识别（推荐）</option>
          <option value="always">每页都识别：补手写批注与图片里的字</option>
        </select></label>
      <div className="switch-row">
        <div>
          <div className="label">强制 CPU 推理</div>
          <div className="sub">没有独显、或想让显卡留给别的程序时打开：送图缩到 1152 宽、输出上限减半、超时放宽到 180 秒，整体慢一些但更稳</div>
        </div>
        <label className="switch"><input type="checkbox" id="f-ocrcpu" checked={!!o.forceCpu}
          onChange={(e) => set('ocr.forceCpu', e.target.checked)} /><i></i></label>
      </div>
      <div className="field-row two">
        <label className="field"><span>超时（秒）</span>
          <input id="f-ocrto" type="number" min="5" max="600" value={o.timeoutSec || 90}
            onChange={(e) => set('ocr.timeoutSec', parseInt(e.target.value, 10) || 90)} /></label>
        <label className="field"><span>最长字数</span>
          <input id="f-ocrmax" type="number" min="200" max="20000" step="100" value={o.maxChars || 6000}
            onChange={(e) => set('ocr.maxChars', parseInt(e.target.value, 10) || 6000)} /></label>
      </div>
      <button className="btn" id="f-ocrtest" onClick={async () => {
        setTest({ text: '截屏并识别中…（模型首次加载可能要 1 分钟）', cls: '' });
        // 识别用的是服务端当前配置，先把草稿落盘
        await save(true);
        try {
          const d = await api.post('/api/ocr/test');
          if (d.ok) {
            const head = `识别成功 · ${d.chars} 字 · ${(d.elapsedMs / 1000).toFixed(1)} 秒 · ${d.device === 'cpu' ? 'CPU' : 'GPU'}`;
            setTest({ text: `${head}\n${d.desc || ''}\n\n${(d.text || '（画面里没有文字）').slice(0, 200)}`, cls: 'ok' });
          } else {
            setTest({ text: `失败：${d.error || '未知错误'}\n${d.desc || ''}${d.device ? ` · ${d.device === 'cpu' ? 'CPU' : 'GPU'}` : ''}`, cls: 'err' });
          }
        } catch (e) { setTest({ text: e.message, cls: 'err' }); }
      }}>测试识别（截当前屏幕）</button>
      {test.text && <div className={'test-result ' + test.cls} id="f-ocr-result" style={{ whiteSpace: 'pre-wrap' }}>{test.text}</div>}

      <details className="adv">
        <summary>识别提示词与启动命令</summary>
        <label className="field"><span>Prompt</span>
          <input id="f-ocrprompt" value={o.prompt || 'document parsing.'} onChange={(e) => set('ocr.prompt', e.target.value)} /></label>
        <div className="desc">Unlimited-OCR 用 <code>document parsing.</code>；换成别的服务就按它的要求填。</div>
        <pre className="cmd">{`docker run --rm --gpus all --network host --ipc host \\
  vllm/vllm-openai:unlimited-ocr baidu/Unlimited-OCR \\
  --trust-remote-code`}</pre>
        <div className="desc">需要 NVIDIA 显卡。vLLM 默认 8000 端口，SGLang 示例用 10000；按实际端口改上面的地址即可。</div>
      </details>
    </>
  );
}

function read(obj, path) {
  return path.split('.').reduce((o, k) => (o ? o[k] : undefined), obj);
}

/* ---------------- 课堂 ---------------- */

export function LessonTab({ cfg, set, subjects }) {
  const l = cfg.lesson || {};
  const list = l.subjects || [];
  const pool = (l.subjects || []).filter((x) => x && !subjects.pool.includes(x)).concat(subjects.pool);

  const ttText = (l.manualTimetable || []).map((e) => `${WEEK[e.weekday]} ${e.start}-${e.end} ${e.subject}`).join('\n');
  const [text, setText] = React.useState(ttText);

  React.useEffect(() => { setText(ttText); }, [cfg.lesson?.manualTimetable?.length]);

  const parseTT = (v) => {
    const rows = [];
    for (const line of v.split('\n')) {
      const m = line.trim().match(/^(周[一二三四五六日])\s+(\d{1,2}:\d{2})\s*[-–~]\s*(\d{1,2}:\d{2})\s+(\S+)/);
      if (!m) continue;
      const idx = WEEK.indexOf(m[1]);
      rows.push({ weekday: idx < 0 ? 1 : idx, start: m[2], end: m[3], subject: m[4], room: '' });
    }
    set('lesson.manualTimetable', rows);
  };

  return (
    <>
      <h3>监听的学科</h3>
      <div className="desc">{subjects.source === 'classisland'
        ? '下面这些科目来自 ClassIsland 的课表，勾选后只在这些课时段自动记录。'
        : '没有读到 ClassIsland 课表，显示的是常见科目。可在「集成」里指定 ClassIsland 目录。'}</div>
      <div className="subject-chips" id="f-subjects">
        {pool.map((x) => (
          <button key={x} className={'chip-toggle' + (list.includes(x) ? ' on' : '')} data-subject={x}
            onClick={() => set('lesson.subjects', list.includes(x) ? list.filter((y) => y !== x) : [...list, x])}>
            {x}
          </button>
        ))}
      </div>

      <h3>行为</h3>
      {[
        ['f-autostart', 'lesson.autoStart', '上课自动开始', '由 ClassIsland 课表触发'],
        ['f-autostop', 'lesson.autoStop', '下课自动结束', '只结束自动开始的课堂'],
        ['f-autoreport', 'lesson.autoReport', '下课后自动生成报告', '并导出 PDF'],
        ['f-analyze', 'lesson.analyzeSlides', '逐页 AI 整理', '翻页后调用模型生成笔记'],
      ].map(([id, path, label, sub]) => (
        <div className="switch-row" key={id}>
          <div><div className="label">{label}</div><div className="sub">{sub}</div></div>
          <label className="switch"><input type="checkbox" id={id} checked={!!read(cfg, path)}
            onChange={(e) => set(path, e.target.checked)} /><i></i></label>
        </div>
      ))}

      <h3>备用课表</h3>
      <div className="desc">ClassIsland 未运行时，可用下面的手动课表。每行格式：周几 HH:MM-HH:MM 科目</div>
      <label className="field">
        <textarea id="f-tt" rows={4} value={text}
          style={{ padding: '8px 11px', borderRadius: 9, border: '1px solid var(--line-strong)', background: 'var(--bg-panel)', outline: 'none', fontSize: 12.5, lineHeight: 1.7 }}
          onChange={(e) => { setText(e.target.value); parseTT(e.target.value); }} />
      </label>
    </>
  );
}
