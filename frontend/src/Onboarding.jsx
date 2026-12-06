import React from 'react';
import { useStore } from './useStore.js';
import { api } from './lib/api.js';
import { toast, shotClose, shotNow, copyShotText, finishOnboarding } from './store.js';
import { md } from './lib/md.jsx';
import { clone } from './lib/format.js';

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function Onboarding() {
  const s = useStore();
  const boot = s.boot;
  const [step, setStep] = React.useState(1);
  const [draft, setDraft] = React.useState(() => clone(s.cfg));
  const [test, setTest] = React.useState({ text: '', cls: '' });
  const [webStatus, setWebStatus] = React.useState('尚未检测。点击右侧按钮打开浏览器登录一次，之后会自动复用登录态。');
  const [env, setEnv] = React.useState(null);
  const [envErr, setEnvErr] = React.useState('');
  const [voice, setVoice] = React.useState({ text: '', cls: '' });
  const [icc, setIcc] = React.useState(null);
  const [ci, setCi] = React.useState({});

  const provider = draft.provider || (draft.provider = {});
  const webAI = draft.webAI || (draft.webAI = {});
  const asr = draft.asr || (draft.asr = {});

  const save = async (extra = {}) => {
    const payload = { ...draft, ...extra };
    const d = await api.post('/api/config', payload);
    setDraft(clone(d.config.config));
    return d;
  };

  const loadEnv = async () => {
    setEnvErr('');
    try {
      const [e, integ, plug] = await Promise.all([
        api.get('/api/env'),
        api.get('/api/integrations/status'),
        api.get('/api/integrations/classisland/plugin').catch(() => ({})),
      ]);
      setEnv(e.items || []);
      setIcc(integ.icc || null);
      setCi({ integ: integ.classIsland || {}, plug: plug || {} });
      if (!asr.mode) asr.mode = 'local';
    } catch (err) {
      setEnvErr(err.message);
    }
  };

  React.useEffect(() => { if (step === 3) loadEnv(); }, [step]);

  const runTest = async () => {
    setTest({ text: provider.mode === 'web' ? '正在启动浏览器并测试网页版…' : '正在连接模型…', cls: '' });
    try {
      const d = await api.post('/api/provider/test', { config: draft });
      if (d.ok) setTest({ text: `连接成功（${d.latencyMs} ms）\n模型：${d.model}\n回复：${d.reply}`, cls: 'ok' });
      else setTest({ text: '连接失败：' + (d.error || '未知错误'), cls: 'err' });
    } catch (e) {
      setTest({ text: '连接失败：' + e.message, cls: 'err' });
    }
  };

  const goNext2 = async () => {
    if (provider.mode === 'api' && (!provider.baseURL || !provider.model)) {
      toast('请先填写 Base URL 与模型名', 'err');
      return;
    }
    try { await save(); setStep(3); } catch (e) { toast(e.message, 'err'); }
  };

  const finish = async () => {
    try {
      await save({ onboarded: true });
      toast('配置完成，欢迎使用 ClassNote', 'ok');
      finishOnboarding();
    } catch (e) { toast(e.message, 'err'); }
  };

  const skip = async () => {
    try { await save({ onboarded: true }); finishOnboarding(); } catch (e) { toast(e.message, 'err'); }
  };

  const presets = boot?.presets || [];
  const sites = boot?.webSites || [];
  const preset = presets.find((p) => p.id === provider.preset);

  return (
    <div className="onboarding" id="onboarding">
      <div className="ob-bg"></div>
      <div className="ob-card">
        <div className="ob-steps">
          {[1, 2, 3].map((n) => (
            <React.Fragment key={n}>
              {n > 1 && <span className="ob-line"></span>}
              <span className={'ob-step' + (step === n ? ' active' : step > n ? ' done' : '')} data-step={n}>
                {{ 1: '欢迎', 2: '模型', 3: '环境' }[n]}
              </span>
            </React.Fragment>
          ))}
        </div>

        {step === 1 && (
          <section className="ob-panel active" data-panel="1">
            <div className="ob-mark">
              <svg viewBox="0 0 64 64" fill="none">
                <rect x="6" y="12" width="52" height="40" rx="8" stroke="currentColor" strokeWidth="2.2" />
                <path d="M17 26h24M17 35h17M17 44h11" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx="46" cy="42" r="8" stroke="currentColor" strokeWidth="2.2" />
              </svg>
            </div>
            <h2>让每一页板书<br />都留下痕迹</h2>
            <p className="ob-lead">ClassNote 会在课堂上自动记录幻灯片、转写讲解，并在下课时交出一份图文并茂的课堂笔记与报告。</p>
            <ul className="ob-points">
              <li><b>自动跟页</b><span>检测 PowerPoint / WPS 放映，翻页即截图，画面干净无批注遮挡</span></li>
              <li><b>随堂转写</b><span>麦克风分段识别，安静时自动断句，翻页即开启新一轮</span></li>
              <li><b>AI 笔记</b><span>每页生成要点，并判断老师是否在照搬照抄念 PPT</span></li>
            </ul>
            <div className="ob-actions">
              <button className="btn primary lg" id="ob-next-1" onClick={() => setStep(2)}>开始配置</button>
              <button className="link-btn" id="ob-skip" onClick={skip}>跳过引导，直接进入</button>
            </div>
          </section>
        )}

        {step === 2 && (
          <section className="ob-panel active" data-panel="2">
            <h2 className="ob-h2">接入一个大模型</h2>
            <p className="ob-sub">选择 API 服务商，或直接使用网页版 AI（无需密钥，浏览器登录即可）。</p>

            <div className="seg" id="ob-mode-seg">
              <button className={'seg-item' + ((provider.mode || 'api') === 'api' ? ' active' : '')} data-mode="api" onClick={() => setDraft({ ...draft, provider: { ...provider, mode: 'api' } })}>API 接入</button>
              <button className={'seg-item' + (provider.mode === 'web' ? ' active' : '')} data-mode="web" onClick={() => setDraft({ ...draft, provider: { ...provider, mode: 'web' } })}>网页版 AI</button>
            </div>

            {provider.mode !== 'web' && (
              <div id="ob-api">
                <div className="preset-grid" id="preset-grid">
                  {presets.map((p) => (
                    <button key={p.id} className={'preset' + (p.id === provider.preset ? ' active' : '')}
                      onClick={() => setDraft({
                        ...draft,
                        provider: {
                          ...provider, preset: p.id, protocol: p.protocol,
                          baseURL: p.baseURL || provider.baseURL,
                          model: (p.models && p.models[0]) || '',
                          vision: !!p.vision,
                        },
                      })}>
                      <b>{p.name}</b><span>{p.note || (p.vision ? '支持图片' : '文本模型')}</span>
                    </button>
                  ))}
                </div>
                <div className="field-row two">
                  <label className="field"><span>Base URL</span>
                    <input id="ob-baseurl" value={provider.baseURL || ''} placeholder="https://api.deepseek.com/v1"
                      onChange={(e) => setDraft({ ...draft, provider: { ...provider, baseURL: e.target.value } })} /></label>
                  <label className="field"><span>模型</span>
                    <input id="ob-model" list="model-options" value={provider.model || ''} placeholder="deepseek-chat"
                      onChange={(e) => setDraft({ ...draft, provider: { ...provider, model: e.target.value } })} />
                    <datalist id="model-options">{(preset?.models || []).map((m) => <option key={m} value={m} />)}</datalist>
                  </label>
                </div>
                <label className="field"><span>API Key</span>
                  <input id="ob-apikey" type="password" autoComplete="off" value={provider.apiKey || ''} placeholder="sk-…"
                    onChange={(e) => setDraft({ ...draft, provider: { ...provider, apiKey: e.target.value } })} />
                  <em className="field-note">密钥只保存在本机 config.json，不会上传</em></label>
                <label className="check"><input type="checkbox" id="ob-vision" checked={!!provider.vision}
                  onChange={(e) => setDraft({ ...draft, provider: { ...provider, vision: e.target.checked } })} />
                  <span>该模型支持图片理解（用于分析幻灯片画面）</span></label>
              </div>
            )}

            {provider.mode === 'web' && (
              <div id="ob-web">
                <div className="preset-grid" id="web-grid">
                  {sites.map((x) => (
                    <button key={x.id} className={'preset' + (x.id === webAI.site ? ' active' : '')}
                      onClick={() => setDraft({ ...draft, webAI: { ...webAI, site: x.id, url: x.url, selectors: x.selectors || {} } })}>
                      <b>{x.name}</b><span>{x.note || x.url}</span>
                    </button>
                  ))}
                </div>
                <div className="web-login-box">
                  <div><b>登录状态</b><p id="ob-web-status">{webStatus}</p></div>
                  <div className="web-login-actions">
                    <button className="btn small" id="ob-web-open" onClick={async () => {
                      try { const d = await api.post('/api/webai/login'); setWebStatus(d.message || (d.ok ? '已打开浏览器' : d.error || '打开失败')); }
                      catch (e) { toast(e.message, 'err'); }
                    }}>打开登录</button>
                    <button className="btn small" id="ob-web-check" onClick={async () => {
                      setWebStatus('检测中…');
                      try { const d = await api.post('/api/webai/check'); setWebStatus(d.message); if (d.ok) toast('登录状态可用', 'ok'); }
                      catch (e) { setWebStatus(e.message); }
                    }}>检测</button>
                  </div>
                </div>
              </div>
            )}

            {test.text && <div className={'test-result ' + test.cls} id="ob-test-result" style={{ whiteSpace: 'pre-wrap' }}>{test.text}</div>}

            <div className="ob-actions between">
              <button className="link-btn" id="ob-back-1" onClick={() => setStep(1)}>返回</button>
              <div className="right">
                <button className="btn" onClick={runTest}>测试连接</button>
                <button className="btn primary" id="ob-next-2" onClick={goNext2}>下一步</button>
              </div>
            </div>
          </section>
        )}

        {step === 3 && (
          <section className="ob-panel active" data-panel="3">
            <h2 className="ob-h2">环境检查</h2>
            <p className="ob-sub">自动检测课堂相关软件，可手动指定路径；未安装的项会使用内置降级方案。</p>
            <div className="env-list" id="env-list">
              {!env && !envErr && <div className="side-empty">检测中…</div>}
              {envErr && <div className="side-empty">检测失败：{envErr}</div>}
              {(env || []).map((it, i) => (
                <div className="env-row" key={i}>
                  <span className={'env-dot ' + (it.ok ? 'ok' : it.optional ? 'warn' : 'err')}></span>
                  <div className="env-main">
                    <div className="env-name"><span>{it.name}</span>{it.optional && <span className="tag">可选</span>}</div>
                    <div className="env-detail">{it.detail || ''}</div>
                    {it.hint && <div className="env-hint">{it.hint}</div>}
                  </div>
                  <span className={'tag' + (it.ok ? ' on' : '')}>{it.ok ? '就绪' : '待处理'}</span>
                </div>
              ))}
            </div>

            <div className="icc-box" id="voice-box">
              <div className="icc-box-head"><b>语音转写模型</b><span className="tag" id="voice-tag">
                {asr.mode === 'api' ? '云端接口' : asr.mode === 'off' ? '未启用' : '本地模型'}
              </span></div>
              <p id="voice-hint">本地模型随软件自带、启动即用、完全离线。也可以用云端接口（更准，但需要密钥）。</p>
              <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <select id="voice-mode" style={{ width: 170 }} value={asr.mode === 'api' ? 'api' : asr.mode === 'off' ? 'off' : 'local'}
                  onChange={(e) => setDraft({ ...draft, asr: { ...asr, mode: e.target.value } })}>
                  <option value="local">本地 whisper（推荐）</option>
                  <option value="api">云端接口</option>
                  <option value="off">暂不启用</option>
                </select>
                <select id="voice-model" style={{ width: 210 }} disabled={asr.mode !== 'local'} value={asr.localModel || 'ggml-small-q5_1.bin'}
                  onChange={(e) => setDraft({ ...draft, asr: { ...asr, localModel: e.target.value } })}>
                  <option value="ggml-small-q5_1.bin">small · 182MB · 均衡</option>
                  <option value="ggml-base-q5_1.bin">base · 57MB · 轻量</option>
                  <option value="ggml-tiny-q5_1.bin">tiny · 32MB · 最快</option>
                  <option value="ggml-medium-q5_1.bin">medium · 514MB · 更准</option>
                </select>
                <button className="btn small" id="voice-test" onClick={async () => {
                  setVoice({ text: '测试中…', cls: '' });
                  try {
                    const d = await api.get('/api/env');
                    const it = (d.items || []).find((x) => x.id === 'asr' || x.id === 'whisper' || /语音|转写|ASR/i.test(x.name || ''));
                    setVoice(it && it.ok
                      ? { text: '语音模型就绪：' + (it.detail || it.name), cls: 'ok' }
                      : { text: '语音模型未就绪：' + ((it && (it.hint || it.detail)) || '请检查模型文件'), cls: 'warn' });
                  } catch (e) { setVoice({ text: e.message, cls: 'err' }); }
                }}>测试转写</button>
              </div>
              {voice.text && <div className={'test-result ' + voice.cls} id="voice-result">{voice.text}</div>}
            </div>

            {icc && (icc.running || icc.installDir) && (
              <div className="icc-box" id="icc-box">
                <div className="icc-box-head"><b>InkCanvasForClass 联动</b>
                  <span className={'tag' + (icc.pluginInstalled ? ' on' : '')} id="icc-tag">
                    {icc.pluginInstalled ? '已注入' : icc.running ? '运行中 · 未注入' : '未运行'}
                  </span></div>
                <p id="icc-hint">{icc.pluginInstalled
                  ? '桥接插件已安装。重启 ICC 后生效；未注入时仍可通过系统接口检测放映。'
                  : '注入桥接插件后，ICC 的放映与翻页事件会实时推送过来；未注入时仍可通过系统接口检测放映。'}</p>
                <div className="icc-actions">
                  <button className="btn small" id="icc-inject" onClick={async () => {
                    try { const d = await api.post('/api/integrations/icc/inject', {}); if (d.ok) { toast(d.message || '已注入', 'ok'); loadEnv(); } else toast(d.error || '注入失败', 'err'); }
                    catch (e) { toast(e.message, 'err'); }
                  }}>注入插件</button>
                  <button className="btn small" id="icc-eject" onClick={async () => {
                    try { await api.post('/api/integrations/icc/eject', {}); toast('已移除插件', 'ok'); loadEnv(); }
                    catch (e) { toast(e.message, 'err'); }
                  }}>移除</button>
                  <button className="btn small ghost" id="icc-pick" onClick={async () => {
                    try {
                      const d = await api.get('/api/dialog/file?title=' + encodeURIComponent('选择 InkCanvasForClass.exe') + '&filter=' + encodeURIComponent('程序 (*.exe)|*.exe'));
                      if (d.path) { draft.integrations.icc.exePath = d.path; await save(); toast('已记录 ICC 路径', 'ok'); loadEnv(); }
                    } catch (e) { toast(e.message, 'err'); }
                  }}>手动选择 ICC.exe</button>
                </div>
              </div>
            )}

            {(ci.plug?.installed || ci.integ?.detected) && (
              <div className="icc-box" id="ci-box">
                <div className="icc-box-head"><b>ClassIsland 注入联动</b>
                  <span className={'tag' + (ci.plug?.running ? ' on' : '')} id="ci-tag">
                    {ci.plug?.installed ? (ci.plug.running ? '已连接' : '已安装 · 未运行') : '未安装'}
                  </span></div>
                <p id="ci-hint">{ci.plug?.running
                  ? `ClassIsland 正在推送课堂状态${ci.plug.state?.inClass ? '（当前：' + ci.plug.state.subject + '）' : ''}。`
                  : ci.plug?.installed ? '插件已安装，重启 ClassIsland 后会加载；加载后课堂状态会实时注入。'
                    : '把联动插件装进 ClassIsland 后，上课/下课与当前科目会实时推送，还能让 ClassIsland 弹出课堂提醒。'}</p>
                <div className="icc-actions">
                  <button className="btn small" id="ci-install" onClick={async () => {
                    try { const d = await api.post('/api/integrations/classisland/install', {}); toast(d.plugin?.installed ? '插件已安装，重启 ClassIsland 后生效' : '已写入插件文件', 'ok'); loadEnv(); }
                    catch (e) { toast(e.message, 'err'); }
                  }}>安装插件</button>
                  <button className="btn small" id="ci-test" onClick={async () => {
                    try {
                      const d = await api.get('/api/integrations/classisland/plugin');
                      if (d.running) toast(`已连接 ClassIsland · ${d.state?.inClass ? '上课中 ' + d.state.subject : '当前无课'}`, 'ok');
                      else toast(d.error || '插件未运行', 'err');
                      loadEnv();
                    } catch (e) { toast(e.message, 'err'); }
                  }}>测试连接</button>
                  <button className="btn small ghost" id="ci-dir" onClick={async () => {
                    try {
                      const d = await api.get('/api/integrations/classisland/plugin');
                      if (!d.pluginsDir) throw new Error('未找到插件目录');
                      await navigator.clipboard.writeText(d.pluginsDir);
                      toast('插件目录已复制', 'ok');
                    } catch (e) { toast(e.message, 'err'); }
                  }}>打开插件目录</button>
                </div>
              </div>
            )}

            <div className="ob-actions between">
              <button className="link-btn" id="ob-back-2" onClick={() => setStep(2)}>返回</button>
              <button className="btn primary" id="ob-finish" onClick={finish}>进入 ClassNote</button>
            </div>
          </section>
        )}
      </div>
      <div className="ob-foot">本地运行 · 数据只保存在这台电脑</div>
    </div>
  );
}
