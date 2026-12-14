import { Controller, Get, Injectable, Module, Query, Req, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { isIP } from 'node:net';
import type { Request } from 'express';
import type { JlptLevel, Prisma } from '@prisma/client';
import { Database, DatabaseModule } from '../database';
import { ApiProblem } from '../http';
import { verifyAssertion } from '../identity/assertion';
import { Identity, IdentityModule } from '../identity/identity';
import { RateLimit, RateLimitModule } from '../rate-limit';

export const entryIdPattern = /^(?:jmdict:\d{1,12}|kanji:[a-f\d]{4,6})$/;
export const dictionaryFields = {
  id: true, headword: true, readings: true, glosses: true, partsOfSpeech: true, jlptLevel: true,
  vietnamese: { select: { meaningVi: true, source: true } },
} satisfies Prisma.DictionaryEntrySelect;

interface RawDictionaryRow {
  id: string;
  headword: string;
  readings: string[];
  glosses: Prisma.JsonValue;
  partsOfSpeech: string[];
  jlptLevel: JlptLevel | null;
  meaningVi: string | null;
  viSource: string | null;
}

export function dictionaryEntry({ vietnamese, glosses, ...entry }: Prisma.DictionaryEntryGetPayload<{
  select: typeof dictionaryFields;
}>) {
  const original = Array.isArray(glosses) ? glosses : [];
  return { ...entry, glosses: vietnamese
    ? [{ lang: 'vi', text: vietnamese.meaningVi, source: vietnamese.source }, ...original]
    : original };
}

function rawDictionaryEntry({ meaningVi, viSource, glosses, ...entry }: RawDictionaryRow) {
  const original = Array.isArray(glosses) ? glosses : [];
  return {
    ...entry,
    glosses: meaningVi !== null && viSource !== null
      ? [{ lang: 'vi', text: meaningVi, source: viSource }, ...original]
      : original,
  };
}

function lookupTerm(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 80 || /\0/.test(value)) {
    throw new ApiProblem(400, 'INVALID_TERM', 'Use a search term up to 80 characters');
  }
  return value.trim().normalize('NFKC');
}

const DICT_CACHE_MAX = 500;
const DICT_CACHE_TTL_MS = 10 * 60_000;

@Injectable()
export class Dictionary {
  private readonly cache = new Map<string, { value: { entries: ReturnType<typeof rawDictionaryEntry>[]; kanji: ReturnType<typeof rawDictionaryEntry>[] }; expiresAt: number }>();

  constructor(private readonly db: Database) {}

  private byTerm(term: string) {
    return this.db.$queryRaw<RawDictionaryRow[]>`
      SELECT e.id, e.headword, e.readings, e.glosses,
        e.parts_of_speech AS "partsOfSpeech", e.jlpt_level AS "jlptLevel",
        v.meaning_vi AS "meaningVi", v.source AS "viSource"
      FROM dictionary_terms t
      JOIN dictionary_entries e ON e.id = t.entry_id
      LEFT JOIN dictionary_vietnamese v ON v.entry_id = e.id
      WHERE t.term = ${term}
      ORDER BY t.entry_id ASC
      LIMIT 20
    `;
  }

  private kanjiByIds(ids: string[]) {
    if (!ids.length) return Promise.resolve<RawDictionaryRow[]>([]);
    return this.db.$queryRaw<RawDictionaryRow[]>`
      SELECT e.id, e.headword, e.readings, e.glosses,
        e.parts_of_speech AS "partsOfSpeech", e.jlpt_level AS "jlptLevel",
        v.meaning_vi AS "meaningVi", v.source AS "viSource"
      FROM dictionary_entries e
      LEFT JOIN dictionary_vietnamese v ON v.entry_id = e.id
      WHERE e.id = ANY(${ids}::text[])
    `;
  }

  async lookup(query: unknown, surface: unknown) {
    const term = lookupTerm(query);
    const original = surface === undefined ? term : lookupTerm(surface);
    const cacheKey = `${term}\0${original}`;
    const hit = this.cache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.value;
    }

    const chars = [...new Set(original.match(/\p{Script=Han}/gu) ?? [])].slice(0, 12);
    const ids = chars.map((char) => 'kanji:' + char.codePointAt(0)!.toString(16).padStart(4, '0'));
    const [primary, kanji] = await Promise.all([
      this.byTerm(term),
      this.kanjiByIds(ids),
    ]);
    const rows = primary.length || original === term ? primary : await this.byTerm(original);
    const result = {
      entries: rows.map(rawDictionaryEntry),
      kanji: kanji.map(rawDictionaryEntry),
    };
    if (result.entries.length || result.kanji.length) {
      if (this.cache.size >= DICT_CACHE_MAX) {
        const oldest = this.cache.keys().next().value;
        if (oldest) this.cache.delete(oldest);
      }
      this.cache.set(cacheKey, { value: result, expiresAt: Date.now() + DICT_CACHE_TTL_MS });
    }
    return result;
  }
}

@ApiTags('Dictionary')
@Controller('dictionary')
class DictionaryController {
  constructor(private readonly dictionary: Dictionary, private readonly identity: Identity,
    private readonly limit: RateLimit) {}

  @Get()
  async lookup(@Req() request: Request, @Query('q') query: unknown, @Query('surface') surface: unknown) {
    const guest = request.headers['x-cnweb-guest'];
    let subject = 'ip:' + (request.ip ?? 'unknown');
    let maximum = 30;
    let actorCheck: Promise<unknown> = Promise.resolve();
    if (request.headers.authorization) {
      const accountId = this.identity.sessionAccountId(request.headers.authorization);
      subject = 'account:' + accountId;
      maximum = 90;
      actorCheck = this.identity.requireActor(request.headers.authorization);
    } else if (typeof guest === 'string') {
      const ip = verifyAssertion(guest, 'guest');
      if (ip !== 'local' && !isIP(ip)) throw new UnauthorizedException();
      subject = 'ip:' + ip;
    }
    const [actorRes, limitRes, lookupRes] = await Promise.allSettled([
      actorCheck,
      this.limit.check('dictionary', subject, maximum, 60, true),
      this.dictionary.lookup(query, surface),
    ]);
    if (actorRes.status === 'rejected') throw actorRes.reason;
    if (limitRes.status === 'rejected') throw limitRes.reason;
    if (lookupRes.status === 'rejected') throw lookupRes.reason;
    return lookupRes.value;
  }
}

@Module({
  imports: [DatabaseModule, IdentityModule, RateLimitModule],
  controllers: [DictionaryController],
  providers: [Dictionary],
  exports: [Dictionary],
})
export class DictionaryModule {}
