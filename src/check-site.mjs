/* Checks a published site from the outside, the way the app reads it: that another site may read the files, that they come
   as they are, that a sample of them has what it should, and that it is the right version. Prints counts only.
   Usage: npm run check -- https://… [folder]      folder is the version that should be there; it is waited for */
import { gunzipSync } from 'node:zlib';
import { FORMAT, WAYS, fileOf } from './names.mjs';
import { COLUMNS } from './rows.mjs';
import { readGroups } from './text.mjs';

/** A few of the list, from the first to the last. @template T @param {T[]} list @returns {T[]} */
const some = (list, n = 3) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor(i * (list.length - 1) / (n - 1))]));

/** @param {string} address @param {{folder?:string, patience?:number, pause?:number}} [opts] folder: the version it should be. patience: how many milliseconds to wait for it, asking every `pause` */
export async function checkSite(address, { folder, patience = 0, pause = 15_000 } = {}) {
  const base = address.replace(/\/?$/, '/'), until = Date.now() + patience; let files = 0, bytes = 0;
  /** @param {string} path */
  const get = async (path) => {
    const res = await fetch(base + path), wrong = (/** @type {string} */ what) => new Error(`${path}: ${what}`);
    if (!res.ok) throw wrong(`the server answered ${res.status}`);
    if (res.headers.get('access-control-allow-origin') !== '*') throw wrong('no Access-Control-Allow-Origin, so the app may not read it');
    if (path.endsWith('.gz') && res.headers.get('content-encoding')) throw wrong(`sent with Content-Encoding ${res.headers.get('content-encoding')}, so the browser unpacks it before the app does`);
    const body = Buffer.from(await res.arrayBuffer()); files++; bytes += body.length;
    return body;
  };
  let current = JSON.parse(String(await get(`${FORMAT}/current.json`)));
  while (folder && current.folder !== folder) {
    if (Date.now() >= until) throw new Error(`the site has version ${current.folder}, not ${folder}`);
    await new Promise((ok) => { setTimeout(ok, pause); }); current = JSON.parse(String(await get(`${FORMAT}/current.json`)));
  }

  /** @param {string} path @param {number} [kB] what the register file says that it weighs */
  const text = async (path, kB) => {
    const body = await get(`${FORMAT}/${current.folder}/${path}`);
    if (kB !== undefined && Math.ceil(body.length / 1000) !== kB) throw new Error(`${path}: ${body.length} bytes, the register file says ${kB} kB`);
    return String(gunzipSync(body));
  };
  const info = JSON.parse(await text('register.json.gz'));
  if (info.format !== FORMAT || JSON.stringify(info.columns) !== JSON.stringify(COLUMNS)) throw new Error('register.json.gz: another format than the one in this code');
  let records = 0;
  /** @param {string} path @param {string} register @param {string[][]} rows */
  const check = (path, register, rows) => {
    const c = COLUMNS[/** @type {'births'} */ (register)], parish = c.indexOf('parish'), volume = c.indexOf('volume');
    for (const row of rows) {
      if (row.length !== c.length) throw new Error(`${path}: a row with ${row.length} cells instead of ${c.length}`);
      if (!info.parishes[parseInt(row[parish], 36)] || !info.volumes[register][parseInt(row[volume], 36)]) throw new Error(`${path}: a parish or a volume that is not in the register file`);
    }
    records += rows.length;
  };
  for (const [way, count] of Object.entries(WAYS)) {
    /** @type {number[]} */ const sizes = info.sizes.name[way]; const listed = new Set((await text(`names/${way}.gz`, info.sizes.names[way])).split('\n').map((l) => l.split('\t')[0]));
    for (const n of some(sizes.flatMap((kB, i) => (kB ? [i] : [])))) {
      const path = `name/${way}/${n}.gz`, groups = readGroups(await text(path, sizes[n]));
      for (const [key, rows] of groups) {
        if (fileOf(key, count) !== n) throw new Error(`${path}: somebody who belongs in another file`);
        if (!listed.has(key.split('|')[0])) throw new Error(`${path}: a name that is not in names/${way}.gz`);
        check(path, way.split('-')[0], rows);
      }
    }
  }
  for (const register of Object.keys(COLUMNS)) {
    const all = Object.entries(info.sizes.parish[register]).flatMap(([code, periods]) => Object.entries(periods).map(([period, kB]) => /** @type {[string, number]} */ ([`parish/${register}/${code}-${period}.gz`, kB])));
    for (const [path, kB] of some(all)) check(path, register, (await text(path, kB)).split('\n').map((l) => l.split('\t')));
  }
  return { folder: /** @type {string} */ (current.folder), files, bytes, records };
}

if (import.meta.main) {
  const [address, folder] = process.argv.slice(2);
  try {
    if (!address) throw new Error('Usage: npm run check -- https://… [folder]');
    const r = await checkSite(address, { folder, patience: 12 * 60_000 });
    console.log(`${address} has version ${r.folder}. Read ${r.files} files, ${Math.round(r.bytes / 1000)} kB with ${r.records} records: all as they should be`);
  } catch (e) { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }
}
