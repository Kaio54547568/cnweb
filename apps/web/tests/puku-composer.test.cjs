const assert = require('node:assert/strict');
const test = require('node:test');
const { pukuComposer } = require('../dist/test/puku-composer');

test('Puku keeps a new draft through failure, another failed retry and success', () => {
  const question = 'Câu đầu tiên';
  const draft = '  Câu đang gõ\nchưa xong ';
  let state = pukuComposer({ draft: question }, { type: 'send', text: question, fromDraft: true });
  assert.deepEqual(state, { draft: '', pending: question });
  state = pukuComposer(state, { type: 'edit', value: draft });
  const fail = { type: 'failed', reason: 'Mất kết nối' };
  for (let attempt = 0; attempt < 2; attempt++) {
    state = pukuComposer(state, fail);
    assert.deepEqual(state, { draft, failed: { text: question, reason: fail.reason } });
    state = pukuComposer(state, { type: 'send', text: state.failed.text, fromDraft: false });
    assert.deepEqual(state, { draft, pending: question });
  }
  state = pukuComposer(state, { type: 'edit', value: draft + '…' });
  assert.deepEqual(pukuComposer(state, { type: 'answered' }), { draft: draft + '…' });
});

test('suggestions and failed messages never replace the composer contents', () => {
  const draft = 'Câu chưa gửi';
  const pending = pukuComposer({ draft }, { type: 'send', text: 'Gợi ý', fromDraft: false });
  assert.equal(pending.draft, draft);
  const cleared = pukuComposer(pending, { type: 'edit', value: '' });
  const failed = pukuComposer(cleared, { type: 'failed', reason: 'Lỗi' });
  assert.equal(failed.draft, '');
  assert.equal(failed.failed.text, 'Gợi ý');
  const edited = pukuComposer(failed, { type: 'edit', value: draft });
  assert.deepEqual(pukuComposer(edited, { type: 'send', text: draft, fromDraft: true }),
    { draft: '', pending: draft });
});
