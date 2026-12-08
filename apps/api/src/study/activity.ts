import type { Prisma } from '@prisma/client';

// Calendar days follow the learners' time zone, not the server's, so a streak does not break at 07:00 in Vietnam.
const timeZone = process.env.STUDY_TIME_ZONE || 'Asia/Ho_Chi_Minh';
const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });

/** YYYY-MM-DD of `date` in the study time zone. */
export function studyDay(date = new Date()): string {
  return formatter.format(date);
}

/** Shift a YYYY-MM-DD day by whole days. */
export function addDays(day: string, days: number): string {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export type ActivityKind = 'reviews' | 'exams' | 'watch';

/** Count one activity for today; atomic under concurrent requests. */
export async function recordActivity(tx: Prisma.TransactionClient, accountId: string, kind: ActivityKind) {
  const day = studyDay();
  const [reviews, exams, watch] = [kind === 'reviews' ? 1 : 0, kind === 'exams' ? 1 : 0, kind === 'watch' ? 1 : 0];
  await tx.$executeRaw`
    INSERT INTO study_days (account_id, day, reviews, exams, watch, updated_at)
    VALUES (${accountId}::uuid, ${day}::date, ${reviews}, ${exams}, ${watch}, now())
    ON CONFLICT (account_id, day) DO UPDATE SET
      reviews = study_days.reviews + EXCLUDED.reviews,
      exams = study_days.exams + EXCLUDED.exams,
      watch = study_days.watch + EXCLUDED.watch,
      updated_at = now()`;
}

/** Current and longest run of consecutive active days; the current run may end yesterday. */
export function streaks(activeDays: string[], today = studyDay()) {
  const days = new Set(activeDays);
  let current = 0;
  let cursor = days.has(today) ? today : addDays(today, -1);
  while (days.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }
  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of [...days].sort()) {
    run = previous !== null && addDays(previous, 1) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  return { current, longest };
}
