/* Downloads Riksarkivet's registers to data/, which git ignores, and unpacks them. A register has to be the one that
   source.json describes, because that is the one somebody has looked at. Needs the program unzip.
   Usage: npm run fetch [-- --new]      --new takes what Riksarkivet has now and writes what it is to source.json */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

/** @param {string} file */
async function sha256(file) { const h = createHash('sha256'); await pipeline(createReadStream(file), h); return h.digest('hex'); }

/**
 * @param {string} name what the register is called in data/ @param {{url:string, bytes:number, etag:string, sha256:string}} known @param {string} data
 * @param {{accept?:boolean, log?:(text:string)=>void}} [opts] accept: take another version than the known one
 */
export async function fetchRegister(name, known, data, { accept = false, log = () => {} } = {}) {
  const head = await fetch(known.url, { method: 'HEAD' });
  if (!head.ok) throw new Error(`${name}: the server answered ${head.status}`);
  const now = { url: known.url, bytes: Number(head.headers.get('content-length')), etag: head.headers.get('etag') || '', lastModified: head.headers.get('last-modified') || '', sha256: known.sha256 };
  const same = now.bytes === known.bytes && now.etag === known.etag;
  if (!same && !accept) throw new Error(`${name}: Riksarkivet has published another file: ${now.bytes} bytes, ETag ${now.etag}. The known one has ${known.bytes} bytes, ETag ${known.etag}`);

  const zip = join(data, `${name}.zip`), part = `${zip}.part`, dir = join(data, name);
  if (!same || !existsSync(zip) || await sha256(zip) !== known.sha256) {
    mkdirSync(data, { recursive: true });
    try {
      const res = await fetch(known.url);
      if (!res.ok || !res.body) throw new Error(`${name}: the server answered ${res.status}`);
      await pipeline(Readable.fromWeb(/** @type {any} */ (res.body)), createWriteStream(part));
      now.sha256 = await sha256(part);
      if (now.sha256 !== known.sha256 && !accept) throw new Error(`${name}: not the known file, although it has its size and ETag: sha256 ${now.sha256}`);
      renameSync(part, zip);
    } finally { rmSync(part, { force: true }); }
    rmSync(dir, { recursive: true, force: true });
    log(`${name}: fetched, ${now.bytes} bytes`);
  } else log(`${name}: already here`);
  // Unpacked into a folder of its own that is empty, so nothing from an earlier version is read.
  if (!existsSync(dir)) { mkdirSync(dir); execFileSync('unzip', ['-q', zip, '-d', dir]); }
  return now;
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('../', import.meta.url)), file = join(root, 'source.json'), source = JSON.parse(readFileSync(file, 'utf8')), accept = process.argv.includes('--new');
  try {
    for (const [name, known] of Object.entries(source.registers)) source.registers[name] = { ...known, ...await fetchRegister(name, known, join(root, 'data'), { accept, log: (t) => console.log(t) }) };
    if (accept) writeFileSync(file, `${JSON.stringify(source, null, 2)}\n`);
  } catch (e) { console.error(`Stopped.\n${e instanceof Error ? e.message : e}`); process.exitCode = 1; }
}
