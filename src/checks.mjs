/* Compares the registers with what is known of them in source.json, so that a file that has changed its shape, or a
   mistake in here, stops the work instead of being published. */
import { LAST_YEAR } from './rows.mjs';

/** @typedef {{records:number, tooLate:number, empty:Record<string, number>}} Facts records that are published, records left out as too late, and per column the per cent that lack a value */

/** Counts the rows as they are made. @param {string[]} columns */
export function tally(columns) {
  const empty = columns.map(() => 0); let records = 0, tooLate = 0;
  return {
    /** @param {string[]|null} row null for a record that is left out */
    add(row) { if (!row) { tooLate++; return; } records++; for (let i = 0; i < empty.length; i++) if (!row[i]) empty[i]++; },
    /** @returns {Facts} */
    facts: () => ({ records, tooLate, empty: Object.fromEntries(columns.map((c, i) => [c, records ? Math.round(1000 * empty[i] / records) / 10 : 100])) }),
  };
}

/**
 * What is wrong, if anything. A `final` problem can not be accepted, the others can by somebody who has looked.
 * @param {string} register @param {Facts|undefined} before @param {Facts} now @returns {{text:string, final?:boolean}[]}
 */
export function problems(register, before, now) {
  /** @type {{text:string, final?:boolean}[]} */ const out = [];
  if (now.tooLate > 10) out.push({ text: `${register}: ${now.tooLate} records are later than ${LAST_YEAR[/** @type {'births'} */ (register)]}, where the register ends. They could be about the living`, final: true });
  if (!before) return out;
  if (now.records < before.records) out.push({ text: `${register}: ${now.records} records, there were ${before.records}` });
  for (const c of new Set([...Object.keys(before.empty), ...Object.keys(now.empty)])) {
    const was = before.empty[c], is = now.empty[c];
    if (was === undefined || is === undefined) out.push({ text: `${register}: the column ${c} is ${was === undefined ? 'new' : 'gone'}` });
    // The numbers have one decimal: more than one percentage point is 1.1 or more.
    else if (is - was > 1.05) out.push({ text: `${register}: ${c} is empty in ${is} % of the records, it was in ${was} %` });
  }
  return out;
}
