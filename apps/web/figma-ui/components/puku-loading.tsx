import { PukuEyes } from "./kotoba-visuals";

export function PukuLoading({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div role="status" className={`puku-loading${fullScreen ? " puku-loading-full" : ""}`}>
      <div className="puku-loading-stage" aria-hidden="true">
        <span className="puku-avatar">
          <PukuEyes scale={1.5} />
          <PukuEyes mood="wink" scale={1.5} />
        </span>
        <svg viewBox="0 0 144 96" fill="var(--brand-primary)" width="144" height="96">
          <path d="M126 5Q127 16 137 17Q127 18 126 29Q125 18 115 17Q125 16 126 5Z" />
          <path d="M16 47Q17 55 24 56Q17 57 16 65Q15 57 8 56Q15 55 16 47Z" />
        </svg>
      </div>
      Đang tải…
    </div>
  );
}
