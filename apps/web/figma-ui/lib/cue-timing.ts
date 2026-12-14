interface CueTime {
  seconds: number;
  endSeconds: number;
}

function findCueIndex(list: readonly CueTime[], time: number) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].seconds <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** Track media time, including the cue that ended between two player samples. */
export function createCueClock() {
  let previous: number | undefined;
  let held = -1;

  return (list: readonly CueTime[], time: number, playing: boolean | "resume", autoPause: boolean,
    rate: number, discontinuity = false) => {
    const from = previous;
    previous = time;
    const current = findCueIndex(list, time);
    // Native YouTube controls can jump without a seeking event. Allow for jitter in 250 ms ticks.
    if (discontinuity || from === undefined || time < from || time - from > 0.5 * rate + 0.15 || !autoPause) {
      held = -1;
      return { index: current, pause: false };
    }
    // Only explicit resume can consume another crossed end without a new time
    // sample. At the segment boundary play() would otherwise seek back to zero.
    const resumeHeld = playing === "resume" && held >= 0;
    if (resumeHeld || (playing === true && time > from)) {
      // The player may have passed several ends before pause took effect. Use
      // media samples for jump detection, but resume scanning after the held line.
      const first = held >= 0 ? held + 1 : Math.max(0, findCueIndex(list, from));
      for (let i = first; i <= current; i++) {
        if ((held >= 0 || from < list[i].endSeconds) && list[i].endSeconds <= time) {
          held = i;
          return { index: i, pause: true, holding: true };
        }
      }
    }
    if (held >= 0 && (!playing || time === from)) return { index: held, pause: false, holding: true };
    held = -1;
    return { index: current, pause: false };
  };
}
