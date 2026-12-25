/* Reads Riksarkivet's register files: text in Windows-1252 with semicolons, CRLF at the end of lines, the word NULL for
   an empty field, and a first line with the names of the columns. No record has a line break inside a field. */
import { closeSync, openSync, readSync } from 'node:fs';
import { basename } from 'node:path';

// Bytes 0x80–0x9f as Windows-1252 has them; the rest is the same as ISO-8859-1.
const C1 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

/** One line as fields. A field with a semicolon or a quote in it is in quotes, with "" for a quote. @param {string} line */
function fields(line) {
  if (!line.includes('"')) return line.split(';');
  const out = [];
  for (let i = 0; i <= line.length;) {
    let end = line.indexOf(';', i), v = '';
    if (line[i] === '"') {
      for (i++; i < line.length; i++) { if (line[i] !== '"') v += line[i]; else if (line[i + 1] === '"') { v += '"'; i++; } else break; }
      end = line.indexOf(';', i);
    } else v = line.slice(i, end < 0 ? undefined : end);
    out.push(v);
    if (end < 0) break;
    i = end + 1;
  }
  return out;
}

/** The lines of a file as fields, without holding the file in memory. @param {string} file @param {number} chunk bytes at a time */
function* lines(file, chunk) {
  const fd = openSync(file, 'r'), buffer = Buffer.allocUnsafe(chunk);
  let rest = '';
  try {
    for (let n; (n = readSync(fd, buffer, 0, chunk, null)) > 0;) {
      const all = (rest + buffer.toString('latin1', 0, n).replace(/[\u0080-\u009f]/g, (c) => C1[c.charCodeAt(0) - 0x80])).split('\n');
      rest = all.pop() || '';
      for (const l of all) yield fields(l.endsWith('\r') ? l.slice(0, -1) : l);
    }
    if (rest) yield fields(rest);
  } finally { closeSync(fd); }
}

/** Letters broken before the files were published: UTF-8 read as Windows-1252 (Ã© for é), and characters written as their code. */
const BROKEN = /[ÂÃ][\u0080-\u00bf€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/g;
/** @param {string} v */
function repair(v) {
  if (!/[ÂÃ]|&#x/.test(v)) return v;
  return v.replace(/&#x[0-9A-F]+;/gi, ' ')
    .replace(BROKEN, (m) => { const i = C1.indexOf(m[1]); return Buffer.from([m.charCodeAt(0), i >= 0 ? 0x80 + i : m.charCodeAt(1)]).toString('utf8'); })
    .replace(/\s+/g, ' ').trim();
}

/**
 * Every record in the files, as a function from the name of a column to its value ('' for nothing). Stops when a file
 * lacks a column that is needed.
 * @param {string[]} files @param {string[]} columns the ones that are needed @param {{chunk?:number}} [opts]
 * @returns {Generator<(column:string)=>string>}
 */
export function* readRecords(files, columns, { chunk = 1 << 24 } = {}) {
  for (const file of files) {
    const rows = lines(file, chunk), at = Object.fromEntries((rows.next().value || []).map((c, i) => [c.trim(), i]));
    const missing = columns.filter((c) => !Object.hasOwn(at, c));
    if (missing.length) throw new Error(`${basename(file)} has no column ${missing.join(', ')}`);
    for (const row of rows) yield (c) => { const v = (row[at[c]] || '').trim(); return v === 'NULL' ? '' : repair(v); };
  }
}
