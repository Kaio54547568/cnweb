import type { CSSProperties, HTMLAttributes } from "react";

export interface GlassPanelProps extends Omit<HTMLAttributes<HTMLDivElement>, "style"> {
  /** Bề mặt kính: `surface` cho thẻ nội dung, `elevated` cho thẻ nổi bật, `chrome` cho thanh bên/tiêu đề. */
  variant?: "surface" | "elevated" | "chrome";
  display?: "flex" | "block" | "grid";
  radius?: number;
  style?: CSSProperties;
}

export function GlassPanel({
  variant = "surface",
  display,
  radius = 16,
  className = "",
  style,
  children,
  ...rest
}: GlassPanelProps) {
  const tone = variant === "surface" ? "" : `kotoba-glass-${variant}`;
  const resolvedDisplay =
    display ??
    (/(^|\s)grid(\s|$)/.test(className)
      ? "grid"
      : /(^|\s)(?:flex|flex-col|flex-row)(\s|$)/.test(className)
        ? "flex"
        : "block");

  return (
    <div
      className={`kotoba-glass ${tone} ${className}`}
      style={{ display: resolvedDisplay, borderRadius: radius, ...style }}
      {...rest}
    >
      {children}
    </div>
  );
}
