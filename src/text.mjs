/* The text in the files: a row is a record with a tab between the cells. In the files by name, the records of a person
   are under a line with a # and the key. A line without a tab is a key, so no cell can be taken for one. */

/** @param {Map<string, string[]>} groups rows by key @returns {string} */
export const writeGroups = (groups) => [...groups].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, rows]) => `#${key}\n${rows.sort().join('\n')}`).join('\n');

/** @param {string} text @returns {Map<string, string[][]>} the cells of the rows by key */
export function readGroups(text) {
  /** @type {Map<string, string[][]>} */ const out = new Map();
  /** @type {string[][]} */ let rows = [];
  for (const line of text.split('\n')) { if (line.includes('\t')) rows.push(line.split('\t')); else out.set(line.slice(1), rows = []); }
  return out;
}
