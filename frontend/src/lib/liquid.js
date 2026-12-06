// 液态玻璃交互：指针高光 + 按压弹簧。
//
// 只在 [data-liquid] 上工作，不接管任何点击逻辑；元素被重新渲染（React 换 DOM）
// 时由 MutationObserver 补标，所以列表、卡片这些动态内容不用逐个改 JSX。
//
// 性能上有三条硬规矩：
// 1. 指针移动只写两个 CSS 变量，不读布局；
// 2. 元素的 rect 只在进入时量一次，滚动/缩放才作废，避免 pointermove 里
//    反复 getBoundingClientRect 触发强制同步布局；
// 3. 低档位（核显 / 减弱动效）直接不挂监听。

import { perfTier } from './perf.js';

const SELECTOR = [
  '.btn', '.icon-btn', '.view-switch button', '.seg-btn', '.send-btn',
  '.card', '.hist-card', '.theme-card', '.preset', '.nav-item', '.rail-start',
  '.store-tabs button', '.theme-tile', '.bg-choice',
].join(',');

const reduce = () =>
  typeof window !== 'undefined'
  && window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let started = false;
let hovered = null;
let rect = null;
let raf = 0;
let last = null;
let observer = null;

function mark(root = document) {
  root.querySelectorAll(SELECTOR).forEach((el) => {
    if (!el.hasAttribute('data-liquid')) el.setAttribute('data-liquid', '');
  });
}

function invalidate() { rect = null; }

function onMove(e) {
  if (!hovered) return;
  last = e;
  if (raf) return;
  raf = requestAnimationFrame(apply);
}

function apply() {
  raf = 0;
  const e = last;
  if (!e || !hovered) return;
  if (!rect) rect = hovered.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  hovered.style.setProperty('--lx', `${Math.round(((e.clientX - rect.left) / rect.width) * 100)}%`);
  hovered.style.setProperty('--ly', `${Math.round(((e.clientY - rect.top) / rect.height) * 100)}%`);
}

// 进入/离开用 pointerover / pointerout 委托，只在真正换元素时才动 class。
function onOver(e) {
  const el = e.target instanceof Element ? e.target.closest('[data-liquid]') : null;
  if (!el || el === hovered) return;
  if (hovered) hovered.classList.remove('liquid-hover');
  hovered = el;
  rect = null;
  el.classList.add('liquid-hover');
}

function onOut(e) {
  if (!hovered) return;
  // 移到自己的子元素上也会触发 pointerout，这种不算离开。
  if (e.relatedTarget instanceof Node && hovered.contains(e.relatedTarget)) return;
  hovered.classList.remove('liquid-hover');
  hovered = null;
  rect = null;
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
}

// 按下：先压到 96.5%，回弹时轻微过冲。用独立的 scale 属性，
// 不去动 transform，免得和卡片本来有的 hover 位移打架。
function press(el) {
  if (!el || reduce()) return;
  el.classList.add('liquid-press');
  if (el._liquidAnim) el._liquidAnim.cancel();
  el._liquidAnim = el.animate(
    [
      { scale: '1' },
      { scale: '.965', offset: 0.26 },
      { scale: '1.012', offset: 0.64 },
      { scale: '1' },
    ],
    { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)' },
  );
  el._liquidAnim.finished.then(() => {
    el.classList.remove('liquid-press');
    el._liquidAnim = null;
  }).catch(() => {});
}

function onDown(e) {
  if (perfTier() === 'low') return;
  const el = e.target instanceof Element ? e.target.closest('[data-liquid]') : null;
  if (el) press(el);
}

function onLeaveWindow() {
  if (hovered) hovered.classList.remove('liquid-hover');
  hovered = null;
  rect = null;
}

export function initLiquid() {
  // 低档位不挂任何液态监听：这些机器连一次额外的样式重算都嫌贵。
  if (started || perfTier() === 'low') return () => {};
  started = true;
  mark();
  document.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerover', onOver, { passive: true });
  document.addEventListener('pointerout', onOut, { passive: true });
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('pointerleave', onLeaveWindow, true);
  window.addEventListener('blur', onLeaveWindow);
  window.addEventListener('scroll', invalidate, { passive: true, capture: true });
  window.addEventListener('resize', invalidate, { passive: true });

  // React 渲染新卡片时补标记。只看子节点变化：属性变化会和我们自己写的
  // data-liquid 形成回声，Chrome 下能观察到的是一串无意义的回调。
  observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.addedNodes && r.addedNodes.length) mark(r.target);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  return () => {
    started = false;
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerover', onOver);
    document.removeEventListener('pointerout', onOut);
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('pointerleave', onLeaveWindow, true);
    window.removeEventListener('blur', onLeaveWindow);
    window.removeEventListener('scroll', invalidate, true);
    window.removeEventListener('resize', invalidate);
    observer?.disconnect();
    observer = null;
    hovered = null;
  };
}
