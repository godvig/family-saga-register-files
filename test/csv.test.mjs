import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { readRecords } from '../src/csv.mjs';
import { csvFile, encode, folder, record } from './made-up.mjs';

const read = (files, columns) => [...readRecords([files].flat(), columns)].map((get) => columns.map((c) => get(c)));
/** A file with exactly these lines. */
const raw = (...lines) => { const f = join(folder(), 'x.csv'); writeFileSync(f, encode(lines.join('\r\n'))); return f; };

test('reads Swedish letters, and NULL as nothing', () => {
  const f = csvFile(folder(), 'births', [record('births', { Fornamn: 'Åsa', Forsamling: 'Örsebo', Kon: '' })]);
  assert.deepEqual(read(f, ['Fornamn', 'Forsamling', 'Kon']), [['Åsa', 'Örsebo', '']]);
});

test('reads fields in quotation marks, with semicolons and quotes in them', () => {
  assert.deepEqual(read(raw('A;B;C', '"x; ""y""";2;"3"'), ['A', 'B', 'C']), [['x; "y"', '2', '3']]);
});

test('reads the last line without a line break, and empty fields at the end', () => {
  assert.deepEqual(read(raw('A;B;C', '1;2;3', '4;;'), ['A', 'B', 'C']), [['1', '2', '3'], ['4', '', '']]);
});

test('repairs letters that were broken before the files were published', () => {
  // UTF-8 read as Windows-1252, and a character written as its code: always in quotes, as the code has a semicolon in it.
  assert.deepEqual(read(raw('A;B', 'RenÃ©;"Nils&#x1F; Olof"'), ['A', 'B']), [['René', 'Nils Olof']]);
  assert.deepEqual(read(raw('A', 'Ãke'), ['A']), [['Ãke']]);
});

test('reads several files in a row, each with its own order of columns', () => {
  assert.deepEqual(read([raw('A;B', '1;2'), raw('B;A', '4;3')], ['A', 'B']), [['1', '2'], ['3', '4']]);
});

test('reads records longer than what is read at a time', () => {
  const long = 'x'.repeat(100), lines = Array.from({ length: 3000 }, (_, i) => `${i};${long}å`);
  const got = [...readRecords([raw('A;B', ...lines)], ['A', 'B'], { chunk: 1000 })].map((g) => `${g('A')};${g('B')}`);
  assert.equal(got.length, 3000); assert.deepEqual(got, lines);
});

test('stops when a column it needs is missing, and says which and where', () => {
  const f = csvFile(folder(), 'births', [record('births')], { name: 'del3.csv', without: 'Far_efternamn' });
  assert.throws(() => read(f, ['Fornamn', 'Far_efternamn']), /del3\.csv.*Far_efternamn/);
});
