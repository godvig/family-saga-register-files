import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fetchRegister } from '../src/fetch.mjs';
import { folder, serve } from './made-up.mjs';

/** A zip with one file in it. */
function zip(name, text) { const dir = folder(); writeFileSync(join(dir, name), text); execFileSync('zip', ['-q', 'x.zip', name], { cwd: dir }); return readFileSync(join(dir, 'x.zip')); }
const sha = (b) => createHash('sha256').update(b).digest('hex');
/** Riksarkivet's server with one register on it, and what is known of the register. */
async function archive(t, body, { etag = '"a:0"', status = 200 } = {}) {
  const { url, asked } = await serve(t, (req, res) => { res.writeHead(status, { 'content-length': body.length, etag, 'last-modified': 'Wed, 19 Jun 2024 11:24:53 GMT' }); res.end(req.method === 'HEAD' ? undefined : body); });
  return { asked, known: { url, bytes: body.length, etag: '"a:0"', sha256: sha(body) } };
}

test('fetches a register and unpacks it', async (t) => {
  const body = zip('a.csv', 'A;B'), { known, asked } = await archive(t, body), data = folder();
  assert.deepEqual(await fetchRegister('births', known, data), { ...known, lastModified: 'Wed, 19 Jun 2024 11:24:53 GMT' });
  assert.equal(readFileSync(join(data, 'births/a.csv'), 'utf8'), 'A;B'); assert.deepEqual(asked, ['HEAD /', 'GET /']);
});

test('does not fetch what is already here', async (t) => {
  const { known, asked } = await archive(t, zip('a.csv', 'A;B')), data = folder();
  await fetchRegister('births', known, data); await fetchRegister('births', known, data);
  assert.deepEqual(asked, ['HEAD /', 'GET /', 'HEAD /']); assert.deepEqual(readdirSync(join(data, 'births')), ['a.csv']);
});

test('stops before fetching when Riksarkivet has published something else', async (t) => {
  const body = zip('a.csv', 'A;B'), { known, asked } = await archive(t, body, { etag: '"b:0"' }), data = folder();
  await assert.rejects(fetchRegister('births', known, data), /births.*"b:0".*"a:0"/); assert.deepEqual(asked, ['HEAD /']); assert.ok(!existsSync(join(data, 'births')));
  await assert.rejects(fetchRegister('births', { ...known, etag: '"b:0"', bytes: 5 }, data), /births.*bytes/);
});

test('takes it when somebody has asked for the new one, and says what it is', async (t) => {
  const body = zip('new.csv', 'A;C'), { known } = await archive(t, body, { etag: '"b:0"' }), data = folder();
  mkdirSync(join(data, 'births')); writeFileSync(join(data, 'births/old.csv'), 'A;B');
  const now = await fetchRegister('births', { ...known, sha256: 'other', bytes: 5 }, data, { accept: true });
  assert.deepEqual([now.etag, now.bytes, now.sha256], ['"b:0"', body.length, sha(body)]);
  assert.deepEqual(readdirSync(join(data, 'births')), ['new.csv']);
});

test('stops when the file is not the known one although it says so', async (t) => {
  const { known } = await archive(t, zip('a.csv', 'A;B')), data = folder();
  await assert.rejects(fetchRegister('births', { ...known, sha256: 'other' }, data), /births.*sha256/); assert.deepEqual(readdirSync(data), []);
});

test('stops when the server does', async (t) => {
  const { known } = await archive(t, zip('a.csv', 'A;B'), { status: 503 }); await assert.rejects(fetchRegister('births', known, folder()), /births.*503/);
});
