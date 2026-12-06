import React from 'react';
import { useStore } from '../useStore.js';
import { fmtTime } from '../lib/format.js';

export function TimetableView() {
  const s = useStore();
  const ci = s.status?.classIsland || {};
  const today = ci.today || [];
  const now = Date.now();
  const srcLabel = { profile: 'ClassIsland 课表', manual: '手动课表', plugin: 'ClassIsland 注入插件', push: '外部推送' }[ci.source] || ci.source;

  return (
    <section className="view" id="view-timetable" hidden={s.page !== 'home' || s.view !== 'timetable'}>
      <div className="panel">
        <div className="panel-head">
          <h2>今日课表</h2>
          <span className="hint" id="timetable-source">{ci.source ? `来源：${srcLabel}` : ''}</span>
        </div>
        <div id="timetable-body">
          {!today.length && (
            <div className="side-empty">
              {ci.error || ci.hint || '今天没有课'}
              <br />
              <span style={{ color: 'var(--ink-3)', fontSize: 12 }}>课表来源：ClassIsland · {ci.profile || '默认档案'}</span>
            </div>
          )}
          {!!today.length && (
            <table className="tl-table">
              <tbody>
                {today.map((l, i) => {
                  const start = new Date(l.start).getTime();
                  const end = new Date(l.end).getTime();
                  const isNow = now >= start && now < end;
                  return (
                    <tr key={i} className={isNow ? 'now' : ''}>
                      <td className="t">{fmtTime(l.start)} – {fmtTime(l.end)}</td>
                      <td className="s">{l.subject}</td>
                      <td className="r">{l.room || (isNow ? '正在上课' : '')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
