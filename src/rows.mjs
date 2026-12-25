/* What is published of each record: enough to find it, to judge whether it is the right one, and to cite it. Left out:
   the cause of death, godparents and notes in every record, and the relatives of the ones who died latest, because they
   may have been children then. */
import { fold, personKey } from './names.mjs';

/** The last year in each register, as Riksarkivet describes them. A later year is a mistake, or somebody who may be alive. */
export const LAST_YEAR = { births: 1914, marriages: 1929, deaths: 1951 };
/** From this year nothing is said about a relative of the one who died. */
const RELATIVES_BEFORE = 1922;

const spelt = (/** @type {string[]} */ names) => names.map((n) => `${n}Mod`);
/** The columns, in the order they are in the files. …Mod is Riksarkivet's normalised spelling of a name. */
export const COLUMNS = {
  births: ['date', 'kind', 'parish', 'child', 'sex', 'fatherGiven', 'fatherSurname', 'motherGiven', 'motherSurname', ...spelt(['child', 'fatherGiven', 'fatherSurname', 'motherGiven', 'motherSurname']),
    'id', 'place', 'fatherJob', 'motherAge', 'stillborn', 'volume', 'page', 'image'],
  marriages: ['date', 'kind', 'parish', 'groomGiven', 'groomSurname', 'brideGiven', 'brideSurname', 'groomAge', 'brideAge', ...spelt(['groomGiven', 'groomSurname', 'brideGiven', 'brideSurname']),
    'id', 'groomPlace', 'bridePlace', 'groomJob', 'volume', 'page', 'image'],
  deaths: ['date', 'kind', 'parish', 'given', 'surname', 'sex', 'age', 'relativeGiven', 'relativeSurname', 'relation', ...spelt(['given', 'surname', 'relativeGiven', 'relativeSurname']),
    'id', 'civil', 'place', 'job', 'volume', 'page', 'image'],
};

const VOLUME = ['Referenskod', 'Volym', 'BildID'], PARISH = ['Forsamling', 'Lan', 'SCBKOD'], names = (/** @type {string[]} */ ...n) => n.flatMap((x) => [x, `${x}_mod`]);
/** The columns of Riksarkivet's files that are read. All of them have to be there. */
export const NEEDED = {
  births: ['Postid', 'Datum', 'Datum_avser', 'Kon', 'Dodfodd', 'Fodelseort', 'Far_ort', 'Mor_ort', 'Far_yrke', 'Mor_fodelsear_alder', 'Sida', ...names('Fornamn', 'Far_fornamn', 'Far_efternamn', 'Mor_fornamn', 'Mor_efternamn'), ...PARISH, ...VOLUME],
  marriages: ['Postid', 'Datum', 'Datum_avser', 'Brudgum_alder', 'Brud_Alder', 'Brudgum_hemort', 'Brud_hemort', 'Brudgum_yrke', 'Sida', ...names('Brudgum_fornamn', 'Brudgum_efternamn', 'Brud_fornamn', 'Brud_efternamn'), ...PARISH, ...VOLUME],
  deaths: ['PostID', 'Datum', 'Datum_avser', 'Kon', 'Civilstand', 'Hemort', 'Yrke', 'Alder', 'Ar', 'Manad', 'Dag', 'Anhorig_relation', 'Sida', ...names('Fornamn', 'Efternamn', 'Anhorig_fornamn', 'Anhorig_efternamn'), ...PARISH, ...VOLUME],
};

/** What the date is a date of: nothing for the birth, marriage or death itself, ? when the register does not say, o for something else (a will, a certificate). */
const KINDS = { födelse: '', vigsel: '', död: '', dop: 'd', begravning: 'b', lysning: 'l', trolovning: 't', '': '?', 'ej angivet': '?' };
const kind = (/** @type {string} */ v) => KINDS[/** @type {'dop'} */ (v.toLowerCase())] ?? 'o';

/** Words for a relation, also at the end of a longer one (Arbetarhustru), and words that lead to somebody else's name. */
const RELATION = /(hustrun?|änkan?|enkan?|änkling|enkling|änkeman|enkeman|maka|make|son|dotter|dtr|barn|fru|mor|moder|far|fader|bror|broder|syster)(?!\p{L})|(?<!\p{L})(till|hos|efter|åt|med)(?!\p{L})/iu;
/** A capital letter after the first word: most likely a name. */
const NAME_INSIDE = /\s\p{Lu}/u;

/** Age at death: years, or months (3m) or days (12d) for a small child, or a date of birth. @param {(c:string)=>string} g */
function age(g) {
  const written = g('Alder'), years = (/^(\d{1,3})\s*å/.exec(written) || [])[1], number = (/** @type {string} */ c) => /^\d+$/.test(g(c));
  if (/^\d{1,3}$/.test(g('Ar')) && g('Ar') !== '0') return g('Ar');
  if (/^\d{4}(-|$)/.test(written)) return written;
  if (years && years !== '0') return years;
  return number('Manad') && g('Manad') !== '0' ? `${g('Manad')}m` : number('Dag') ? `${g('Dag')}d` : g('Ar') || written;
}
/** The number of the image in its volume. @param {string} id */
const image = (id) => { const m = /_(\d{5})$/.exec(id); return m ? String(Number(m[1])) : ''; };
const folded = (/** @type {string} */ v) => v.split(/\s+/).map(fold).join(' ');

/** The six digits of a parish code, or nothing. The files leave out a zero in front and can have a letter after. @param {string} code */
export const parishCode = (code) => { const m = /^\d{5,6}/.exec(code); return m ? m[0].padStart(6, '0') : ''; };

/**
 * A record as the cells in COLUMNS, or null for one that is left out. The parish and the volume are given as what
 * stands for them in the lists of the register file.
 * @param {'births'|'marriages'|'deaths'} register @param {(column:string)=>string} g @param {{parish:string, volume:string}} at @returns {string[]|null}
 */
export function rowOf(register, g, { parish, volume }) {
  const date = g('Datum'), year = Number((/^\d{4}/.exec(date) || ['0'])[0]);
  if (year > LAST_YEAR[register]) return null;
  /** The names as written, and the normalised ones where they are looked up as something else. */
  const mods = (/** @type {string[]} */ columns) => columns.map((c) => { const m = g(`${c}_mod`); return m && folded(m) !== folded(g(c)) ? m : ''; });
  const start = [date, kind(g('Datum_avser')), parish], end = [volume, g('Sida'), image(g('BildID'))];
  let row;
  if (register === 'births') {
    const people = ['Fornamn', 'Far_fornamn', 'Far_efternamn', 'Mor_fornamn', 'Mor_efternamn'];
    row = [...start, g('Fornamn'), g('Kon'), ...people.slice(1).map(g), ...mods(people), g('Postid'), g('Far_ort') || g('Mor_ort') || g('Fodelseort'), g('Far_yrke'), g('Mor_fodelsear_alder'), g('Dodfodd') ? 'x' : '', ...end];
  } else if (register === 'marriages') {
    const people = ['Brudgum_fornamn', 'Brudgum_efternamn', 'Brud_fornamn', 'Brud_efternamn'];
    row = [...start, ...people.map(g), g('Brudgum_alder'), g('Brud_Alder'), ...mods(people), g('Postid'), g('Brudgum_hemort'), g('Brud_hemort'), g('Brudgum_yrke'), ...end];
  } else {
    // Without a year nobody can tell that it is long ago.
    const late = !year || year >= RELATIVES_BEFORE, own = ['Fornamn', 'Efternamn'], relative = ['Anhorig_fornamn', 'Anhorig_efternamn'], job = g('Yrke');
    row = [...start, ...own.map(g), g('Kon'), age(g), ...(late ? ['', '', ''] : [...relative, 'Anhorig_relation'].map(g)), ...mods(own), ...(late ? ['', ''] : mods(relative)),
      g('PostID'), g('Civilstand'), g('Hemort'), late && (RELATION.test(job) || NAME_INSIDE.test(job)) ? '' : job, ...end];
  }
  return row.map((v) => v.replace(/\s+/g, ' '));
}

const WHO = { 'births-father': ['fatherGiven', 'fatherSurname'], 'births-mother': ['motherGiven', 'motherSurname'], 'marriages-groom': ['groomGiven', 'groomSurname'], 'marriages-bride': ['brideGiven', 'brideSurname'], 'deaths-own': ['given', 'surname'], 'deaths-relative': ['relativeGiven', 'relativeSurname'] };
/** Per way to look a record up: the places in the row of the given name and the surname, as written and as normalised. */
const PLACES = Object.fromEntries(Object.entries(WHO).map(([way, who]) => { const c = COLUMNS[/** @type {'births'} */ (way.split('-')[0])]; return [way, [...who, ...spelt(who)].map((n) => c.indexOf(n))]; }));
/** What a record is looked up by, in one of the ways: the name as written and the normalised one, where they differ. @param {string} way @param {string[]} row */
export function keysOf(way, row) {
  const [given, surname, givenMod, surnameMod] = PLACES[way].map((i) => row[i]);
  return [...new Set([personKey(given, surname), personKey(givenMod || given, surnameMod || surname)])].filter(Boolean);
}
