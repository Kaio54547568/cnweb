// Only wheel, touch, scrollbar or keyboard input suspends follow. The browser
// also emits scroll events for our own animations and off-screen row reflow.
export function followTranscript(box: HTMLElement, list: HTMLElement) {
  let row: HTMLElement | undefined;
  let manual = false;
  let timer: number | undefined;

  function center(animate = false) {
    if (manual || !row || !box.clientHeight) return;
    const delta = row.getBoundingClientRect().top - box.getBoundingClientRect().top
      - box.clientTop + (row.offsetHeight - box.clientHeight) / 2;
    const top = Math.max(0, Math.min(box.scrollHeight - box.clientHeight, box.scrollTop + delta));
    const distance = Math.abs(top - box.scrollTop);
    if (distance < 1) return;
    // Animate adjacent lines, not a seek across hundreds of unmeasured rows.
    const smooth = animate && distance < box.clientHeight &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ top, behavior: smooth ? "smooth" : "instant" });
  }

  function settle() {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      manual = false;
      center();
    }, manual ? 3000 : 120);
  }

  function pause() {
    manual = true;
    settle();
  }

  function onPointer(event: PointerEvent) {
    if (event.target === box) pause(); // scrollbar, not a play/lookup button
  }

  function onKey(event: KeyboardEvent) {
    if (["PageUp", "PageDown", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) pause();
  }

  box.addEventListener("wheel", pause, { passive: true });
  box.addEventListener("touchmove", pause, { passive: true });
  box.addEventListener("pointerdown", onPointer);
  box.addEventListener("keydown", onKey);
  box.addEventListener("scroll", settle);
  // A skipped row may acquire its real height only after it enters the viewport.
  // Recheck after layout settles, even if playback is paused on the same line.
  const observer = new ResizeObserver(() => {
    if (!manual) settle();
  });
  observer.observe(box);
  observer.observe(list);

  return {
    show(next: HTMLElement | undefined) {
      row = next;
      center(true);
    },
    dispose() {
      observer.disconnect();
      window.clearTimeout(timer);
      box.removeEventListener("wheel", pause);
      box.removeEventListener("touchmove", pause);
      box.removeEventListener("pointerdown", onPointer);
      box.removeEventListener("keydown", onKey);
      box.removeEventListener("scroll", settle);
    },
  };
}
