import { useEffect } from "react";
import { rippleAtClick } from "@/components/liquid-glass/glass-gather";

export function ClickRipple() {
  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let stopGlass: (() => void) | null = null;
    let pending = 0;
    let lastGlass = -Infinity;
    let minInterval = navigator.hardwareConcurrency <= 4 ? 300 : 150;

    function stop() {
      cancelAnimationFrame(pending);
      stopGlass?.();
      stopGlass = null;
    }

    function ripple(event: MouseEvent) {
      if (reducedMotion.matches || event.detail === 0 || event.button !== 0) return;
      if (performance.now() - lastGlass < minInterval) return;
      stop();
      const { clientX: x, clientY: y } = event;
      pending = requestAnimationFrame(() => {
        if (document.hidden || reducedMotion.matches) return;
        const now = performance.now();
        try {
          stopGlass = rippleAtClick({ x, y });
          if (!stopGlass) return;
          // Space out expensive snapshots without changing the visual effect.
          if (Number.isFinite(lastGlass) && performance.now() - now > 16) minInterval = 300;
          lastGlass = now;
        } catch {
          // Skip the effect if the page cannot be captured.
          minInterval = 300;
        }
      });
    }

    document.addEventListener("click", ripple, true);
    reducedMotion.addEventListener("change", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      document.removeEventListener("click", ripple, true);
      reducedMotion.removeEventListener("change", stop);
      document.removeEventListener("visibilitychange", stop);
      stop();
    };
  }, []);

  return null;
}
