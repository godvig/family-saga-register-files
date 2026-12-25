import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { build } from '../src/build.mjs';
import { WAYS, fileOf, personKey } from '../src/names.mjs';
import { COLUMNS } from '../src/rows.mjs';
import { readGroups } from '../src/text.mjs';
import { csvFile, folder, record } from './made-up.mjs';

const SECRET = ['HemligOrsak', 'HemligAnhörig', 'HemligtFadder', 'HemligAnmärkning'];
const [CAUSE, RELATIVE, GODPARENT, NOTE] = SECRET;

/** A folder with the three registers in it. @param {Partial<Record<'births'|'marriages'|'deaths', any[]>>} records */
function registers({ births = [{}], marriages = [{}], deaths = [{}] } = {}) {
  const dir = folder();
  for (const [register, list] of Object.entries({ births, marriages, deaths })) { mkdirSync(join(dir, register)); csvFile(join(dir, register), register, list.map((v) => record(register, v))); }
  return dir;
}
/** Builds a site of them, and gives ways to read it. */
async function site(data, opts = {}) {
  const out = join(folder(), 'site'), result = await build({ data, out, ...opts }), current = JSON.parse(readFileSync(join(out, '1/current.json'), 'utf8')), root = join(out, '1', current.folder);
  const text = (f) => gunzipSync(readFileSync(join(root, f))).toString('utf8');
  const cells = (register, lines) => lines.map((cs) => Object.fromEntries(COLUMNS[register].map((c, i) => [c, cs[i]])));
  return { out, result, current, root, text, info: () => JSON.parse(text('register.json.gz')),
    files: () => readdirSync(root, { recursive: true }).map(String).filter((f) => statSync(join(root, f)).isFile()).sort(),
    /** The records under a person's name. */
    find(way, given, surname) { const key = personKey(given, surname), f = `name/${way}/${fileOf(key, WAYS[way])}.gz`; return existsSync(join(root, f)) ? cells(way.split('-')[0], readGroups(text(f)).get(key) || []) : []; },
    parish: (register, f) => cells(register, text(`parish/${register}/${f}.gz`).split('\n').map((l) => l.split('\t'))) };
}

describe('a site of made-up registers', () => {
  let s;
  before(async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ Datum: `${1800 + i}-05-01`, Forsamling: 'Annanby', SCBKOD: '98001', Lan: 'Andra län', Referenskod: 'SE/YY/2', Volym: 'C:9', BildID: 'C0099999_00007', Far_fornamn: 'Jöns', Far_efternamn: 'Lind', Mor_fornamn: '', Mor_efternamn: '' }));
    s = await site(registers({
      births: [{ Postid: '1', Fornamn: 'Anna' }, { Postid: '2', Fornamn: 'Per', Datum: '1848-01-02' }, { Postid: '3', Fornamn: 'Elna', Datum: '1875-01-01', Mor_fornamn: 'Stina', Mor_fornamn_mod: 'Kristina' }, { Postid: '4', Fornamn: 'Utan', Datum: '????-01-01', SCBKOD: '', Dopvittne: GODPARENT, Anm: NOTE }, ...many],
      marriages: [{ Postid: '1' }],
      deaths: [{ PostID: '1', Datum: '1921-05-01', Anhorig_fornamn: 'Kerstin', Anhorig_efternamn: 'Persdotter', Anhorig_relation: 'Hustru', Dodsorsak: CAUSE }, { PostID: '2', Datum: '1922-05-01', Fornamn: 'Karl', Anhorig_fornamn: RELATIVE, Anhorig_efternamn: RELATIVE, Anhorig_fornamn_mod: RELATIVE, Yrke: `Son till ${RELATIVE}`, Dodsorsak: CAUSE, Anm: NOTE }, { PostID: '3', Datum: '1988-01-01', Fornamn: 'Forsent' }],
    }), { today: '2026-12-25' });
  });

  test('says where the files are, and how much there is', () => {
    const { folder: name, ...rest } = s.current, files = s.files(), bytes = files.reduce((n, f) => n + statSync(join(s.root, f)).size, 0);
    assert.match(name, /^[0-9a-f]{12}$/); assert.deepEqual(rest, { format: 1, built: '2026-12-25', files: files.length, bytes, records: { births: 34, marriages: 1, deaths: 2 } });
    assert.deepEqual(readdirSync(join(s.out, '1')).sort(), [name, 'current.json'].sort());
  });

  test('a birth is found by its father and by its mother, oldest first', () => {
    assert.deepEqual(s.find('births-father', 'Nils', 'Olofsson').map((r) => r.child), ['Per', 'Anna', 'Elna', 'Utan']);
    assert.deepEqual(s.find('births-mother', 'Kerstin', 'Persson').map((r) => r.id), ['2', '1', '4']);
  });
  test('and under the normalised spelling of a name as well', () => {
    for (const n of ['Stina', 'Kristina']) assert.deepEqual(s.find('births-mother', n, 'Persdotter').map((r) => r.id), ['3'], n);
  });
  test('a marriage is found by either of the two', () => {
    assert.equal(s.find('marriages-groom', 'Nils', 'Olsson').length, 1); assert.equal(s.find('marriages-bride', 'Kerstin', 'Persdotter').length, 1); assert.equal(s.find('marriages-bride', 'Nils', 'Olsson').length, 0);
  });
  test('a death is found by the dead, and before 1922 by the relative it names', () => {
    assert.deepEqual(s.find('deaths-own', 'Nils', 'Olsson').map((r) => r.id), ['1']); assert.deepEqual(s.find('deaths-relative', 'Kerstin', 'Persdotter').map((r) => r.id), ['1']);
    assert.equal(s.find('deaths-own', 'Karl', 'Olsson').length, 1); assert.equal(s.find('deaths-relative', RELATIVE, RELATIVE).length, 0); assert.equal(s.find('deaths-own', 'Forsent', 'Olsson').length, 0);
  });

  test('a parish has a file for each 25 years, and one for records without a year', () => {
    assert.deepEqual(s.files().filter((f) => f.startsWith('parish/births')), ['098001-1800', '098001-1825', '128501-1825', '128501-1850', '128501-1875', 'none-0'].map((f) => `parish/births/${f}.gz`));
    assert.deepEqual(s.parish('births', '098001-1825').map((r) => r.date), ['1825-05-01', '1826-05-01', '1827-05-01', '1828-05-01', '1829-05-01']);
    assert.deepEqual(s.parish('births', 'none-0').map((r) => r.child), ['Utan']);
  });

  test('the parish and the volume of a record are in the register file', () => {
    const { parishes, counties, volumes, columns, format } = s.info(), [anna] = s.parish('births', '128501-1850'), [other] = s.parish('births', '098001-1800');
    assert.equal(format, 1); assert.deepEqual(columns, COLUMNS);
    const at = (r) => { const [name, code, county] = parishes[parseInt(r.parish, 36)]; return [name, code, counties[county], ...volumes.births[parseInt(r.volume, 36)]]; };
    assert.deepEqual(at(anna), ['Exempelby', '128501', 'Exempels län', 'SE/XX/1', 'C:3', '00012345']); assert.deepEqual(at(other), ['Annanby', '098001', 'Andra län', 'SE/YY/2', 'C:9', 'C0099999']);
  });
  test('and the years that each register covers there', () => {
    const { parishes } = s.info(), of = (name, code) => parishes.find((p) => p[0] === name && p[1] === code).slice(3);
    assert.deepEqual(of('Annanby', '098001'), [[[1800, 1829]], [], []]); assert.deepEqual(of('Exempelby', '128501'), [[], [], []]); assert.deepEqual(of('Exempelby', ''), [[], [], []]);
  });

  test('the size of every file can be known before it is fetched', () => {
    const { sizes } = s.info(), kB = (f) => Math.ceil(statSync(join(s.root, f)).size / 1000);
    for (const f of s.files()) {
      const [group, name, file] = f.split('/');
      if (group === 'name') assert.equal(sizes.name[name][parseInt(file, 10)], kB(f), f); else if (group === 'parish') { const [code, period] = file.replace('.gz', '').split('-'); assert.equal(sizes.parish[name][code][period], kB(f), f); } else if (group === 'names') assert.equal(sizes.names[name.replace('.gz', '')], kB(f), f);
    }
    for (const [way, count] of Object.entries(WAYS)) { assert.equal(sizes.name[way].length, count); assert.equal(sizes.name[way].filter(Boolean).length, s.files().filter((f) => f.startsWith(`name/${way}/`)).length); }
  });

  test('every given name is listed with its surnames, to find one that is spelt nearly the same', () => {
    assert.deepEqual(s.text('names/births-father.gz').split('\n'), ['jons\tlind', 'nils\tol+']); assert.deepEqual(s.text('names/births-mother.gz').split('\n'), ['kerstin\tper+', 'kristina\tper+', 'stina\tper+']); assert.deepEqual(s.text('names/deaths-relative.gz').split('\n'), ['kerstin\tper+']);
  });

  test('nothing that is left out is anywhere in the files', () => {
    for (const f of s.files()) { const t = s.text(f).toLowerCase(); for (const word of [...SECRET, 'Forsent']) assert.ok(!t.includes(word.toLowerCase()), `${word} in ${f}`); }
    for (const f of [CAUSE, RELATIVE]) assert.ok(!s.files().some((n) => n.includes(f)));
  });

  test('the page about the files is there, and search engines are asked to stay out', () => {
    assert.match(readFileSync(join(s.out, 'index.html'), 'utf8'), /Riksarkivet/); assert.match(readFileSync(join(s.out, 'robots.txt'), 'utf8'), /Disallow: \//);
  });
});

test('the same registers get the same folder, and other ones another', async () => {
  const data = registers(), [a, b] = [await site(data), await site(data, { today: '2027-01-01' })], c = await site(registers({ births: [{ Fornamn: 'Berta' }] }));
  assert.equal(a.current.folder, b.current.folder); assert.notEqual(a.current.folder, c.current.folder);
});

test('a new build takes the place of the one before', async () => {
  const out = join(folder(), 'site'); mkdirSync(out); writeFileSync(join(out, 'old.txt'), 'x');
  await build({ data: registers(), out }); assert.ok(!existsSync(join(out, 'old.txt')));
});

test('stops when the registers are not as they were, and leaves nothing to publish', async () => {
  const out = join(folder(), 'site'), was = (await site(registers({ births: [{}, {}] }))).result.facts;
  await assert.rejects(build({ data: registers(), out, known: was }), /births: 1 records, there were 2/); assert.ok(!existsSync(out));
  const { facts } = await build({ data: registers(), out, known: was, accept: true }); assert.equal(facts.births.records, 1); assert.ok(existsSync(out));
});
test('and can not be made to take records that are too late', async () => {
  const out = join(folder(), 'site'), data = registers({ deaths: Array.from({ length: 11 }, () => ({ Datum: '1990-01-01' })) });
  await assert.rejects(build({ data, out, accept: true }), /living/); assert.ok(!existsSync(out));
});
test('and when a register is missing', async () => { await assert.rejects(build({ data: folder(), out: join(folder(), 'site') }), /births/); });
