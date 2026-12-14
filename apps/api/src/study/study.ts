import {
  Body, Controller, Delete, Get, Header, Headers, HttpCode, Injectable, Module, NotFoundException, Param,
  ParseUUIDPipe, Patch, Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma, ReviewRating } from '@prisma/client';
import { Database, DatabaseModule } from '../database';
import { ApiProblem } from '../http';
import { Identity, IdentityModule } from '../identity/identity';
import { addDays, recordActivity, streaks, studyDay } from './activity';
import { practiceExams, starterDecks, type ExamSection, type PracticeExam } from './content';
import { cardStatus, previewIntervals, scheduleReview, statusRules } from './srs';

const maxDecks = 100;
const maxCardsPerDeck = 2000;
const maxDueBatch = 100;
const heatmapDays = 91;
const passPercent = 60;
const sections: ExamSection[] = ['vocabulary', 'grammar', 'reading'];

const deckFields = { id: true, name: true, description: true, sourceId: true, createdAt: true } as const;
const cardFields = {
  id: true, version: true, deckId: true, entryId: true, word: true, reading: true, meaning: true, ease: true,
  intervalDays: true, repetitions: true, lapses: true, dueAt: true, lastReviewedAt: true, createdAt: true,
} as const;
type CardRow = Prisma.ReviewCardGetPayload<{ select: typeof cardFields }>;

function cardView(card: CardRow) {
  const { ease: _ease, ...view } = card;
  return { ...view, status: cardStatus(card), intervals: previewIntervals(card) };
}

function objectBody(body: unknown, code: string): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiProblem(400, code, 'Supply a JSON object');
  return body as Record<string, unknown>;
}

function text(value: unknown, field: string, max: number, required: boolean, code: string): string {
  const trimmed = typeof value === 'string' ? value.trim() : value;
  if (trimmed === undefined && !required) return '';
  if (typeof trimmed !== 'string' || (required && !trimmed) || [...trimmed].length > max || /\0/.test(trimmed)) {
    throw new ApiProblem(400, code, `Use ${field} of ${required ? 1 : 0} to ${max} characters`);
  }
  return trimmed;
}

function deckInput(body: unknown) {
  const input = objectBody(body, 'INVALID_DECK');
  if (Object.keys(input).some((key) => key !== 'name' && key !== 'description')) {
    throw new ApiProblem(400, 'INVALID_DECK', 'Supply name and description');
  }
  return { name: text(input.name, 'a name', 80, true, 'INVALID_DECK'),
    description: text(input.description, 'a description', 300, false, 'INVALID_DECK') };
}

function cardInput(body: unknown) {
  const input = objectBody(body, 'INVALID_CARD');
  if (Object.keys(input).some((key) => !['word', 'reading', 'meaning'].includes(key))) {
    throw new ApiProblem(400, 'INVALID_CARD', 'Supply word, reading and meaning');
  }
  return { word: text(input.word, 'a word', 200, true, 'INVALID_CARD'),
    reading: text(input.reading, 'a reading', 200, true, 'INVALID_CARD'),
    meaning: text(input.meaning, 'a meaning', 500, true, 'INVALID_CARD') };
}

function reviewInput(body: unknown) {
  const { rating, reviewId, cardVersion } = objectBody(body, 'INVALID_RATING');
  if (typeof rating !== 'string' || !(Object.values(ReviewRating) as string[]).includes(rating)) {
    throw new ApiProblem(400, 'INVALID_RATING', 'Use AGAIN, HARD, GOOD or EASY');
  }
  if (typeof reviewId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reviewId)
    || typeof cardVersion !== 'number' || !Number.isInteger(cardVersion) || cardVersion < 0 || cardVersion > 2147483647) {
    throw new ApiProblem(400, 'INVALID_REVIEW', 'Supply a UUID v4 reviewId and a non-negative cardVersion');
  }
  return { rating: rating as ReviewRating, reviewId, cardVersion };
}

function findExam(id: string): PracticeExam {
  const exam = practiceExams.find((item) => item.id === id);
  if (!exam) throw new NotFoundException();
  return exam;
}

function attemptInput(exam: PracticeExam, body: unknown) {
  const input = objectBody(body, 'INVALID_ATTEMPT');
  const { answers, durationSeconds, timedOut } = input;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    throw new ApiProblem(400, 'INVALID_ATTEMPT', 'Supply answers by question ID');
  }
  const clean: Record<string, number> = {};
  for (const [id, choice] of Object.entries(answers)) {
    const question = exam.questions.find((item) => item.id === id);
    if (!question || !Number.isInteger(choice) || (choice as number) < 0 || (choice as number) >= question.options.length) {
      throw new ApiProblem(400, 'INVALID_ATTEMPT', 'Answer each question with one of its option indexes');
    }
    clean[id] = choice as number;
  }
  // A late submission is accepted but never counted beyond the time limit plus a small network allowance.
  if (!Number.isInteger(durationSeconds) || (durationSeconds as number) < 0 ||
      (durationSeconds as number) > exam.durationSeconds + 120) {
    throw new ApiProblem(400, 'INVALID_ATTEMPT', 'Use a duration in whole seconds within the time limit');
  }
  if (timedOut !== undefined && typeof timedOut !== 'boolean') {
    throw new ApiProblem(400, 'INVALID_ATTEMPT', 'Use a boolean for timedOut');
  }
  return { answers: clean, durationSeconds: Math.min(durationSeconds as number, exam.durationSeconds),
    timedOut: timedOut === true };
}

function emptySectionScores() {
  return Object.fromEntries(sections.map((section) => [section, { correct: 0, total: 0 }])) as
    Record<ExamSection, { correct: number; total: number }>;
}

function score(exam: PracticeExam, answers: Record<string, number>) {
  const bySection = emptySectionScores();
  let correct = 0;
  for (const question of exam.questions) {
    bySection[question.section].total += 1;
    if (answers[question.id] === question.correct) {
      correct += 1;
      bySection[question.section].correct += 1;
    }
  }
  const total = exam.questions.length;
  return { correct, total, percent: total ? Math.round(correct / total * 100) : 0, sections: bySection };
}

const attemptFields = {
  id: true, examId: true, answers: true, correct: true, total: true, durationSeconds: true, timedOut: true,
  completedAt: true,
} as const;
type AttemptRow = Prisma.ExamAttemptGetPayload<{ select: typeof attemptFields }>;

function attemptSummary(row: AttemptRow) {
  const exam = practiceExams.find((item) => item.id === row.examId);
  return { id: row.id, examId: row.examId, level: exam?.level ?? null, correct: row.correct, total: row.total,
    percent: row.total ? Math.round(row.correct / row.total * 100) : 0, durationSeconds: row.durationSeconds,
    timedOut: row.timedOut, completedAt: row.completedAt };
}

function attemptResult(row: AttemptRow) {
  const exam = findExam(row.examId);
  const answers = (row.answers ?? {}) as Record<string, number>;
  const result = score(exam, answers);
  return { ...attemptSummary(row), passed: result.percent >= passPercent, sections: result.sections,
    review: exam.questions.map(({ id, section, prompt, options, correct, explanation }) => ({
      id, section, prompt, options, correct, explanation, answer: answers[id] ?? null })) };
}

function entryMeaning(entry: { glosses: Prisma.JsonValue; vietnamese: { meaningVi: string } | null }): string {
  if (entry.vietnamese) return entry.vietnamese.meaningVi.slice(0, 500);
  const glosses = Array.isArray(entry.glosses) ? entry.glosses : [];
  return glosses.map((gloss) => (gloss as { text?: unknown }).text).filter((value) => typeof value === 'string')
    .slice(0, 3).join('; ').slice(0, 500);
}

function bookmarkImportInput(body: unknown): string[] | undefined {
  if (body === undefined || body === null) return undefined;
  const input = objectBody(body, 'INVALID_BOOKMARK_IMPORT');
  const keys = Object.keys(input);
  if (!keys.length) return undefined;
  if (keys.some((key) => key !== 'entryIds')) {
    throw new ApiProblem(400, 'INVALID_BOOKMARK_IMPORT', 'Supply entryIds');
  }
  if (input.entryIds === undefined) return undefined;
  if (!Array.isArray(input.entryIds) || input.entryIds.length > maxCardsPerDeck) {
    throw new ApiProblem(400, 'INVALID_BOOKMARK_IMPORT', `Supply up to ${maxCardsPerDeck} entryIds`);
  }
  const ids: string[] = [];
  for (const item of input.entryIds) {
    ids.push(text(item, 'an entryId', 80, true, 'INVALID_BOOKMARK_IMPORT'));
  }
  return [...new Set(ids)];
}

@Injectable()
export class Study {
  constructor(private readonly db: Database, private readonly identity: Identity) {}

  private async ownedDeck(tx: Prisma.TransactionClient, accountId: string, deckId: string) {
    const deck = await tx.deck.findFirst({ where: { id: deckId, accountId }, select: { id: true } });
    if (!deck) throw new NotFoundException();
    return deck;
  }

  private async ensureRoom(tx: Prisma.TransactionClient, deckId: string, adding: number) {
    if (await tx.reviewCard.count({ where: { deckId } }) + adding > maxCardsPerDeck) {
      throw new ApiProblem(422, 'DECK_FULL', `A deck holds at most ${maxCardsPerDeck} cards`);
    }
  }

  private async ensureDeckRoom(tx: Prisma.TransactionClient, accountId: string) {
    if (await tx.deck.count({ where: { accountId } }) >= maxDecks) {
      throw new ApiProblem(422, 'TOO_MANY_DECKS', `Keep at most ${maxDecks} decks`);
    }
  }

  private async cardCounts(accountId: string) {
    // Return at most one row per deck, not one per card. Counts fit in int (2,000 cards/deck).
    const rows = await this.db.$queryRaw<{
      deckId: string; cards: number; due: number; learning: number; mastered: number;
    }[]>`
      SELECT deck_id AS "deckId", count(*)::int AS cards,
        (count(*) FILTER (WHERE due_at <= ${new Date()}))::int AS due,
        (count(*) FILTER (WHERE repetitions < ${statusRules.reviewingRepetitions}))::int AS learning,
        (count(*) FILTER (WHERE repetitions >= ${statusRules.masteredRepetitions}
          AND interval_days >= ${statusRules.masteredDays}))::int AS mastered
      FROM review_cards WHERE account_id = ${accountId}::uuid GROUP BY deck_id
    `;
    const totals = { cards: 0, due: 0, learning: 0, reviewing: 0, mastered: 0 };
    for (const row of rows) {
      totals.cards += row.cards;
      totals.due += row.due;
      totals.learning += row.learning;
      totals.mastered += row.mastered;
      totals.reviewing += row.cards - row.learning - row.mastered;
    }
    return { totals, byDeck: new Map(rows.map((row) => [row.deckId, row])) };
  }

  async decks(accountId: string) {
    const [decks, counts, ratings] = await Promise.all([
      this.db.deck.findMany({ where: { accountId }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: deckFields }),
      this.cardCounts(accountId),
      this.db.reviewLog.groupBy({ by: ['rating'], where: { accountId }, _count: { _all: true } }),
    ]);
    const reviews = ratings.reduce((sum, row) => sum + row._count._all, 0);
    const again = ratings.find((row) => row.rating === ReviewRating.AGAIN)?._count._all ?? 0;
    return {
      decks: decks.map((deck) => {
        const countsForDeck = counts.byDeck.get(deck.id);
        return { ...deck, cardCount: countsForDeck?.cards ?? 0, dueCount: countsForDeck?.due ?? 0 };
      }),
      stats: { ...counts.totals, reviews, accuracy: reviews ? Math.round((reviews - again) / reviews * 100) : 0 },
    };
  }

  starterDecks() {
    return { decks: starterDecks.map(({ words, ...deck }) => ({ ...deck, words })) };
  }

  async createDeck(accountId: string, body: unknown) {
    const data = deckInput(body);
    return this.db.$transaction(async (tx) => {
      await this.identity.lockActive(tx, accountId);
      await this.ensureDeckRoom(tx, accountId);
      return tx.deck.create({ data: { ...data, accountId }, select: deckFields });
    });
  }

  async importStarter(accountId: string, sourceId: string) {
    const source = starterDecks.find((deck) => deck.id === sourceId);
    if (!source) throw new NotFoundException();
    return this.db.$transaction(async (tx) => {
      await this.identity.lockActive(tx, accountId);
      // The account row lock serialises imports, so the lookup below cannot race a second import.
      const existing = await tx.deck.findFirst({ where: { accountId, sourceId }, select: deckFields });
      if (existing) return existing;
      await this.ensureDeckRoom(tx, accountId);
      const deck = await tx.deck.create({
        data: { accountId, sourceId, name: source.title, description: source.description }, select: deckFields });
      await tx.reviewCard.createMany({ data: source.words.map((word) => ({ ...word, accountId, deckId: deck.id })) });
      return deck;
    });
  }

  async deck(accountId: string, deckId: string) {
    const deck = await this.db.deck.findFirst({ where: { id: deckId, accountId }, select: {
      ...deckFields, cards: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: cardFields } } });
    if (!deck) throw new NotFoundException();
    const { cards, ...rest } = deck;
    return { ...rest, cards: cards.map(cardView) };
  }

  async updateDeck(accountId: string, deckId: string, body: unknown) {
    const data = deckInput(body);
    return this.db.$transaction(async (tx) => {
      await this.identity.lockActive(tx, accountId);
      await this.ownedDeck(tx, accountId, deckId);
      return tx.deck.update({ where: { id: deckId }, data, select: deckFields });
    });
  }

  async removeDeck(accountId: string, deckId: string) {
    const { count } = await this.db.deck.deleteMany({ where: { id: deckId, accountId } });
    if (!count) throw new NotFoundException();
  }

  async addCard(accountId: string, deckId: string, body: unknown) {
    const data = cardInput(body);
    return this.db.$transaction(async (tx) => {
      await this.identity.lockActive(tx, accountId);
      await this.ownedDeck(tx, accountId, deckId);
      await this.ensureRoom(tx, deckId, 1);
      return cardView(await tx.reviewCard.create({ data: { ...data, accountId, deckId }, select: cardFields }));
    });
  }

  /** Copy saved dictionary words from the notebook into the deck, skipping words already there. */
  async importBookmarks(accountId: string, deckId: string, body?: unknown) {
    const entryIds = bookmarkImportInput(body);
    return this.db.$transaction(async (tx) => {
      await this.identity.lockActive(tx, accountId);
      await this.ownedDeck(tx, accountId, deckId);
      if (entryIds && entryIds.length === 0) return { added: 0 };
      const saved = await tx.bookmark.findMany({
        where: {
          accountId,
          entryId: entryIds ? { in: entryIds } : { not: null },
          entry: { is: { reviewCards: { none: { deckId } } } },
        },
        orderBy: { createdAt: 'asc' }, take: maxCardsPerDeck,
        select: { entry: { select: { id: true, headword: true, readings: true, glosses: true,
          vietnamese: { select: { meaningVi: true } } } } },
      });
      const cards = saved.flatMap(({ entry }) => {
        if (!entry) return [];
        const meaning = entryMeaning(entry);
        return meaning ? [{ accountId, deckId, entryId: entry.id, word: entry.headword.slice(0, 200),
          reading: (entry.readings[0] ?? entry.headword).slice(0, 200), meaning }] : [];
      });
      await this.ensureRoom(tx, deckId, cards.length);
      const { count } = await tx.reviewCard.createMany({ data: cards, skipDuplicates: true });
      return { added: count };
    });
  }

  async updateCard(accountId: string, cardId: string, body: unknown) {
    const data = cardInput(body);
    return this.db.$transaction(async (tx) => {
      await this.identity.lockActive(tx, accountId);
      const { count } = await tx.reviewCard.updateMany({ where: { id: cardId, accountId },
        data: { ...data, version: { increment: 1 } } });
      if (!count) throw new NotFoundException();
      return cardView(await tx.reviewCard.findUniqueOrThrow({ where: { id: cardId }, select: cardFields }));
    });
  }

  async removeCard(accountId: string, cardId: string) {
    const { count } = await this.db.reviewCard.deleteMany({ where: { id: cardId, accountId } });
    if (!count) throw new NotFoundException();
  }

  async due(accountId: string, deckId?: string) {
    const where = { accountId, dueAt: { lte: new Date() }, ...(deckId && { deckId }) };
    const [deck, cards, total] = await Promise.all([
      deckId ? this.db.deck.findFirst({ where: { id: deckId, accountId }, select: { id: true } }) : Promise.resolve({ id: '' }),
      this.db.reviewCard.findMany({ where, orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], take: maxDueBatch,
        select: cardFields }),
      this.db.reviewCard.count({ where }),
    ]);
    if (deckId && !deck) throw new NotFoundException();
    return { cards: cards.map(cardView), total };
  }

  async review(accountId: string, cardId: string, body: unknown) {
    const { rating, reviewId, cardVersion } = reviewInput(body);
    return this.db.$transaction(async (tx) => {
      // Serialize retries for this account, including requests arriving before the first commit.
      await this.identity.lockActive(tx, accountId);
      const card = await tx.reviewCard.findFirst({ where: { id: cardId, accountId }, select: cardFields });
      if (!card) throw new NotFoundException();
      const previous = await tx.reviewLog.findUnique({
        where: { accountId_reviewId: { accountId, reviewId } },
        select: { cardId: true, cardVersion: true, rating: true },
      });
      if (previous) {
        if (previous.cardId !== card.id || previous.rating !== rating || previous.cardVersion !== cardVersion) {
          throw new ApiProblem(409, 'REVIEW_ID_CONFLICT', 'Review ID already used for another request');
        }
        return cardView(card);
      }
      if (card.version !== cardVersion) {
        throw new ApiProblem(409, 'STALE_CARD', 'Reload the card before reviewing it');
      }
      const { ease, intervalDays, repetitions, lapses, dueAt, lastReviewedAt } = scheduleReview(card, rating);
      const updated = await tx.reviewCard.update({ where: { id: cardId, accountId, version: cardVersion },
        data: { ease, intervalDays, repetitions, lapses, dueAt, lastReviewedAt, version: { increment: 1 } },
        select: cardFields });
      await tx.reviewLog.create({ data: { accountId, cardId, rating, reviewId, cardVersion } });
      await recordActivity(tx, accountId, 'reviews');
      return cardView(updated);
    });
  }

  async exams(accountId: string) {
    const rows = await this.db.examAttempt.findMany({ where: { accountId },
      orderBy: [{ completedAt: 'desc' }, { id: 'asc' }], select: attemptFields });
    const attempts = rows.filter((row) => practiceExams.some((exam) => exam.id === row.examId)).map(attemptSummary);
    const bySection = emptySectionScores();
    for (const row of rows) {
      const exam = practiceExams.find((item) => item.id === row.examId);
      if (!exam) continue;
      const parts = score(exam, (row.answers ?? {}) as Record<string, number>).sections;
      for (const section of sections) {
        bySection[section].correct += parts[section].correct;
        bySection[section].total += parts[section].total;
      }
    }
    const weak = sections.map((section) => {
      const { correct, total } = bySection[section];
      return { section, correct, total, percent: total ? Math.round(correct / total * 100) : 0 };
    }).filter((part) => part.total > 0 && part.percent < 80).sort((a, b) => a.percent - b.percent);
    const percents = attempts.map((attempt) => attempt.percent);
    return {
      exams: practiceExams.map((exam) => {
        const mine = attempts.filter((attempt) => attempt.examId === exam.id);
        return { id: exam.id, level: exam.level, durationSeconds: exam.durationSeconds,
          questionCount: exam.questions.length, attempts: mine.length,
          best: mine.length ? Math.max(...mine.map((attempt) => attempt.percent)) : null };
      }),
      attempts: attempts.slice(0, 50),
      stats: { taken: attempts.length, passed: percents.filter((value) => value >= passPercent).length,
        average: percents.length ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length) : 0,
        best: percents.length ? Math.max(...percents) : 0, latest: percents[0] ?? null, weakSections: weak },
    };
  }

  exam(examId: string) {
    const { questions, ...exam } = findExam(examId);
    return { ...exam, passPercent,
      questions: questions.map(({ id, section, prompt, options }) => ({ id, section, prompt, options })) };
  }

  async submitAttempt(accountId: string, examId: string, body: unknown) {
    const exam = findExam(examId);
    const input = attemptInput(exam, body);
    const result = score(exam, input.answers);
    return this.db.$transaction(async (tx) => {
      await this.identity.lockActive(tx, accountId);
      const row = await tx.examAttempt.create({ data: { accountId, examId, ...input, correct: result.correct,
        total: result.total }, select: attemptFields });
      await recordActivity(tx, accountId, 'exams');
      return attemptResult(row);
    });
  }

  async attempt(accountId: string, attemptId: string) {
    const row = await this.db.examAttempt.findFirst({ where: { id: attemptId, accountId }, select: attemptFields });
    if (!row) throw new NotFoundException();
    return attemptResult(row);
  }

  async dashboard(accountId: string) {
    const today = studyDay();
    const now = new Date();
    const yearFrom = addDays(today, -365);
    const [days, [agg]] = await Promise.all([
      this.db.studyDay.findMany({ where: { accountId, day: { lte: new Date(today + 'T00:00:00Z') } },
        orderBy: { day: 'asc' }, select: { day: true, reviews: true, exams: true, watch: true } }),
      // Single round-trip for all scalar dashboard aggregates.
      this.db.$queryRaw<{
        cards: number; due: number; mastered: number; reviews: number;
        exams: number; averageScore: number; savedWords: number; savedCues: number;
      }[]>`
        SELECT
          (SELECT count(*)::int FROM review_cards WHERE account_id = ${accountId}::uuid) AS cards,
          (SELECT count(*)::int FROM review_cards WHERE account_id = ${accountId}::uuid AND due_at <= ${now}) AS due,
          (SELECT count(*)::int FROM review_cards WHERE account_id = ${accountId}::uuid
            AND repetitions >= ${statusRules.masteredRepetitions}
            AND interval_days >= ${statusRules.masteredDays}) AS mastered,
          (SELECT count(*)::int FROM review_logs WHERE account_id = ${accountId}::uuid) AS reviews,
          (SELECT count(*)::int FROM exam_attempts WHERE account_id = ${accountId}::uuid) AS exams,
          (SELECT coalesce(round(avg(CASE WHEN total = 0 THEN 0 ELSE correct::numeric * 100 / total END)), 0)::int
            FROM exam_attempts WHERE account_id = ${accountId}::uuid) AS "averageScore",
          (SELECT count(*)::int FROM bookmarks WHERE account_id = ${accountId}::uuid AND entry_id IS NOT NULL) AS "savedWords",
          (SELECT count(*)::int FROM bookmarks WHERE account_id = ${accountId}::uuid AND cue_id IS NOT NULL) AS "savedCues"
      `,
    ]);
    const activity = days.map((row) => ({ day: row.day.toISOString().slice(0, 10), reviews: row.reviews,
      exams: row.exams, watch: row.watch }));
    const activeDays = activity.filter((row) => row.reviews + row.exams + row.watch > 0).map((row) => row.day);
    const heatFrom = addDays(today, -(heatmapDays - 1));
    const totals = agg ?? {
      cards: 0, due: 0, mastered: 0, reviews: 0, exams: 0, averageScore: 0, savedWords: 0, savedCues: 0,
    };
    return {
      today: activity.find((row) => row.day === today) ?? { day: today, reviews: 0, exams: 0, watch: 0 },
      streak: { ...streaks(activeDays, today), activeDays: activeDays.filter((day) => day >= yearFrom).length },
      heatmap: activity.filter((row) => row.day >= heatFrom),
      heatmapFrom: heatFrom,
      totals,
    };
  }

  async erase(tx: Prisma.TransactionClient, accountId: string) {
    await tx.reviewLog.deleteMany({ where: { accountId } });
    await tx.reviewCard.deleteMany({ where: { accountId } });
    await tx.deck.deleteMany({ where: { accountId } });
    await tx.examAttempt.deleteMany({ where: { accountId } });
    await tx.studyDay.deleteMany({ where: { accountId } });
  }
}

const starterIdPipe = (id: string) => {
  if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new NotFoundException();
  return id;
};

@ApiTags('Study')
@ApiBearerAuth()
@Controller('study')
class StudyController {
  constructor(private readonly study: Study, private readonly identity: Identity) {}

  private async actor(auth: string | undefined) {
    return (await this.identity.requireActor(auth)).id;
  }

  @Get('dashboard')
  @Header('Cache-Control', 'private, no-store')
  async dashboard(@Headers('authorization') auth: string | undefined) {
    return this.identity.withReadActor(auth, (id) => this.study.dashboard(id));
  }

  @Get('decks')
  @Header('Cache-Control', 'private, no-store')
  async decks(@Headers('authorization') auth: string | undefined) {
    return this.identity.withReadActor(auth, (id) => this.study.decks(id));
  }

  @Post('decks')
  @HttpCode(201)
  async createDeck(@Headers('authorization') auth: string | undefined, @Body() body: unknown) {
    return this.study.createDeck(await this.actor(auth), body);
  }

  @Get('starter-decks')
  @Header('Cache-Control', 'private, no-store')
  async starterDecks(@Headers('authorization') auth: string | undefined) {
    await this.actor(auth);
    return this.study.starterDecks();
  }

  @Post('starter-decks/:id/import')
  @HttpCode(200)
  async importStarter(@Headers('authorization') auth: string | undefined, @Param('id') id: string) {
    return this.study.importStarter(await this.actor(auth), starterIdPipe(id));
  }

  @Get('decks/:id')
  @Header('Cache-Control', 'private, no-store')
  async deck(@Headers('authorization') auth: string | undefined, @Param('id', ParseUUIDPipe) id: string) {
    return this.identity.withReadActor(auth, (actorId) => this.study.deck(actorId, id));
  }

  @Patch('decks/:id')
  async updateDeck(@Headers('authorization') auth: string | undefined,
    @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.study.updateDeck(await this.actor(auth), id, body);
  }

  @Delete('decks/:id')
  @HttpCode(204)
  async removeDeck(@Headers('authorization') auth: string | undefined, @Param('id', ParseUUIDPipe) id: string) {
    await this.study.removeDeck(await this.actor(auth), id);
  }

  @Get('decks/:id/due')
  @Header('Cache-Control', 'private, no-store')
  async deckDue(@Headers('authorization') auth: string | undefined, @Param('id', ParseUUIDPipe) id: string) {
    return this.identity.withReadActor(auth, (actorId) => this.study.due(actorId, id));
  }

  @Post('decks/:id/cards')
  @HttpCode(201)
  async addCard(@Headers('authorization') auth: string | undefined,
    @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.study.addCard(await this.actor(auth), id, body);
  }

  @Post('decks/:id/bookmarks')
  @HttpCode(200)
  async importBookmarks(@Headers('authorization') auth: string | undefined,
    @Param('id', ParseUUIDPipe) id: string, @Body() body?: unknown) {
    return this.study.importBookmarks(await this.actor(auth), id, body);
  }

  @Patch('cards/:id')
  async updateCard(@Headers('authorization') auth: string | undefined,
    @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.study.updateCard(await this.actor(auth), id, body);
  }

  @Delete('cards/:id')
  @HttpCode(204)
  async removeCard(@Headers('authorization') auth: string | undefined, @Param('id', ParseUUIDPipe) id: string) {
    await this.study.removeCard(await this.actor(auth), id);
  }

  @Post('cards/:id/review')
  @HttpCode(200)
  async review(@Headers('authorization') auth: string | undefined,
    @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.study.review(await this.actor(auth), id, body);
  }

  @Get('due')
  @Header('Cache-Control', 'private, no-store')
  async due(@Headers('authorization') auth: string | undefined) {
    return this.identity.withReadActor(auth, (id) => this.study.due(id));
  }

  @Get('exams')
  @Header('Cache-Control', 'private, no-store')
  async exams(@Headers('authorization') auth: string | undefined) {
    return this.identity.withReadActor(auth, (id) => this.study.exams(id));
  }

  @Get('exams/:id')
  @Header('Cache-Control', 'private, no-store')
  async exam(@Headers('authorization') auth: string | undefined, @Param('id') id: string) {
    await this.actor(auth);
    return this.study.exam(id);
  }

  @Post('exams/:id/attempts')
  @HttpCode(201)
  async submit(@Headers('authorization') auth: string | undefined, @Param('id') id: string, @Body() body: unknown) {
    return this.study.submitAttempt(await this.actor(auth), id, body);
  }

  @Get('attempts/:id')
  @Header('Cache-Control', 'private, no-store')
  async attempt(@Headers('authorization') auth: string | undefined, @Param('id', ParseUUIDPipe) id: string) {
    return this.identity.withReadActor(auth, (actorId) => this.study.attempt(actorId, id));
  }
}

@Module({
  imports: [DatabaseModule, IdentityModule],
  controllers: [StudyController],
  providers: [Study],
  exports: [Study],
})
export class StudyModule {}
