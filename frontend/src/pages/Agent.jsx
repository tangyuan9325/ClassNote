import React from 'react';
import { useStore } from '../useStore.js';
import { askAgent, agentClear, setAgentModel, loadAgentInfo, approveAgent, messageList } from '../store.js';
import { md } from '../lib/md.jsx';

const SUGGEST = [
  ['这节课的重点是什么？', '这节课的重点'],
  ['按页帮我整理一份板书提纲', '整理板书提纲'],
  ['出 3 道随堂练习题并给出答案', '随堂练习'],
  ['老师哪些地方讲得比较快？需要补哪里？', '查漏补缺'],
];

const PERM_LABEL = { all: '全部访问', remind: '写操作需确认', review: '每步确认' };

function RunCard({ run }) {
  if (!run.running && !run.steps.length) return null;
  return (
    <div className="agent-run">
      <div className="agent-steps">
        {run.steps.map((st) => (
          <div className={'agent-step' + (st.failed ? ' err' : st.state === '完成' ? ' ok' : '')} data-step={st.index} key={st.index}>
            <div className="agent-step-head">
              <b>{st.index ? `第 ${st.index} 步` : st.label}</b>
              <span>{st.index ? (st.label || '思考') : st.note}</span>
              <span style={{ marginLeft: 'auto' }}>{st.state || ''}</span>
            </div>
            {st.thought && <div className="agent-step-body">{st.thought}</div>}
            {st.result && <div className="agent-step-body">{st.result}</div>}
          </div>
        ))}
      </div>
      {run.approval && (
        <div className="agent-approval">
          <b>要执行写操作：{run.approval.title || run.approval.tool}</b>
          <pre>{run.approval.preview || run.approval.args || ''}</pre>
          <div className="row">
            <button className="btn small primary" onClick={() => approveAgent(run.approval.id, true)}>允许这一次</button>
            <button className="btn small ghost" onClick={() => approveAgent(run.approval.id, false)}>拒绝</button>
          </div>
        </div>
      )}
      {run.error && <div className="agent-approval">运行失败：{run.error}</div>}
    </div>
  );
}

export function AgentPage() {
  const s = useStore();
  const [text, setText] = React.useState('');
  const threadRef = React.useRef(null);
  const inputRef = React.useRef(null);
  const run = s.agent;
  const msgs = messageList() || [];

  React.useEffect(() => { if (s.page === 'agent') loadAgentInfo(); }, [s.page]);

  React.useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs.length, run.steps.length, run.answer]);

  const send = (q) => {
    const question = (q ?? text).trim();
    if (!question || run.running) return;
    setText('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
    askAgent(question);
  };

  const models = s.agentInfo?.models || [];
  const perm = PERM_LABEL[s.cfg?.agent?.permission || 'remind'];

  return (
    <section className="view page-view" id="view-agent" hidden={s.page !== 'agent'}>
      <div className="page-head">
        <div>
          <span className="eyebrow">Agent</span>
          <h2>课堂 Agent</h2>
          <p>会自己读幻灯片的转写与笔记、按需调工具，再给结论；写笔记或出报告前会先问你。</p>
        </div>
        <div className="page-actions">
          <select id="agent-model" className="btn small" title="本次对话使用的模型"
            value={s.cfg?.agent?.model || ''} onChange={(e) => setAgentModel(e.target.value)}>
            {!models.length && <option value="">跟随全局设置</option>}
            {models.map((m) => <option key={m.id} value={m.id}>{m.name}{m.ready ? '' : '（未配置）'}</option>)}
          </select>
          <button className="btn small ghost" id="btn-agent-clear" onClick={agentClear}>清空</button>
        </div>
      </div>

      <div className="agent-shell">
        <div className="agent-context" id="agent-context">
          {s.session
            ? <><span>本课 <b>{s.session.subject} · {s.session.title}</b></span><span style={{ opacity: 0.35 }}>·</span><span>{(s.session.segments || []).length} 页</span></>
            : <span>未选中课堂 · 通用助手模式</span>}
          <span style={{ opacity: 0.35 }}>·</span><span>权限 <b>{perm}</b></span>
          <span style={{ opacity: 0.35 }}>·</span><span>工具 <b>{(s.agentInfo?.toolNames || []).length}</b></span>
          {!!(s.agentInfo?.grants || []).length && <><span style={{ opacity: 0.35 }}>·</span><span>插件 <b>{s.agentInfo.grants.length}</b></span></>}
        </div>

        <div className="agent-thread" id="agent-thread" ref={threadRef}>
          {!msgs.length && !run.question && (
            <div className="side-empty">问点什么吧。比如「这节课的重点是什么」，Agent 会先读记录再回答。</div>
          )}
          {msgs.map((m, i) => (
            <div className={'agent-msg ' + (m.role === 'user' ? 'user' : 'assistant')} key={i}>
              <span className="who">{m.role === 'user' ? '你' : 'Agent'}</span>
              {m.role === 'user'
                ? m.content
                : <span dangerouslySetInnerHTML={{ __html: md(m.content) }} />}
            </div>
          ))}
          {run.question && (
            <div className="agent-msg user"><span className="who">你</span>{run.question}</div>
          )}
          <RunCard run={run} />
          {run.answer && (
            <div className="agent-msg assistant"><span className="who">Agent</span><span dangerouslySetInnerHTML={{ __html: md(run.answer) }} /></div>
          )}
          {run.stop && run.stop !== 'final' && (
            <div className="agent-step">
              <div className="agent-step-head"><b>结束</b><span>{stopText(run.stop)}</span></div>
            </div>
          )}
        </div>

        <div className="agent-suggest" id="agent-suggest">
          {SUGGEST.map(([q, label]) => (
            <button key={q} data-q={q} onClick={() => send(q)}>{label}</button>
          ))}
        </div>

        <div className="agent-composer">
          <textarea id="agent-input" rows={1} ref={inputRef} value={text} placeholder="向 Agent 提问…"
            onChange={(e) => {
              setText(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = Math.min(120, e.target.scrollHeight) + 'px';
            }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <button className="send-btn" id="btn-agent-send" title="发送" disabled={run.running} onClick={() => send()}>
            <svg viewBox="0 0 24 24"><path d="M4 12h14m0 0-5-5m5 5-5 5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" /></svg>
          </button>
        </div>
      </div>
    </section>
  );
}

function stopText(stop) {
  switch (stop) {
    case 'max-steps': return '达到步数上限，已给出阶段性结论';
    case 'cancelled': return '已取消';
    case 'llm-error': return '模型调用出错';
    default: return stop;
  }
}
