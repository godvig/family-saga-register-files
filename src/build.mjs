/* Makes the site: reads the registers in data/, and writes them to site/ as small files that can be fetched one by one.
   What the files look like is in the README. Stops, with nothing in site/, when the registers are not as source.json says.
   Usage: npm run build [-- --new]      --new accepts the registers as they are and writes what they are like to source.json */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { problems, tally } from './checks.mjs';
import { readRecords } from './csv.mjs';
import { FORMAT, WAYS, fileOf, periodOf, yearIn } from './names.mjs';
import { coveredYears } from './parishes.mjs';
import { COLUMNS, NEEDED, keysOf, parishCode, rowOf } from './rows.mjs';
import { writeGroups } from './text.mjs';

const compress = promisify(gzip), STATIC = fileURLToPath(new URL('../static/', import.meta.url));
/** @typedef {'births'|'marriages'|'deaths'} Register */
export const REGISTERS = /** @type {Register[]} */ (['births', 'marriages', 'deaths']);

/** Compresses files and writes them, a few at a time, so that a text does not have to exist before its turn. @param {string} root */
function store(root) {
  /** @type {Map<string, {bytes:number, hash:string}>} */ const files = new Map();
  /** @param {Iterable<[string, string]>} entries the path of a file and what is in it */
  const put = async (entries) => {
    const next = entries[Symbol.iterator]();
    await Promise.all(Array.from({ length: availableParallelism() }, async () => {
      for (let e = next.next(); !e.done; e = next.next()) {
        const [path, text] = e.value, data = await compress(text, { level: 9 }), file = join(root, path);
        // The hash is of the text, so it stays the same with another version of the compression.
        files.set(path, { bytes: data.length, hash: createHash('sha256').update(text).digest('hex') });
        mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, data);
      }
    }));
  };
  return { files, put, kB: (/** @type {string} */ path) => Math.ceil((files.get(path)?.bytes || 0) / 1000) };
}

/** Gives values numbers in the order they come, written in base 36: what stands for a parish or a volume in a row. */
function numbers() {
  /** @type {Map<string, number>} */ const at = new Map();
  return { all: () => [...at.keys()], of: (/** @type {string} */ v) => { let n = at.get(v); if (n === undefined) at.set(v, n = at.size); return n; } };
}
/** @template K, V @param {Map<K, V>} map @param {K} key @param {() => V} make @returns {V} */
const entry = (map, key, make) => { let v = map.get(key); if (v === undefined) map.set(key, v = make()); return v; };

/**
 * @param {{data:string, out:string, known?:Record<string, any>, accept?:boolean, today?:string, log?:(text:string)=>void}} opts where the registers
 *   are, where the site goes, what the registers were like before, and whether to go on when they are not
 * @returns {Promise<{folder:string, files:number, bytes:number, facts:Record<string, import('./checks.mjs').Facts>}>}
 */
export async function build({ data, out, known = {}, accept = false, today = new Date().toISOString().slice(0, 10), log = () => {} }) {
  const building = `${out}.building`, root = join(building, String(FORMAT), 'files');
  for (const dir of [out, building]) rmSync(dir, { recursive: true, force: true });
  try {
    const { files, put, kB } = store(root), counties = numbers();
    /** @type {Map<string, {name:string, code:string, county:number, at:number, years:Record<Register, Map<number, number>>}>} */ const parishes = new Map();
    const facts = /** @type {Record<string, import('./checks.mjs').Facts>} */ ({}), volumes = /** @type {Record<string, string[][]>} */ ({}), sizes = { name: {}, names: {}, parish: {} };

    for (const register of REGISTERS) {
      const dir = join(data, register), csv = existsSync(dir) ? readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.csv$/i.test(f)).sort() : [];
      if (!csv.length) throw new Error(`${register}: no files in ${dir}`);
      const count = tally(COLUMNS[register]), volume = numbers();
      /** @type {string[]} */ const rows = []; /** @type {Map<string, number[]>} */ const byParish = new Map();
      for (const g of readRecords(csv.map((f) => join(dir, f)), NEEDED[register])) {
        const code = parishCode(g('SCBKOD')), name = g('Forsamling');
        // One entry for each code and name: a code can have had several names, and a few records lack the code.
        const parish = entry(parishes, `${code}|${name}`, () => ({ name, code, county: counties.of(g('Lan')), at: parishes.size, years: { births: new Map(), marriages: new Map(), deaths: new Map() } }));
        const image = (/^(\d{8}|[A-Z]\d{7})(?=_|$)/.exec(g('BildID')) || [''])[0];
        const row = rowOf(register, g, { parish: parish.at.toString(36), volume: volume.of(`${g('Referenskod')}\t${g('Volym')}\t${image}`).toString(36) });
        count.add(row); if (!row) continue;
        const year = yearIn(row[0]), years = parish.years[register];
        if (year) years.set(year, (years.get(year) || 0) + 1);
        entry(byParish, `${code || 'none'}-${periodOf(year)}`, () => []).push(rows.push(row.join('\t')) - 1);
      }
      facts[register] = count.facts(); volumes[register] = volume.all().map((v) => v.split('\t'));
      const wrong = problems(register, known[register], facts[register]);
      for (const p of wrong) log(p.text);
      const stop = wrong.filter((p) => p.final || !accept);
      if (stop.length) throw new Error(stop.map((p) => p.text).join('\n'));

      await put((function* () { for (const [name, list] of byParish) yield /** @type {[string, string]} */ ([`parish/${register}/${name}.gz`, list.map((i) => rows[i]).sort().join('\n')]); })());
      const ofParish = sizes.parish[register] = {};
      for (const name of [...byParish.keys()].sort()) { const [code, period] = name.split('-'); (ofParish[code] ||= {})[period] = kB(`parish/${register}/${name}.gz`); }

      for (const [way, count] of Object.entries(WAYS)) {
        if (!way.startsWith(`${register}-`)) continue;
        /** @type {Map<number, Map<string, number[]>>} */ const byFile = new Map(); /** @type {Map<string, Set<string>>} */ const surnames = new Map();
        for (let i = 0; i < rows.length; i++) for (const key of keysOf(way, rows[i].split('\t'))) entry(entry(byFile, fileOf(key, count), () => new Map()), key, () => []).push(i);
        for (const keys of byFile.values()) for (const key of keys.keys()) { const [given, surname] = key.split('|'); entry(surnames, given, () => new Set()).add(surname); }
        await put((function* () { for (const [n, keys] of byFile) yield /** @type {[string, string]} */ ([`name/${way}/${n}.gz`, writeGroups(new Map([...keys].map(([key, list]) => [key, list.map((i) => rows[i])])))]); })());
        await put([[`names/${way}.gz`, [...surnames].sort(([a], [b]) => (a < b ? -1 : 1)).map(([given, all]) => `${given}\t${[...all].sort().join(' ')}`).join('\n')]]);
        sizes.name[way] = Array.from({ length: count }, (_, n) => kB(`name/${way}/${n}.gz`)); sizes.names[way] = kB(`names/${way}.gz`);
      }
      log(`${register}: ${facts[register].records} records, ${files.size} files so far`);
    }

    await put([['register.json.gz', JSON.stringify({ format: FORMAT, columns: COLUMNS, counties: counties.all(),
      parishes: [...parishes.values()].map((p) => [p.name, p.code, p.county, ...REGISTERS.map((r) => coveredYears(p.years[r]))]), volumes, sizes })]]);
    const all = createHash('sha256'), folder = ([...files].sort(([a], [b]) => (a < b ? -1 : 1)).forEach(([path, f]) => all.update(`${path} ${f.hash}\n`)), all.digest('hex').slice(0, 12));
    const total = { files: files.size, bytes: [...files.values()].reduce((n, f) => n + f.bytes, 0) };
    renameSync(root, join(building, String(FORMAT), folder));
    writeFileSync(join(building, String(FORMAT), 'current.json'), `${JSON.stringify({ format: FORMAT, folder, built: today, ...total, records: Object.fromEntries(REGISTERS.map((r) => [r, facts[r].records])) }, null, 1)}\n`);
    cpSync(STATIC, building, { recursive: true });
    renameSync(building, out);
    return { folder, ...total, facts };
  } finally { rmSync(building, { recursive: true, force: true }); }
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('../', import.meta.url)), file = join(root, 'source.json'), source = JSON.parse(readFileSync(file, 'utf8')), accept = process.argv.includes('--new'), started = Date.now();
  const known = Object.fromEntries(REGISTERS.filter((r) => source.registers[r].facts).map((r) => [r, source.registers[r].facts]));
  try {
    const { folder, files, bytes, facts } = await build({ data: join(root, 'data'), out: join(root, 'site'), known, accept, log: (t) => console.log(t) });
    if (accept) { for (const r of REGISTERS) source.registers[r].facts = facts[r]; writeFileSync(file, `${JSON.stringify(source, null, 2)}\n`); }
    console.log(`site/${FORMAT}/${folder}: ${files} files, ${(bytes / 1e6).toFixed(1)} MB, made in ${Math.round((Date.now() - started) / 1000)} s`);
  } catch (e) { console.error(`Stopped, nothing to publish.\n${e instanceof Error ? e.message : e}`); process.exitCode = 1; }
}
