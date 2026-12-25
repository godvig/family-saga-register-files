/* Files in the shape of Riksarkivet's, with made-up people, for the tests. */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Windows-1252, as Riksarkivet's files are. @param {string} text */
export const encode = (text) => Buffer.from([...text].map((c) => { const i = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'.indexOf(c); const n = c.codePointAt(0); if (i >= 0) return 0x80 + i; if (n > 255) throw new Error(`${c} is not in Windows-1252`); return n; }));
export const folder = () => mkdtempSync(join(tmpdir(), 'register-files-'));
/** A field as they write it: NULL when empty, in quotes when it has a semicolon or a quote. @param {string} v */
const field = (v) => (v === '' ? 'NULL' : /[;"]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

const COLUMNS = {
  births: 'Postid;Forsamling;Lan;SCBKOD;Datum;Datum_avser;Dopdatum;Fornamn;Fornamn_mod;Kon;Dodfodd;Fodelseort;Far_fornamn;Far_fornamn_mod;Far_efternamn;Far_efternamn_mod;Far_yrke;Far_ort;Mor_fornamn;Mor_fornamn_mod;Mor_efternamn;Mor_efternamn_mod;Mor_fodelsear_alder;Mor_ort;Dopvittne;Anm;Sida;Referenskod;Volym;BildID',
  marriages: 'Postid;Forsamling;Lan;SCBKOD;Datum;Datum_avser;Brudgum_fornamn;Brudgum_fornamn_mod;Brudgum_efternamn;Brudgum_efternamn_mod;Brudgum_alder;Brudgum_yrke;Brudgum_hemort;Brud_fornamn;Brud_fornamn_mod;Brud_efternamn;Brud_efternamn_mod;Brud_Alder;Brud_hemort;Anm;Sida;Referenskod;Volym;BildID',
  deaths: 'PostID;Forsamling;Lan;SCBKOD;Datum;Datum_avser;Fornamn;Fornamn_mod;Efternamn;Efternamn_mod;Yrke;Hemort;Kon;Civilstand;Alder;Ar;Manad;Dag;Dodsorsak;Anhorig_fornamn;Anhorig_fornamn_mod;Anhorig_efternamn;Anhorig_efternamn_mod;Anhorig_yrke;Anhorig_hemort;Anhorig_relation;Anm;Sida;Referenskod;Volym;BildID',
};
/** What a record has when the test says nothing else. */
const USUAL = {
  births: { Forsamling: 'Exempelby', Lan: 'Exempels län', SCBKOD: '128501', Datum: '1850-03-12', Datum_avser: 'Födelse', Fornamn: 'Anna', Kon: 'K', Far_fornamn: 'Nils', Far_efternamn: 'Olsson', Mor_fornamn: 'Kerstin', Mor_efternamn: 'Persdotter', Sida: '12', Referenskod: 'SE/XX/1', Volym: 'C:3', BildID: '00012345_00012' },
  marriages: { Forsamling: 'Exempelby', Lan: 'Exempels län', SCBKOD: '128501', Datum: '1850-10-20', Datum_avser: 'Vigsel', Brudgum_fornamn: 'Nils', Brudgum_efternamn: 'Olsson', Brud_fornamn: 'Kerstin', Brud_efternamn: 'Persdotter', Sida: '4', Referenskod: 'SE/XX/1', Volym: 'E:1', BildID: '00012346_00004' },
  deaths: { Forsamling: 'Exempelby', Lan: 'Exempels län', SCBKOD: '128501', Datum: '1890-01-05', Datum_avser: 'Död', Fornamn: 'Nils', Efternamn: 'Olsson', Kon: 'M', Ar: '70', Dodsorsak: 'påhittad orsak', Sida: '9', Referenskod: 'SE/XX/1', Volym: 'F:2', BildID: '00012347_00009' },
};
let next = 0;
/** One record, as the columns say. @param {'births'|'marriages'|'deaths'} register @param {Record<string,string>} [values] */
export const record = (register, values = {}) => ({ [COLUMNS[register].split(';')[0]]: String(++next), ...USUAL[register], ...values });
/** A file of a register. @param {string} dir @param {'births'|'marriages'|'deaths'} register @param {Record<string,string>[]} records @param {{name?:string, without?:string}} [opts] */
export function csvFile(dir, register, records, { name = `${register}.csv`, without = '' } = {}) {
  const columns = COLUMNS[register].split(';').filter((c) => c !== without), file = join(dir, name);
  writeFileSync(file, encode([columns.join(';'), ...records.map((r) => columns.map((c) => field(r[c] ?? '')).join(';'))].map((l) => `${l}\r\n`).join('')));
  return file;
}
/** A web server on this computer, for one test. @param {import('node:test').TestContext} t @param {(req:any, res:any)=>void} answer @returns {Promise<{url:string, asked:string[]}>} */
export async function serve(t, answer) {
  /** @type {string[]} */ const asked = [];
  const server = createServer((req, res) => { asked.push(`${req.method} ${req.url}`); answer(req, res); });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', () => ok(null)); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { url: `http://127.0.0.1:${/** @type {any} */ (server.address()).port}/`, asked };
}
