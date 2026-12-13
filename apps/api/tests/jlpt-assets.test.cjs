const assert = require('node:assert/strict');
const { test } = require('node:test');
const { JlptAssetsController } = require('../dist/study/jlpt-assets');

test('JLPT asset paths are restricted before any storage access', async () => {
  const controller = new JlptAssetsController();
  for (const path of [['..', 'index.json'], ['n6', 'exams', 'index.json'], ['n1', 'audio', 'foo.mp4'], ['jlpt-manifest.json']]) {
    await assert.rejects(controller.getAsset(path), { status: 404 });
  }
});

test('JLPT audio uses an expiring URL on the private R2 endpoint', async () => {
  const config = {
    JLPT_R2_ACCOUNT_ID: 'a'.repeat(32),
    JLPT_R2_BUCKET: 'test-bucket',
    JLPT_R2_ACCESS_KEY_ID: 'test',
    JLPT_R2_SECRET_ACCESS_KEY: 'test-secret',
  };
  const previous = Object.fromEntries(Object.keys(config).map(key => [key, process.env[key]]));
  Object.assign(process.env, config);
  try {
    let status;
    let location;
    const response = {
      status(code) { status = code; return this; },
      location(value) { location = new URL(value); return this; },
    };
    await new JlptAssetsController().getAsset(['n5', 'audio', '2021-12.mp3'], response);
    assert.equal(status, 307);
    assert.equal(location.hostname, `${config.JLPT_R2_ACCOUNT_ID}.r2.cloudflarestorage.com`);
    assert.equal(location.pathname, '/test-bucket/jlpt/n5/audio/2021-12.mp3');
    assert.equal(location.searchParams.get('X-Amz-Expires'), '3600');
    assert.ok(location.searchParams.get('X-Amz-Signature'));
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
