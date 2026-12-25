import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { build } from '../src/build.mjs';
import { checkSite } from '../src/check-site.mjs';
import { csvFile, folder, record, serve } from './made-up.mjs';

let made, name;
before(async () => {
  const data = folder(), given = ['Nils', 'Per', 'Olof', 'Anders', 'Sven', 'Jöns', 'Måns', 'Lars'];
  for (const r of ['births', 'marriages', 'deaths']) { mkdirSync(join(data, r)); csvFile(join(data, r), r, given.map((n, i) => record(r, { Far_fornamn: n, Fornamn: n, Brudgum_fornamn: n, Datum: `${1700 + 25 * i}-01-01` }))); }
  made = join(folder(), 'site'); name = (await build({ data, out: made })).folder;
});
/** The made-up site on a server that answers as GitHub Pages does. @param {(s:{dir:string, headers:Record<string, string>})=>void} [change] */
async function published(t, change = () => {}) {
  const dir = join(folder(), 'site'), s = { dir, headers: { 'access-control-allow-origin': '*' } }; cpSync(made, dir, { recursive: true }); change(s);
  return serve(t, (req, res) => {
    const file = join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!existsSync(file) || req.url.endsWith('/')) { res.writeHead(404, s.headers); res.end('no'); return; }
    res.writeHead(200, { ...s.headers, 'content-type': file.endsWith('.gz') ? 'application/gzip' : 'application/json' }); res.end(readFileSync(file));
  });
}

test('a site that is as it should be passes', async (t) => {
  const { url, asked } = await published(t), r = await checkSite(url, { folder: name });
  assert.equal(r.folder, name); assert.ok(r.files > 10, `${r.files} files`); assert.equal(r.files, asked.length); assert.ok(r.bytes > 1000);
});
test('the address can be without a slash at the end', async (t) => { assert.equal((await checkSite((await published(t)).url.slice(0, -1))).folder, name); });

test('another site than the app may not read the files without permission', async (t) => {
  await assert.rejects(checkSite((await published(t, (s) => { s.headers = {}; })).url), /current\.json.*Access-Control-Allow-Origin/);
});
test('the files must not be unpacked on the way', async (t) => {
  // The browser would then get the text, and unpack it once more.
  const { url } = await serve(t, (req, res) => { const f = join(made, req.url); res.writeHead(200, { 'access-control-allow-origin': '*', ...(f.endsWith('.gz') ? { 'content-encoding': 'gzip' } : {}) }); res.end(readFileSync(f)); });
  await assert.rejects(checkSite(url), /register\.json\.gz.*Content-Encoding/);
});
test('it has to be the version that was made, not the one before', async (t) => {
  await assert.rejects(checkSite((await published(t)).url, { folder: 'another' }), new RegExp(`${name}.*another`));
});
test('it waits a while for the new version, as copies of the old one are given out for some minutes', async (t) => {
  let times = 0; const old = JSON.stringify({ format: 1, folder: 'old' });
  const { url } = await serve(t, (req, res) => { res.writeHead(200, { 'access-control-allow-origin': '*' }); res.end(req.url.startsWith('/1/current.json') && ++times < 3 ? old : readFileSync(join(made, new URL(req.url, 'http://x').pathname))); });
  assert.equal((await checkSite(url, { folder: name, patience: 5000, pause: 1 })).folder, name); assert.equal(times, 3);
});
test('a missing file is found', async (t) => {
  const { url } = await published(t, (s) => { cpSync(join(s.dir, '1', name, 'register.json.gz'), join(s.dir, 'x')); writeFileSync(join(s.dir, '1/current.json'), JSON.stringify({ format: 1, folder: 'gone' })); });
  await assert.rejects(checkSite(url), /gone\/register\.json\.gz.*404/);
});
test('a person in the wrong file is found, as the app would never look there', async (t) => {
  // Every file gets what is in the next one.
  const { url } = await published(t, (s) => { const dir = join(s.dir, '1', name, 'name/births-father'), files = readdirSync(dir), was = files.map((f) => readFileSync(join(dir, f))); files.forEach((f, i) => writeFileSync(join(dir, f), was[(i + 1) % files.length])); });
  await assert.rejects(checkSite(url), /births-father.*another file/);
});
test('a file that is larger than the app has been told is found', async (t) => {
  const { url } = await published(t, (s) => { const f = join(s.dir, '1', name, 'names/births-father.gz'); writeFileSync(f, Buffer.concat([readFileSync(f), Buffer.alloc(2000)])); });
  await assert.rejects(checkSite(url), /names\/births-father\.gz.*bytes.*1 kB/);
});
test('a row with a cell too many is found', async (t) => {
  const { url } = await published(t, (s) => { const dir = join(s.dir, '1', name, 'parish/deaths'); for (const f of readdirSync(dir)) writeFileSync(join(dir, f), gzipSync('1850-01-01\tx')); });
  await assert.rejects(checkSite(url), /parish\/deaths.*cells/);
});
