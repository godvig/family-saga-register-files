import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coveredYears } from '../src/parishes.mjs';

/** So many records every year from one year to another, except in some. */
const years = (from, to, each, without = []) => new Map(Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((y) => !without.includes(y)).map((y) => [y, each]));

test('years with records make one range', () => {
  assert.deepEqual(coveredYears(years(1800, 1850, 5)), [[1800, 1850]]);
});
test('a gap counts when ten records or more should have been in it', () => {
  assert.deepEqual(coveredYears(years(1800, 1850, 5, [1820])), [[1800, 1850]]);
  assert.deepEqual(coveredYears(years(1800, 1850, 5, [1820, 1821])), [[1800, 1819], [1822, 1850]]);
});
test('in a small parish a longer gap can be chance', () => {
  const gap = (n) => Array.from({ length: n }, (_, i) => 1840 + i);
  assert.deepEqual(coveredYears(years(1800, 1899, 1, gap(9))), [[1800, 1899]]);
  assert.deepEqual(coveredYears(years(1800, 1899, 1, gap(10))), [[1800, 1839], [1850, 1899]]);
});
test('fewer than twenty records are strays, not a register', () => {
  assert.deepEqual(coveredYears(years(1800, 1818, 1)), []); assert.deepEqual(coveredYears(years(1800, 1819, 1)), [[1800, 1819]]);
  assert.deepEqual(coveredYears(new Map([[1650, 1], ...years(1800, 1850, 5)])), [[1800, 1850]]);
});
test('the order of the records does not matter, and none gives none', () => {
  assert.deepEqual(coveredYears(new Map([...years(1800, 1850, 5)].reverse())), [[1800, 1850]]); assert.deepEqual(coveredYears(new Map()), []);
});
