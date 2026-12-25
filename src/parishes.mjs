/* Which years a register covers in a parish. The app uses it to search only where there is something to find, and to say
   so where there is not. */

/** A gap this many records long is a real one: books that are lost or not registered. A shorter one can be chance. */
const GAP = 10;
/** A stretch of years with fewer records than this is a slip of the pen in a year or a parish, not a register. */
const FEWEST = 20;

/** @param {Map<number, number>} records how many records there are, by year @returns {[number, number][]} from and to */
export function coveredYears(records) {
  const years = [...records.keys()].sort((a, b) => a - b), aYear = [...records.values()].reduce((a, b) => a + b, 0) / years.length;
  /** @type {[number, number, number][]} */ const out = [];
  for (const y of years) {
    const last = out.at(-1), n = records.get(y) || 0;
    if (last && (y - last[1] - 1) * aYear < GAP) { last[1] = y; last[2] += n; } else out.push([y, y, n]);
  }
  return out.filter(([, , n]) => n >= FEWEST).map(([from, to]) => [from, to]);
}
