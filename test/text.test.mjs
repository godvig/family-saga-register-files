import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readGroups, writeGroups } from '../src/text.mjs';

test('the rows of each key are under it, and both are in order', () => {
  const text = writeGroups(new Map([['nils|ol+', ['1851\tb', '1850\ta']], ['anna|', ['1700\t#x']]]));
  assert.equal(text, '#anna|\n1700\t#x\n#nils|ol+\n1850\ta\n1851\tb');
  assert.deepEqual([...readGroups(text)], [['anna|', [['1700', '#x']]], ['nils|ol+', [['1850', 'a'], ['1851', 'b']]]]);
});
test('a row that starts with the mark of a key is still a row', () => {
  assert.deepEqual([...readGroups(writeGroups(new Map([['a|b', ['#1850\tx']]])))], [['a|b', [['#1850', 'x']]]]);
});
