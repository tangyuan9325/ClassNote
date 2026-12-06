// 设置导航用的小图标：统一 24 网格、1.7 线宽，跟界面里其它图标一致。
import React from 'react';

const P = (d) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

export const IconSliders = () => P(<>
  <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
  <circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" />
</>);

export const IconCpu = () => P(<>
  <rect x="7" y="7" width="10" height="10" rx="2" />
  <path d="M9.5 3v4M14.5 3v4M9.5 17v4M14.5 17v4M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4" />
</>);

export const IconMic = () => P(<>
  <rect x="9" y="3" width="6" height="11" rx="3" />
  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
</>);

export const IconCamera = () => P(<>
  <path d="M4 8h3l1.5-2h7L17 8h3v11H4z" />
  <circle cx="12" cy="13" r="3.2" />
</>);

export const IconBook = () => P(<>
  <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v16H6.5A2.5 2.5 0 0 0 4 21z" />
  <path d="M8 7h7M8 10.5h5" />
</>);

export const IconPlug = () => P(<>
  <path d="M9 3v5M15 3v5" />
  <path d="M6 8h12v3a6 6 0 0 1-12 0z" />
  <path d="M12 17v4" />
</>);

export const IconPalette = () => P(<>
  <path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.8 0-1.1-.9-1.7-.9-2.5 0-.8.7-1.4 1.6-1.4H17a4 4 0 0 0 4-4c0-4.6-4-8.3-9-8.3z" />
  <circle cx="8" cy="9" r=".9" fill="currentColor" stroke="none" />
  <circle cx="12" cy="7" r=".9" fill="currentColor" stroke="none" />
  <circle cx="16" cy="9.5" r=".9" fill="currentColor" stroke="none" />
</>);

export const IconShield = () => P(<>
  <path d="M12 3l7 3v6c0 4.6-3 7.6-7 9-4-1.4-7-4.4-7-9V6z" />
  <path d="M9.5 12l1.8 1.8L15 10" />
</>);

export const IconBell = () => P(<>
  <path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 1.5 5.5H4.5S6 13 6 9z" />
  <path d="M10 19a2 2 0 0 0 4 0" />
</>);

export const IconBot = () => P(<>
  <rect x="4" y="7" width="16" height="12" rx="3" />
  <path d="M12 3v4M9 13h.01M15 13h.01M9.5 16.5h5" />
</>);

export const IconInfo = () => P(<>
  <circle cx="12" cy="12" r="9" />
  <path d="M12 11v6M12 7.5h.01" />
</>);

export const IconGear = () => P(<>
  <circle cx="12" cy="12" r="3.2" />
  <path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l1.8-1.3-1.8-3.1-2.1.9a7.6 7.6 0 0 0-2.6-1.5L14.4 3h-3.6l-.3 2.5a7.6 7.6 0 0 0-2.6 1.5l-2.1-.9-1.8 3.1L5.8 10a7.6 7.6 0 0 0 0 3l-1.8 1.3 1.8 3.1 2.1-.9c.8.7 1.6 1.2 2.6 1.5l.3 2.5h3.6l.3-2.5c1-.3 1.8-.8 2.6-1.5l2.1.9 1.8-3.1z" />
</>);
