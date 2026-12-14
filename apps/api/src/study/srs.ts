import { ReviewRating } from '@prisma/client';

// Four-button SM-2 ported from HackKanji (src/lib/srs.ts): quality 1/3/4/5, one-minute relearning for Again.

export interface Schedule {
  ease: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  dueAt: Date;
  lastReviewedAt: Date | null;
}

const dayMs = 86_400_000;
const quality: Record<ReviewRating, number> = { AGAIN: 1, HARD: 3, GOOD: 4, EASY: 5 };

export function scheduleReview(previous: Schedule, rating: ReviewRating, now = new Date()): Schedule {
  const q = quality[rating];
  const ease = Math.max(1.3, previous.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  if (rating === ReviewRating.AGAIN) {
    return { ...previous, ease, intervalDays: 0, repetitions: 0, lapses: previous.lapses + 1,
      dueAt: new Date(now.getTime() + 60_000), lastReviewedAt: now };
  }
  let interval = previous.repetitions === 0 ? 1 : previous.repetitions === 1 ? 6
    : Math.round(previous.intervalDays * previous.ease);
  if (rating === ReviewRating.HARD) {
    interval = previous.repetitions === 0 ? 1
      : Math.max(previous.intervalDays + 1, Math.round(previous.intervalDays * 1.2));
  }
  if (rating === ReviewRating.EASY) interval = Math.max(4, Math.round(interval * 1.3));
  interval = Math.min(36_500, interval);
  return { ...previous, ease, repetitions: previous.repetitions + 1, intervalDays: interval,
    dueAt: new Date(now.getTime() + interval * dayMs), lastReviewedAt: now };
}

export type CardStatus = 'learning' | 'reviewing' | 'mastered';

// Shared with the SQL counters so the library and individual cards use the same thresholds.
export const statusRules = { reviewingRepetitions: 2, masteredRepetitions: 3, masteredDays: 21 } as const;

export function cardStatus(schedule: Pick<Schedule, 'intervalDays' | 'repetitions'>): CardStatus {
  if (schedule.intervalDays >= statusRules.masteredDays && schedule.repetitions >= statusRules.masteredRepetitions) return 'mastered';
  return schedule.repetitions >= statusRules.reviewingRepetitions ? 'reviewing' : 'learning';
}

/** Interval in days each rating would give, so the client can label the buttons. */
export function previewIntervals(schedule: Schedule): Record<ReviewRating, number> {
  return {
    AGAIN: 0,
    HARD: scheduleReview(schedule, ReviewRating.HARD).intervalDays,
    GOOD: scheduleReview(schedule, ReviewRating.GOOD).intervalDays,
    EASY: scheduleReview(schedule, ReviewRating.EASY).intervalDays,
  };
}
