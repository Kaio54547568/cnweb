const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function browser(response = { exists: false }) {
  const calls = [];
  const sandbox = vm.createContext({ URL, URLSearchParams, AbortSignal,
    fetch: async (url, options) => { calls.push({url, options}); return Response.json(response); } });
  for (const name of ['server', 'server-client']) vm.runInContext(readFileSync(join(__dirname, '../shared/' + name + '.js'), 'utf8'), sandbox);
  return { api: sandbox.KOTOBA_API, connection: sandbox.KOTOBA_CONNECTION, calls };
}

test('new installs use Kotoba; previously saved standalone servers keep their mode', () => {
  const {connection: c} = browser();
  assert.equal(c.mode({}), 'kotoba');
  assert.equal(c.server({}), 'https://kotoba-lilac.vercel.app');
  assert.equal(c.server({server: 'http://localhost:8765'}), 'http://localhost:8765');
  assert.equal(c.server({serverMode:'kotoba',server:'http://localhost:8765'}), c.WEB);
  assert.equal(c.permission('http://127.0.0.1:8765'), 'http://127.0.0.1/*');
  assert.throws(() => c.origin('http://example.org'));
  assert.throws(() => c.origin('https://demo.example/path'));
});

test('lookup sends only the public video ID, without credentials, body, referrer or redirects', async () => {
  const {api,calls} = browser();
  const lookup = raw => api.call({path: '/api/resolve?url=' + encodeURIComponent(raw)}, {});
  assert.equal((await lookup('https://www.youtube.com/watch?v=abc1234_-01&list=personal')).ok, true);
  assert.equal(calls[0].url, 'https://kotoba-lilac.vercel.app/api/v1/extension/videos/abc1234_-01');
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(calls[0].options.referrerPolicy, 'no-referrer');
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.body, undefined);
  await lookup('https://demo.example/path?private=1');
  assert.equal(calls.length, 1);
});

test('cloud mode never proxies paid provider, arbitrary URLs, or standalone job APIs', async () => {
  const {api,calls} = browser();
  for (const path of ['/api/jobs','/api/jobs/subtitle','/api/translate','/api/analyze-ja']) {
    const reply = await api.call({path, method:'POST',body:{text:'demo'}},{});
    assert.equal(reply.ok, false);
  }
  assert.equal(calls.length, 0);
});

test('cloud dictionary sends a bounded explicit term; standalone keeps original local API', async () => {
  const {api,calls} = browser({entries: []});
  await api.call({path:'/api/dictionary-term',term:'猫'},{});
  assert.equal(new URL(calls[0].url).pathname, '/api/v1/dictionary');
  assert.equal(new URL(calls[0].url).searchParams.get('q'), '猫');
  await api.call({path:'/api/health'}, {server:'http://127.0.0.1:8765',serverMode:'direct'});
  assert.equal(calls[1].url, 'http://127.0.0.1:8765/api/health');
});

test('an unrelated 200 JSON check is not reported as a Kotoba connection', async () => {
  const {api} = browser({ok: true});
  assert.equal((await api.call({path:'/api/health'},{})).ok,false);
});
