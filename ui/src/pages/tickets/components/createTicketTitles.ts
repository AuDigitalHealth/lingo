/**
 * Helpers for the Create Ticket dialog's title rows (issue #2082). Kept apart from the component so
 * they can be unit tested.
 */

/** The titles to create, in row order: trimmed, with blank rows left out. */
export function titlesToCreate(rows: readonly string[]): string[] {
  return rows.map(row => row.trim()).filter(row => row !== '');
}

/**
 * Splits pasted text into one title per line, so a list copied from a spreadsheet or email becomes
 * one row per ticket. Blank lines are dropped. Returns `undefined` when the text is a single line,
 * so the paste can be left to the browser.
 */
export function splitPastedTitles(text: string): string[] | undefined {
  if (!/[\r\n]/.test(text)) return undefined;
  return titlesToCreate(text.split(/\r\n|\r|\n/));
}
