// 液态玻璃交互：指针高光 + 按压弹簧。
//
// 只在 [data-liquid] 上工作，不接管任何点击逻辑；元素被重新渲染（React 换 DOM）
// 时由 MutationObserver 补标，所以列表、卡片这些动态内容不用逐个改 JSX。

const SELECTOR = [
  '.btn', '.icon-btn', '.view-switch button', '.seg-btn', '.send-btn',
  '.card', '.hist-card', '.theme-card', '.preset', '.nav-item', '.rail-start',
  '.store-tabs button', '.theme-tile',
].join(',');

const reduce = () =>
  typeof window !== 'undefined'
  && window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let started = false;
let hovered = null;
let raf = 0;
let last = null;
let observer = null;

function mark(root = document) {
  root.querySelectorAll(SELECTOR).forEach((el) => {
    if (!el.hasAttribute('data-liquid')) el.setAttribute('data-liquid', '');
  });
}

function onMove(e) {
  last = e;
  if (raf) return;
  raf = requestAnimationFrame(apply);
}

function apply() {
  raf = 0;
  const e = last;
  if (!e) return;
  const target = e.target instanceof Element ? e.target.closest('[data-liquid]') : null;
  if (target !== hovered) {
    if (hovered) hovered.classList.remove('liquid-hover');
    hovered = target;
    if (hovered) hovered.classList.add('liquid-hover');
  }
  if (!hovered) return;
  const r = hovered.getBoundingClientRect();
  if (!r.width || !r.height) return;
  hovered.style.setProperty('--lx', `${Math.round(((e.clientX - r.left) / r.width) * 100)}%`);
  hovered.style.setProperty('--ly', `${Math.round(((e.clientY - r.top) / r.height) * 100)}%`);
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
  const el = e.target instanceof Element ? e.target.closest('[data-liquid]') : null;
  if (el) press(el);
}

function onLeaveWindow() {
  if (hovered) hovered.classList.remove('liquid-hover');
  hovered = null;
}

export function initLiquid() {
  if (started) return () => {};
  started = true;
  mark();
  document.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('pointerleave', onLeaveWindow, true);
  window.addEventListener('blur', onLeaveWindow);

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
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('pointerleave', onLeaveWindow, true);
    window.removeEventListener('blur', onLeaveWindow);
    observer?.disconnect();
    observer = null;
    hovered = null;
  };
}
