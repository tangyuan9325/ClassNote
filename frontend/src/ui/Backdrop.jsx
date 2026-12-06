import React from 'react';
import { useStore } from '../useStore.js';
import { usePerfTier } from '../lib/perf.js';

// 背景层：内置纯色之上，可选一张图片或一段视频。
//
// 放在 .app 之外、z-index:-1，玻璃面板的 backdrop-filter 才有东西可折射；
// 遮罩单独一层，调「压暗」不影响媒体本身的清晰度。
export function Backdrop() {
  const s = useStore();
  const tier = usePerfTier();
  const cfg = s.cfg?.ui?.background || {};
  const b = { kind: 'none', opacity: 100, dim: 35, blur: 0, fit: 'cover', ...cfg, ...(s.bgPreview || {}) };
  const show = b.kind !== 'none' && b.file;
  const url = show ? `/api/ui/background/file?v=${encodeURIComponent(b.file)}` : '';
  const videoRef = React.useRef(null);

  React.useEffect(() => {
    document.documentElement.dataset.bg = show ? b.kind : 'solid';
  }, [show, b.kind]);

  // 低档位不播视频背景：一段 1080p 循环视频会让整块屏幕每帧重新合成，
  // 上面还压着一层模糊面板，核显扛不住。停在首帧就够了。
  const playVideo = show && b.kind === 'video' && tier !== 'low';

  React.useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const sync = () => {
      if (document.hidden || !playVideo) v.pause();
      else v.play().catch(() => {});
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [playVideo, url]);

  return (
    <div className="backdrop" aria-hidden="true">
      {show && b.kind === 'video' && (
        <video
          ref={videoRef}
          className="backdrop-media"
          key={url}
          src={url}
          autoPlay={playVideo}
          muted
          loop
          playsInline
          preload="metadata"
          style={{
            opacity: b.opacity / 100,
            filter: b.blur ? `blur(${b.blur}px)` : undefined,
            objectFit: b.fit,
          }}
        />
      )}
      {show && b.kind === 'image' && (
        <div
          className="backdrop-media backdrop-image"
          key={url}
          style={{
            backgroundImage: `url("${url}")`,
            opacity: b.opacity / 100,
            filter: b.blur ? `blur(${b.blur}px)` : undefined,
            backgroundSize: b.fit,
          }}
        />
      )}
      <div className="backdrop-scrim" style={{ opacity: show ? b.dim / 100 : 0 }} />
      {/* 顶部一层极淡的定向光：纯色背景不至于死平，又不破坏「纯色」的观感 */}
      <div className="backdrop-sheen" />
    </div>
  );
}
