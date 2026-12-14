const assert = require('node:assert/strict');
const test = require('node:test');
const { readFileSync } = require('node:fs');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

// Render the real CMS panel with a status response, without Auth.js or a browser.
const source = readFileSync(require.resolve('../app/(legacy)/editorial/import-panel.tsx'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});

function panel(draftId, record, item = null) {
  const status = { import: item, rights: { required: true, current: !!record, record } };
  const hooks = { ...React, useState: initial => React.useState(initial === null ? status : initial) };
  const module = {};
  const imports = { react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'), './editorial-api': {} };
  new Function('exports', 'require', outputText)(module, name => imports[name]);
  return renderToStaticMarkup(React.createElement(module.ImportPanel, {
    episodeId: 'episode', draftId, hasPublishedOrDraft: !!draftId,
  }));
}

test('rights are current only for the draft actually open in the editor', () => {
  const record = { draftId: 'A', approvedAt: '2026-12-14T00:00:00.000Z' };
  assert.match(panel('A', record), /Đã ghi cho bản nháp này/);
  const stale = panel('B', record);
  assert.doesNotMatch(stale, /Đã ghi cho bản nháp này/);
  assert.match(stale, /Quyền đã ghi không thuộc bản nháp đang mở/);
  assert.match(panel('B', { ...record, draftId: 'B' }), /Đã ghi cho bản nháp này/);
});

test('only a failed job without existing learning material offers replacement', () => {
  const failed = { status: 'IMPORT_FAILED', attempts: 5, maxAttempts: 5, job: { sourceType: 'FILE', format: 'json' } };
  const replace = /Thay việc nhập lỗi và gửi lại/;
  assert.match(panel(null, null, failed), replace);
  assert.match(panel(null, null, { ...failed, status: 'NEEDS_PERMISSION' }), replace);
  assert.doesNotMatch(panel(null, null, { ...failed, status: 'IMPORT_AUTHORIZED' }), replace);
  assert.doesNotMatch(panel('A', null, failed), replace);
  assert.doesNotMatch(panel(null, null, { ...failed, status: 'NEEDS_PERMISSION', job: null }), replace);
});
