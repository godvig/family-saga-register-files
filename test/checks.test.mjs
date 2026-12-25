import assert from 'node:assert/strict';
import { test } from 'node:test';
import { problems, tally } from '../src/checks.mjs';

const before = { records: 1000, tooLate: 0, empty: { date: 0, child: 12.5 } };
test('counts records and how many of them lack a value, column by column', () => {
  const t = tally(['date', 'child']);
  for (const row of [['1850', 'Anna'], ['1851', ''], ['', ''], ['1853', 'Nils']]) t.add(row);
  t.add(null);
  assert.deepEqual(t.facts(), { records: 4, tooLate: 1, empty: { date: 25, child: 50 } });
});
test('the same registers again are no problem, nor are more records', () => {
  assert.deepEqual(problems('births', before, before), []); assert.deepEqual(problems('births', before, { ...before, records: 1200 }), []);
});
test('fewer records than before are a problem', () => {
  assert.match(problems('births', before, { ...before, records: 999 })[0].text, /births.*999.*1000/);
});
test('so is a column that has become emptier by more than a percentage point', () => {
  assert.deepEqual(problems('births', before, { ...before, empty: { date: 0, child: 13.5 } }), []);
  assert.match(problems('births', before, { ...before, empty: { date: 0, child: 13.6 } })[0].text, /births.*child.*13\.6.*12\.5/);
});
test('and a column that is new or gone, as the files have changed shape', () => {
  assert.match(problems('births', before, { ...before, empty: { date: 0 } })[0].text, /child/);
  assert.match(problems('births', before, { ...before, empty: { date: 0, child: 12.5, more: 0 } })[0].text, /more/);
});
test('records later than the register goes can be about the living, and can not be accepted', () => {
  assert.deepEqual(problems('deaths', before, { ...before, tooLate: 10 }), []);
  const [p] = problems('deaths', before, { ...before, tooLate: 11 }); assert.match(p.text, /deaths.*11.*1951/); assert.equal(p.final, true);
  assert.notEqual(problems('births', before, { ...before, records: 1 })[0].final, true);
});
test('a register that has not been seen before has nothing to be compared with', () => {
  assert.deepEqual(problems('births', undefined, before), []); assert.equal(problems('births', undefined, { ...before, tooLate: 11 }).length, 1);
});
