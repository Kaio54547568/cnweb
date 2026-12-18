const test = require('node:test');
const assert = require('node:assert/strict');
const { extensionDocument } = require('../dist/extension/document');
const segments = new Map([
  ['b', {id:'B', title:'Demo', startSeconds:35, endSeconds:40}],
  ['a', {id:'A', title:'Demo', startSeconds:5, endSeconds:10}],
]);
const line = (revisionId, startMs, endMs, id='first') => ({ revisionId,
  cue: {id, startMs, endMs, text:'猫',translation:'Mèo', ruby:[['猫','ねこ']],
    speaker:{ id:'speaker',name:'Puku',color:'#abcdef' },grammarNote:'Ghi chú mẫu.'} });

test('Kotoba timeline uses video-relative seconds, clips ends, deduplicates and sorts', () => {
  const d=extensionDocument(segments,[line('b',0,9000,'last'),line('a',0,1200),line('a',0,1200),line('a',6000,8000),line('old',0,1000)]);
  assert.deepEqual(d.cues.map(c=>[c.id,c.start,c.end]),[['first',5,6.2],['last',35,40]]);
  assert.deepEqual(d.cues[0].tokens[0].furigana,[['猫','ねこ']]);
  assert.equal(d.cues[0].grammar[0].meaning,'Ghi chú mẫu.');
  assert.equal(d.speakers.length,1);
});
test('empty material is not a ready transcript',()=>assert.equal(extensionDocument(new Map(),[]),null));
