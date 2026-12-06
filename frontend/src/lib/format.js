// 展示用格式化与小工具。

export const fmtTime = (d) => {
  const t = new Date(d);
  if (Number.isNaN(t.getTime())) return '';
  return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
};

export const fmtDate = (d) => {
  const t = new Date(d);
  if (Number.isNaN(t.getTime())) return '';
  return `${t.getMonth() + 1}月${t.getDate()}日`;
};

export const fmtFullDate = (d) => {
  const t = new Date(d);
  if (Number.isNaN(t.getTime())) return '';
  return `${t.getFullYear()}年${t.getMonth() + 1}月${t.getDate()}日`;
};

export function fmtDur(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  if (s < 60) return `${s}″`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}′`;
  return `${Math.floor(m / 60)}h${m % 60}′`;
}

export function fmtWords(n) {
  const v = Number(n) || 0;
  return v > 999 ? (v / 1000).toFixed(1) + 'k' : String(v);
}

export function fmtNum(n) {
  const v = Number(n) || 0;
  if (v >= 10000) return (v / 10000).toFixed(1) + 'w';
  if (v >= 1000) return (v / 1000).toFixed(1) + 'k';
  return String(v);
}

export const mb = (n) => (n >= 1 << 30 ? (n / (1 << 30)).toFixed(1) + ' GB' : Math.max(1, Math.round((n || 0) / (1 << 20))) + ' MB');

export const speedText = (bps) => {
  if (!bps) return '—';
  return bps >= 1 << 20 ? (bps / (1 << 20)).toFixed(1) + ' MB/s' : Math.round(bps / 1024) + ' KB/s';
};

export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

// 深拷贝配置：设置抽屉里改的是草稿，取消时不影响运行中的状态。
export function clone(v) {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(v); } catch { /* 含不可克隆值时回退 */ }
  }
  return JSON.parse(JSON.stringify(v));
}
