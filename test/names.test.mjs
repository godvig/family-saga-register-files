import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileOf, fold, givenKey, hash, periodOf, personKey, surnameKey, yearIn } from '../src/names.mjs';

const same = (key, ...names) => { for (const n of names) assert.equal(key(n), key(names[0]), `${n} and ${names[0]}`); };

test('old and new spellings of a name fold to the same letters', () => {
  assert.equal(fold('Pehr'), 'per');
  assert.equal(fold('Pär'), 'per');
  assert.equal(fold('Christina'), fold('Kristina'));
  assert.equal(fold('Elisabeth'), fold('Elisabet'));
  assert.equal(fold('Gustaf'), fold('Gustav'));
  assert.equal(fold('Swen'), fold('Sven'));
});

test('a given name is known by its first name, without marks', () => {
  assert.equal(givenKey('Brita Stina'), 'brita');
  assert.equal(givenKey('Anna-Lisa'), 'ana');
  same(givenKey, 'Nils', 'Nils.', '(Nils)', 'Nilss');
  same(givenKey, 'Olof', 'Ola', 'Oluf', 'Olov');
});

test('a patronymic is known by the name of the father, whoever carries it', () => {
  same(surnameKey, 'Olofsson', 'Olsson', 'Olofsdotter', 'Olsdotter', 'Olufsson');
  same(surnameKey, 'Pehrsson', 'Persson', 'Persdotter', 'Pärsson');
  same(surnameKey, 'Larsson', 'Larsdotter', 'Larsson');
  assert.notEqual(surnameKey('Olsson'), surnameKey('Persson'));
});

test('a shortened patronymic is the same as the whole one', () => {
  same(surnameKey, 'Olofsdotter', 'Olofsd', 'Olofsd.', 'Olofsd:r', 'Olofsdr', 'Olofsdtr', 'Olofsdr.', 'Olofsdot', 'Olofsdotr', 'Olofsdt');
  same(surnameKey, 'Olofsson', 'Olofs', 'Olofs.', 'Olofss', 'Olofss:', 'Olofsso', 'Olofssen');
  same(surnameKey, 'Nilsson', 'Nils', 'Nilsd');
});

test('a patronymic in two words is the same as in one', () => {
  same(surnameKey, 'Olofsdotter', 'Olofs dotter', 'Olofs d:r', 'Olofs dr.', 'Olofs d.');
  same(surnameKey, 'Olofsson', 'Olofs son');
});

test('younger and elder after a name do not count', () => {
  same(surnameKey, 'Olofsson', 'Olofsson d.y.', 'Olofsson d. ä.', 'Olofsson y', 'Olofsson (yngre)', 'Olofsson äldre', 'Olofsson j:r');
});

test('of several surnames the last one counts', () => {
  assert.equal(surnameKey('Olofsson Berg'), 'berg');
  assert.equal(surnameKey('af Exempel'), fold('Exempel'));
});

test('a fixed surname keeps its letters', () => {
  assert.equal(surnameKey('Löfgren'), 'lofgren');
  assert.equal(surnameKey('Lund'), 'lund');
  assert.equal(surnameKey('Ek'), 'ek');
});

test('nothing gives no key', () => {
  for (const none of ['', ' ', '?', '...', '-']) { assert.equal(givenKey(none), ''); assert.equal(surnameKey(none), ''); }
  assert.equal(personKey('', ''), '');
  assert.equal(personKey('Nils', ''), 'nils|');
  assert.equal(personKey('', 'Olsson'), '|ol+');
});

test('the hash is FNV-1a with 32 bits', () => {
  // From the reference vectors at http://www.isthe.com/chongo/src/fnv/test_fnv.c
  assert.equal(hash(''), 0x811c9dc5);
  assert.equal(hash('a'), 0xe40c292c);
  assert.equal(hash('foobar'), 0xbf9cf968);
});

test('the names in names.json have the keys and the files written there', () => {
  // The app keeps a copy of names.mjs and of this list. Both have to give these answers, or it looks in the wrong file.
  const list = JSON.parse(readFileSync(new URL('names.json', import.meta.url), 'utf8'));
  assert.ok(list.length >= 20);
  for (const { given, surname, key, of1024, of512 } of list) {
    assert.equal(personKey(given, surname), key, `${given} ${surname}`);
    assert.equal(fileOf(key, 1024), of1024, key); assert.equal(fileOf(key, 512), of512, key);
  }
});

test('a date gives its year, and only a possible one', () => {
  assert.equal(yearIn('1850-03-12'), 1850);
  assert.equal(yearIn('1850-03-??'), 1850);
  assert.equal(yearIn('1850'), 1850);
  for (const none of ['', '18??-03-01', '0185-01-01', '9999-01-01', 'mars 1850']) assert.equal(yearIn(none), 0, none);
});

test('a parish has one file for each 25 years', () => {
  assert.deepEqual([1849, 1850, 1874, 1875].map(periodOf), [1825, 1850, 1850, 1875]);
});
