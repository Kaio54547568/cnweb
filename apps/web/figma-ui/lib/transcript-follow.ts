// Programmatic scroll events are not evidence of user intent. Only input
// starts a reading hold; scroll events extend it through momentum scrolling.
export function followTranscript(box: HTMLElement, list: HTMLElement) {
  let row: HTMLElement | undefined;
  let playing = false;
  let manual = false;
  let timer: number | undefined;
  let moving = false;
  let initial = true;

  function reveal(target = row, animate = false) {
    if (manual || !target || !box.clientHeight) return;
    const height = box.clientHeight;
    const size = target.offsetHeight;
    const y = target.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientTop;
    // A visible line need not jump to the middle. Leave a little breathing room
    // at both edges and align oversized dialogue at the top so reading can start.
    const inset = Math.max(0, Math.min(32, height / 10, (height - size) / 2));
    if (y >= inset - 1 && y + size <= height - inset + 1) return;
    const delta = y - Math.max(0, (height - size) / 2);
    const top = Math.max(0, Math.min(box.scrollHeight - height, box.scrollTop + delta));
    const distance = Math.abs(top - box.scrollTop);
    if (distance < 1) return;
    moving = animate && distance < height && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ top, behavior: moving ? "smooth" : "instant" });
  }

  function settle() {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = undefined;
      moving = false;
      // Reading a paused frame or browsing through a silent intro is not a
      // request to snap back to the last subtitle after a fixed timeout.
      if (manual && (!playing || !row)) return;
      manual = false;
      reveal();
    }, manual ? 3000 : 120);
  }

  function pause() {
    if (moving) {
      moving = false;
      box.scrollTo({ top: box.scrollTop, behavior: "instant" });
    }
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
  const observer = new ResizeObserver(() => {
    if (!manual) settle();
  });
  observer.observe(box);
  observer.observe(list);

  return {
    show(next: HTMLElement | undefined, isPlaying = true, gapContext?: HTMLElement) {
      row = next;
      playing = isPlaying;
      if (playing && row && timer === undefined) manual = false;
      // On reopening the panel during a gap, restore context just once. Never
      // keep following an expired line as the user reads ahead.
      reveal(row ?? (initial ? gapContext : undefined), !initial);
      initial = false;
    },
    resume() {
      if (!manual) return;
      manual = false;
      // A deliberate seek overrides manual browsing. Wait for show() to supply
      // the new row; the delayed check also covers replaying the same line.
      settle();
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
