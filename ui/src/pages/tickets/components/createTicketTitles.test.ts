import { describe, expect, it } from 'vitest';
import { splitPastedTitles, titlesToCreate } from './createTicketTitles';

describe('titlesToCreate', () => {
  it('trims titles and leaves out blank rows, keeping row order', () => {
    expect(titlesToCreate(['  First ', '', '   ', 'Second'])).toEqual([
      'First',
      'Second',
    ]);
  });

  it('returns nothing when every row is blank', () => {
    expect(titlesToCreate(['', ' '])).toEqual([]);
  });

  it('keeps duplicate titles', () => {
    expect(titlesToCreate(['Same', 'Same'])).toEqual(['Same', 'Same']);
  });
});

describe('splitPastedTitles', () => {
  it('leaves a single line to the browser', () => {
    expect(splitPastedTitles('Paracetamol 500 mg tablet')).toBeUndefined();
  });

  it('gives one title per line for any line ending, dropping blank lines', () => {
    expect(splitPastedTitles('One\r\nTwo\n\n  Three  \rFour\n')).toEqual([
      'One',
      'Two',
      'Three',
      'Four',
    ]);
  });
});
