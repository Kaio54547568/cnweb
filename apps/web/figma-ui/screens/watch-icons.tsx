import React from "react";

/* Bộ icon SVG của tool transcript-video (apps/transcript/frontend/js/common.js), giữ nguyên nét vẽ. */
type IconProps = React.SVGProps<SVGSVGElement>;
const stroke = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, "aria-hidden": true } as const;

export const TvIcons = {
  Play: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}>
      <path d="M8 5v14l11-7z" />
    </svg>
  ),
  Heart: (p: IconProps) => (
    <svg {...stroke} {...p}>
      <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.8 4.5c2.1 0 3.5 1.1 5.2 3 1.7-1.9 3.1-3 5.2-3 3.8 0 5.9 3.9 4.4 7.3C19.5 16.4 12 21 12 21z" />
    </svg>
  ),
  Mode: (p: IconProps) => (
    <svg {...stroke} {...p}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M10 9.5v5l4-2.5z" fill="currentColor" />
    </svg>
  ),
  Sub: (p: IconProps) => (
    <svg {...stroke} {...p}>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M7 14h4M13 14h4M7 11h10" />
    </svg>
  ),
  Panel: (p: IconProps) => (
    <svg {...stroke} {...p}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M14 4v16" />
    </svg>
  ),
  Gear: (p: IconProps) => (
    <svg {...stroke} {...p}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  ),
  Help: (p: IconProps) => (
    <svg {...stroke} {...p}>
      <circle cx="12" cy="12" r="10" />
      <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" />
      <circle cx="12" cy="17" r=".6" fill="currentColor" />
    </svg>
  ),
  Full: (p: IconProps) => (
    <svg {...stroke} {...p}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </svg>
  ),
  Info: (p: IconProps) => (
    <svg {...stroke} {...p}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-5" />
      <circle cx="12" cy="8" r=".6" fill="currentColor" />
    </svg>
  ),
  Book: (p: IconProps) => (
    <svg {...stroke} {...p}>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z" />
      <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
    </svg>
  ),
};
