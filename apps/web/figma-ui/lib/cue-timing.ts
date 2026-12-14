interface CueTime {
  seconds: number;
  endSeconds: number;
}

interface CueSample {
  index: number;
  pause: boolean;
  holding?: boolean;
  /** Earlier rows still active alongside (or outlasting) the last started row. */
  overlapping?: number[];
}

function upperBound(length: number, time: number, at: (index: number) => number) {
  let lo = 0;
  let hi = length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (at(mid) <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Track media time, including the cue that ended between two player samples. */
export function createCueClock() {
  let previous: number | undefined;
  let held = -1;
  let source: readonly CueTime[] | undefined;
  let byEnd: number[] = [];
  let maxEnd: number[] = [];

  return (list: readonly CueTime[], time: number, playing: boolean | "resume", autoPause: boolean,
    rate: number, discontinuity = false): CueSample => {
    if (source !== list) {
      source = list;
      previous = undefined;
      // The immutable transcript is sorted by start, but overlapping speakers may
      // finish in another order. Keep the original indices for seek and bookmarks.
      byEnd = list.map((_, i) => i).sort((a, b) => list[a].endSeconds - list[b].endSeconds);
      maxEnd = [];
      for (const item of list) maxEnd.push(Math.max(maxEnd.at(-1) ?? 0, item.endSeconds));
    }
    const from = previous;
    previous = time;
    // Native YouTube controls can jump without a seeking event.
    if (discontinuity || from === undefined || time < from || time - from > 0.5 * rate + 0.15 || !autoPause) {
      held = -1;
    } else {
      // Drain crossed ends once, in chronological order, even if the player
      // reached the segment boundary before it could stop on the first line.
      if ((playing === "resume" && held >= 0) || (playing === true && time > from)) {
        const next = held >= 0 ? held + 1 : upperBound(byEnd.length, from, i => list[byEnd[i]].endSeconds);
        if (next < byEnd.length && list[byEnd[next]].endSeconds <= time) {
          held = next;
          return { index: byEnd[next], pause: true, holding: true };
        }
      }
      if (held >= 0 && (!playing || time === from)) return { index: byEnd[held], pause: false, holding: true };
      held = -1;
    }

    const index = upperBound(list.length, time, i => list[i].seconds) - 1;
    const result: CueSample = { index, pause: false };
    // Stop once no earlier interval can still cover this sample. The ordinary
    // non-overlap case needs only a single prefix check after binary search.
    for (let i = index - 1; i >= 0 && maxEnd[i] > time; i--) {
      if (list[i].endSeconds > time) (result.overlapping ??= []).push(i);
    }
    result.overlapping?.reverse();
    return result;
  };
}

/** Use the same half-open intervals for the subtitle, transcript and sync panel.
 * A line explicitly held for practice is shown alone. */
export function visibleCueRows(list: readonly CueTime[], time: number, sample: CueSample): number[] {
  const cue = list[sample.index];
  const earlier = sample.overlapping ?? [];
  return cue && (sample.holding || time < cue.endSeconds) ? [...earlier, sample.index] : earlier;
}
