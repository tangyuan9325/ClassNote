import React from 'react';

// 渲染档位：把所有「贵」的视觉效果按机器能力分级。
//
// 核显 / 集显的瓶颈几乎都在合成阶段：每个 backdrop-filter 都是一次全屏读回 + 模糊，
// 页面上同时挂十几个，帧时间立刻翻倍。这里按硬件初判一档，再用真实帧间隔校正：
// 连续 3 个 60 帧窗口平均超过 26ms 就降一档，稳定 15 秒后再试着升回去（不超过初判）。
// 结果写到 <html data-perf="high|balanced|low">，样式和组件都读它。

const MQ = (s) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(s).matches : false);

export const perf = {
  tier: 'high',
  base: 'high',
  reason: '',
  fps: 60,
};

const listeners = new Set();

export function subscribePerf(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const perfTier = () => perf.tier;
export const isLowPerf = () => perf.tier === 'low';
export const isHighPerf = () => perf.tier === 'high';

function apply(tier, reason) {
  if (perf.tier === tier) return;
  perf.tier = tier;
  perf.reason = reason;
  if (typeof document !== 'undefined') document.documentElement.dataset.perf = tier;
  listeners.forEach((fn) => {
    try { fn(tier); } catch { /* 订阅者的错不该拖垮主循环 */ }
  });
}

export function initPerf() {
  if (typeof window === 'undefined') return () => {};

  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 8;
  const reduce = MQ('(prefers-reduced-motion: reduce)');

  let base = 'high';
  let reason = '';
  if (reduce) { base = 'low'; reason = '系统设置了减少动效'; }
  else if (cores <= 4 || mem <= 4) { base = 'balanced'; reason = `${cores} 核 / ${mem}GB`; }
  perf.base = base;
  perf.tier = '';
  apply(base, reason);

  let raf = 0;
  let last = 0;
  let acc = 0;
  let n = 0;
  let bad = 0;
  let good = 0;

  const frame = (t) => {
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = 0; return; }
    if (!last) { last = t; return; }
    const dt = t - last;
    last = t;
    // 长任务、切窗口回来都会留下一个巨大的 dt，不算进平均。
    if (dt <= 0 || dt > 160) return;
    acc += dt;
    n += 1;
    if (n < 60) return;
    const avg = acc / n;
    perf.fps = Math.round(1000 / avg);
    acc = 0;
    n = 0;
    if (avg > 26) { bad += 1; good = 0; } else if (avg < 20) { good += 1; bad = 0; } else { bad = 0; good = 0; }

    if (bad >= 3 && perf.tier === 'high') { apply('balanced', '帧率不足'); bad = 0; }
    else if (bad >= 3 && perf.tier === 'balanced') { apply('low', '帧率持续不足'); bad = 0; }
    else if (good >= 15 && perf.tier !== perf.base) {
      apply(perf.tier === 'low' ? 'balanced' : perf.base, '帧率恢复');
      good = 0;
    }
  };
  raf = requestAnimationFrame(frame);

  // 切到后台时暂停页面上还在跑的装饰动画，回来再继续。
  const onVis = () => {
    document.documentElement.dataset.hidden = document.hidden ? '1' : '';
    last = 0;
  };
  document.addEventListener('visibilitychange', onVis);
  onVis();

  return () => {
    cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', onVis);
  };
}

// 组件里读档位用的小钩子。
export function usePerfTier() {
  const [tier, setTier] = React.useState(perf.tier);
  React.useEffect(() => subscribePerf(setTier), []);
  return tier;
}
