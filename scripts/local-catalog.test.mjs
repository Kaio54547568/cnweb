import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publicCatalogUrl, fetchPublicCatalog } from '../apps/web/lib/local-catalog.ts';

test('preview only forwards public reads with supported catalog parameters', async t => {
  process.env.NODE_ENV = 'development';
  process.env.AUTH_URL = 'http://localhost:3000';
  delete process.env.VERCEL;
  delete process.env.CNWEB_PUBLIC_CATALOG;
  const get = path => publicCatalogUrl('GET', path, '?q=anime&page=2&session=omit');
  assert.equal(get('/episodes'), null);
  process.env.CNWEB_PUBLIC_CATALOG = '1';
  assert.equal(get('/episodes').href, 'https://kotoba-lilac.vercel.app/api/v1/episodes?q=anime&page=2');
  assert.equal(get('/series/test-123').search, '');
  for (const path of ['/editorial/episodes', '/study/dashboard', '/dictionary', '/identity/me', '/series/..']) {
    assert.equal(get(path), null);
  }
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal(publicCatalogUrl(method, '/series', ''), null);
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 200 }));
  mock.mock.mockImplementationOnce(async () => new Response(null, { status: 502 }));
  assert.equal((await fetchPublicCatalog(get('/episodes'))).status, 200);
  assert.equal(mock.mock.callCount(), 2);
  for (const call of mock.mock.calls) {
    assert.deepEqual(call.arguments[1].headers, undefined);
    assert.equal(call.arguments[1].redirect, 'error');
  }
  process.env.VERCEL = '1';
  assert.equal(get('/series'), null);
  delete process.env.VERCEL;
  process.env.NODE_ENV = 'production';
  assert.equal(get('/series'), null);
});
