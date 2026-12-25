import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readRecords } from '../src/csv.mjs';
import { COLUMNS, NEEDED, keysOf, parishCode, rowOf } from '../src/rows.mjs';
import { csvFile, folder, record } from './made-up.mjs';

/** The row of one made-up record, as an object, or null when it is left out. */
function row(register, values = {}) {
  const [get] = readRecords([csvFile(folder(), register, [record(register, values)])], NEEDED[register]);
  const cells = rowOf(register, get, { parish: 'p', volume: 'v' });
  if (!cells) return null;
  assert.equal(cells.length, COLUMNS[register].length);
  return Object.fromEntries(COLUMNS[register].map((c, i) => [c, cells[i]]));
}
const keys = (way, r) => keysOf(way, Object.values(r));
/** The columns that have something in them. */
const filled = (r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v));

test('a birth keeps what is needed to find it, to judge it and to cite it', () => {
  assert.deepEqual(filled(row('births', { Postid: '77', Far_yrke: 'Torpare', Far_ort: 'Exempeltorp', Mor_ort: 'Annanby', Mor_fodelsear_alder: '31' })), {
    date: '1850-03-12', parish: 'p', child: 'Anna', sex: 'K', fatherGiven: 'Nils', fatherSurname: 'Olsson', motherGiven: 'Kerstin', motherSurname: 'Persdotter',
    id: '77', place: 'Exempeltorp', fatherJob: 'Torpare', motherAge: '31', volume: 'v', page: '12', image: '12' });
  assert.equal(row('births', { Mor_ort: 'Annanby', Fodelseort: 'Tredjeby' }).place, 'Annanby');
  assert.equal(row('births', { Fodelseort: 'Tredjeby' }).place, 'Tredjeby');
  assert.equal(row('births', { Dodfodd: 'Ja' }).stillborn, 'x');
});

test('a marriage keeps both, with ages and homes', () => {
  assert.deepEqual(filled(row('marriages', { Postid: '78', Brudgum_alder: '27', Brud_Alder: '24', Brudgum_hemort: 'Norrtorp', Brud_hemort: 'Södertorp', Brudgum_yrke: 'Dräng' })), {
    date: '1850-10-20', parish: 'p', groomGiven: 'Nils', groomSurname: 'Olsson', brideGiven: 'Kerstin', brideSurname: 'Persdotter', groomAge: '27', brideAge: '24',
    id: '78', groomPlace: 'Norrtorp', bridePlace: 'Södertorp', groomJob: 'Dräng', volume: 'v', page: '4', image: '4' });
});

const RELATIVE = { Anhorig_fornamn: 'Kerstin', Anhorig_efternamn: 'Persdotter', Anhorig_fornamn_mod: 'Kristina', Anhorig_efternamn_mod: 'Pettersdotter', Anhorig_relation: 'Hustru' };
test('a death before 1922 keeps the relative it names', () => {
  assert.deepEqual(filled(row('deaths', { PostID: '79', Datum: '1921-12-31', Civilstand: 'Gift', Hemort: 'Exempeltorp', Yrke: 'Hustru', ...RELATIVE })), {
    date: '1921-12-31', parish: 'p', given: 'Nils', surname: 'Olsson', sex: 'M', age: '70', relativeGiven: 'Kerstin', relativeSurname: 'Persdotter', relation: 'Hustru',
    relativeGivenMod: 'Kristina', relativeSurnameMod: 'Pettersdotter', id: '79', civil: 'Gift', place: 'Exempeltorp', job: 'Hustru', volume: 'v', page: '9', image: '9' });
});

test('a death from 1922, or without a year, says nothing about a relative', () => {
  for (const Datum of ['1922-01-01', '1951-12-31', '', '????-05-??', '-1890']) {
    const r = row('deaths', { Datum, Civilstand: 'Gift', ...RELATIVE });
    for (const c of ['relativeGiven', 'relativeSurname', 'relativeGivenMod', 'relativeSurnameMod', 'relation']) assert.equal(r[c], '', `${c}, ${Datum}`);
    assert.deepEqual([r.given, r.surname, r.civil], ['Nils', 'Olsson', 'Gift']);
    assert.deepEqual(keys('deaths-relative', r), []); assert.deepEqual(keys('deaths-own', r), ['nils|ol+']);
  }
});

test('nor does the occupation, where a relative can be written', () => {
  const job = (Yrke, Datum = '1930-05-01') => row('deaths', { Datum, Yrke }).job;
  for (const v of ['Hustru', 'Änka', 'änkan', 'Son till smeden', 'Smeden Karl Perssons barn', 'Torparen Nils Olsson', 'Dotter', 'Fru Lind', 'Smedens dtr', 'f.d. torparen Karl Lind', 'Piga hos Karl Lind']) assert.equal(job(v), '', v);
  for (const v of ['Smed', 'Fabriksarbetare', 'F.d. torpare', 'Lantbrukare', 'Fil. dr', 'Sonofon']) assert.equal(job(v), v, v);
  assert.equal(job('Son till smeden', '1921-05-01'), 'Son till smeden');
});

test('the cause of death, godparents and notes are never kept', () => {
  const secret = 'hemligt', has = (r) => Object.values(r).some((v) => v.includes(secret));
  for (const Datum of ['1850-01-01', '1930-01-01']) assert.ok(!has(row('deaths', { Datum, Dodsorsak: secret, Anm: secret, Anhorig_yrke: secret, Anhorig_hemort: secret })));
  assert.ok(!has(row('births', { Dopvittne: secret, Anm: secret }))); assert.ok(!has(row('marriages', { Anm: secret })));
});

test('a record later than the register goes is left out', () => {
  for (const [register, last] of [['births', 1914], ['marriages', 1929], ['deaths', 1951]]) {
    assert.ok(row(register, { Datum: `${last}-12-31` })); assert.equal(row(register, { Datum: `${last + 1}-01-01` }), null);
    for (const y of ['1988', '2090-01-01', '9999-01-01']) assert.equal(row(register, { Datum: y }), null, `${register} ${y}`);
  }
});

test('says what the date is a date of', () => {
  const kind = (register, Datum_avser) => row(register, { Datum_avser }).kind;
  assert.deepEqual(['Födelse', 'födelse', 'dop', 'ej angivet', '', 'anträffad'].map((v) => kind('births', v)), ['', '', 'd', '?', '?', 'o']);
  assert.deepEqual(['Vigsel', 'lysning', 'Trolovning', 'Hinderslöshetsbevis'].map((v) => kind('marriages', v)), ['', 'l', 't', 'o']);
  assert.deepEqual(['död', 'begravning', 'testamente'].map((v) => kind('deaths', v)), ['', 'b', 'o']);
});

test('keeps the normalised spelling only where it finds something else', () => {
  const r = row('births', { Far_fornamn: 'Pehr', Far_fornamn_mod: 'Per', Far_efternamn: 'Swensson', Far_efternamn_mod: 'Svensson', Mor_fornamn: 'Stina', Mor_fornamn_mod: 'Kristina' });
  assert.deepEqual([r.fatherGivenMod, r.fatherSurnameMod, r.motherGivenMod], ['', '', 'Kristina']);
});

test('a record is found under the name as written and as normalised', () => {
  const r = row('births', { Mor_fornamn: 'Stina', Mor_fornamn_mod: 'Kristina', Mor_efternamn: 'Persdr', Mor_efternamn_mod: 'Persdotter' });
  assert.deepEqual(keys('births-mother', r), ['stina|per+', 'kristina|per+']);
  assert.deepEqual(keys('births-father', r), ['nils|ol+']);
  assert.deepEqual(keys('births-father', row('births', { Far_fornamn: '', Far_efternamn: '' })), []);
});

test('the age at death is years, or months or days for a small child, or a date of birth', () => {
  const age = (v) => row('deaths', { Ar: '', ...v }).age;
  assert.equal(age({ Ar: '70' }), '70'); assert.equal(age({ Alder: '45 år' }), '45'); assert.equal(age({ Ar: '0', Manad: '3' }), '3m'); assert.equal(age({ Dag: '12' }), '12d');
  // Thousands say 0 days and nothing else: a child that was stillborn or died at once.
  assert.equal(age({ Dag: '0' }), '0d'); assert.equal(age({ Ar: '0', Manad: '0', Dag: '0' }), '0d');
  assert.equal(age({ Alder: '1820-04-01' }), '1820-04-01'); assert.equal(age({}), ''); assert.equal(age({ Ar: '0' }), '0');
});

test('the image number is without zeros, and only when there is an image', () => {
  const image = (BildID) => row('births', { BildID }).image;
  assert.deepEqual(['00012345_00012', 'C0012345_00120', 'C0012345', '123456', '', '00012345_00012A'].map(image), ['12', '120', '', '', '', '']);
});

test('a parish code has six digits', () => {
  assert.deepEqual(['128501', '98001', '128501F', '', 'x'].map(parishCode), ['128501', '098001', '128501', '', '']);
});

test('a value never breaks the lines or the columns of the files', () => {
  assert.equal(row('births', { Far_yrke: 'Torpare\toch  skomakare' }).fatherJob, 'Torpare och skomakare');
});
