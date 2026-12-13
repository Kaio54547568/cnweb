// Read-only checks against a running "pnpm local" instance. Requires Internet.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const web = 'http://localhost:3000';
const api = 'http://127.0.0.1:3001/api/v1';
async function json(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(45_000) });
  assert.equal(response.status, 200, url);
  return response.json();
}

test('NestJS and local database are ready', async () => {
  assert.equal((await json(api + '/health/ready')).ok, true);
});

test('the web dictionary uses the local data', async () => {
  const term = '/dictionary?q=' + encodeURIComponent('日本語');
  const local = await json(api + term);
  assert.ok(local.entries.length > 0);
  assert.deepEqual(await json(web + '/api/v1' + term), local);
});

test('guest can read a subtitled sample from the public catalog', async () => {
  const list = await json(web + '/api/v1/episodes?page=1');
  const sample = list.episodes.find(e => e.visibility === 'SAMPLE' && e.subtitleStatus === 'SUBTITLE_READY');
  assert.ok(sample);
  const detail = await json(web + '/api/v1/episodes/' + sample.id);
  assert.equal(detail.id, sample.id);
  assert.ok(detail.cues.some(cue => cue.text && cue.endMs > cue.startMs));
});

test('Vietnamese filter returns a translated sample', async () => {
  const list = await json(web + '/api/v1/episodes?page=1&learning=VI&visibility=SAMPLE');
  const sample = list.episodes.find(e => e.visibility === 'SAMPLE' && e.subtitleStatus === 'SUBTITLE_READY');
  assert.ok(sample);
  const detail = await json(web + '/api/v1/episodes/' + sample.id);
  assert.ok(detail.cues.some(cue => cue.text && cue.translation));
});

test('JLPT index and N2 exam list are available', async () => {
  const index = await json(web + '/jlpt/index.json');
  assert.deepEqual(index.levels.slice().sort(), ['N1', 'N2', 'N3', 'N4', 'N5']);
  assert.ok(Object.keys(await json(web + '/jlpt/n2/exams/index.json')).length);
});

test('anonymous requests cannot access editorial or study data', async () => {
  for (const path of ['/editorial/episodes', '/study/dashboard']) {
    const response = await fetch(web + '/api/v1' + path);
    assert.equal(response.status, 401);
  }
});
