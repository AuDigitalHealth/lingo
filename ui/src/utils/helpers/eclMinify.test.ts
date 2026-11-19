///
/// Copyright 2024 Australian Digital Health Agency ABN 84 425 496 912.
///
/// Licensed under the Apache License, Version 2.0 (the "License");
/// you may not use this file except in compliance with the License.
/// You may obtain a copy of the License at
///
///   http://www.apache.org/licenses/LICENSE-2.0
///
/// Unless required by applicable law or agreed to in writing, software
/// distributed under the License is distributed on an "AS IS" BASIS,
/// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
/// See the License for the specific language governing permissions and
/// limitations under the License.
///

import { describe, expect, it } from 'vitest';
import { canonicalise, parseECL } from '@aehrc/ecl-core';
import { minifyEcl } from './eclMinify';

// Characters that must never reach an RF2 file.
const RF2_UNSAFE = /[\t\r\n\p{Cc}]/u;

describe('minifyEcl', () => {
  it('removes piped terms', () => {
    expect(minifyEcl('<< 404684003 |Clinical finding|')).toBe('<<404684003');
  });

  it('keeps one space after OR where a removed term stood', () => {
    expect(minifyEcl('<< 404684003|Clinical finding|OR << 71388002')).toBe(
      '<<404684003 OR <<71388002',
    );
  });

  it('removes optional whitespace and line breaks', () => {
    expect(
      minifyEcl(
        '( << 404684003 :\r\n\t{ 363698007 = << 39057004 ,\n 116676008 = << 415582006 } )',
      ),
    ).toBe('(<<404684003:{363698007=<<39057004,116676008=<<415582006})');
  });

  it('keeps term filters, including the spacing inside the string', () => {
    expect(
      minifyEcl('<< 404684003 {{ term = "heart  attack |not a term|" }}'),
    ).toBe('<<404684003{{term="heart  attack |not a term|"}}');
  });

  it('replaces a line break inside a term filter string with a space', () => {
    expect(minifyEcl('<< 404684003 {{ term = "heart\nattack" }}')).toBe(
      '<<404684003{{term="heart attack"}}',
    );
  });

  it('keeps block comments, with their whitespace collapsed', () => {
    expect(
      minifyEcl('/* Excluded items:\n\t keep |this| */\n<< 404684003 |x|'),
    ).toBe('/* Excluded items: keep |this| */<<404684003');
  });

  it('leaves invalid ECL for Snowstorm to reject, on one line', () => {
    expect(minifyEcl('  << 404684003\n OR  ')).toBe('<< 404684003  OR');
  });

  // ecl-core takes about a second to parse a term with no closing pipe, and
  // minifyExpression parses invalid ECL twice; CI agents are several times
  // slower than a laptop, so this one gets a longer time limit.
  it(
    'leaves an unclosed term for Snowstorm to reject',
    { timeout: 30_000 },
    () => {
      expect(minifyEcl('<< 404684003 |unclosed')).toBe(
        '<< 404684003 |unclosed',
      );
    },
  );

  it('returns an empty string for blank input', () => {
    expect(minifyEcl(' \n\t ')).toBe('');
  });
});

describe('minifyEcl round trip', () => {
  const expressions = [
    '<< 404684003 |Clinical finding|',
    `(<< 404684003 |Clinical finding| :
       { 363698007 |Finding site| = << 39057004 |Pulmonary valve structure|,
         116676008 |Associated morphology| = << 415582006 |Stenosis| })
     OR << 71388002 |Procedure|`,
    '<< 373873005 |Pharmaceutical product| : 411116001 = ( << 385055001 MINUS << 421026006 )',
    '<< 373873005 : [1..*] 411116001 != << 385055001',
    '<< 373873005 . 411116001',
    '^ 1545561000168103 |List of Excluded Medicinal Items reference set| AND << 763158003',
    '<< 404684003 {{ term = "heart  attack", language = en }}',
    '<< 404684003 {{ +HISTORY-MIN }}',
    '/* A comment */ << 404684003 |Clinical finding|',
    // The ticket's test: a large set of simple expressions joined with OR,
    // with piped terms, a term filter and a block comment.
    largeOrExpression(),
  ];

  it.each(expressions)('stays valid, RF2 safe and equivalent: %s', ecl => {
    expect(parseECL(ecl).errors).toEqual([]);

    const minified = minifyEcl(ecl);

    expect(minified).not.toMatch(RF2_UNSAFE);
    expect(stripCommentsAndStrings(minified)).not.toContain('|');
    expect(parseECL(minified).errors).toEqual([]);
    expect(canonicalForm(minified)).toBe(canonicalForm(ecl));
    expect(minifyEcl(minified)).toBe(minified);
  });
});

const SAMPLE_IDS = [
  '404684003',
  '71388002',
  '373873005',
  '763158003',
  '385055001',
  '39057004',
  '415582006',
  '421026006',
];

function largeOrExpression(): string {
  const items = Array.from(
    { length: 120 },
    (_, n) => `<< ${SAMPLE_IDS[n % SAMPLE_IDS.length]} |Item ${n}|`,
  );
  return [
    '/* Medicines for brand consideration */',
    [...items, '<< 404684003 {{ term = "pain" }}'].join('\n  OR '),
  ].join('\n');
}

function stripCommentsAndStrings(ecl: string): string {
  return ecl
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/"(?:\\.|[^"\\])*"/gu, '');
}

/**
 * ecl-core's canonical form, with the spacing inside `{{ }}` removed:
 * canonicalise() copies filter blocks as written, so without this
 * `{{ term = "x" }}` and `{{term="x"}}` would look different.
 */
function canonicalForm(ecl: string): string {
  return canonicalise(ecl)
    .split('{{')
    .map((part, i) => {
      if (i === 0) return part;
      const end = part.indexOf('}}');
      return part.slice(0, end).replace(/\s+/gu, '') + part.slice(end);
    })
    .join('{{');
}
