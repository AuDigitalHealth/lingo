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
import {
  affectedConceptsText,
  compareFailures,
  conceptIdOf,
  failingSinceLabel,
  groupsForAssertion,
  historySlots,
  parseRvfFailures,
  parseRvfReport,
  runLabel,
  sinceRank,
  sortFindings,
} from './rvfParser';

/**
 * Shapes here are taken from the daily build report on the NCTS server - run 1795119535906, 1,511
 * assertions with 8 failures and 10 warnings. The parser reads a large document from another
 * system, so what is pinned here is mostly what it does when a field is missing, renamed or
 * carries a sentinel: a blank cell is an acceptable answer, a blank page is not.
 */

const report = (overrides: Record<string, unknown> = {}) => ({
  status: 'COMPLETE',
  rvfValidationResult: {
    startTime: 'Nov 16, 2026, 8:19:50 PM',
    endTime: 'Nov 16, 2026, 8:28:17 PM',
    totalRF2FilesLoaded: 0,
    validationConfig: {
      testFileName:
        'SnomedCT_ManagedServiceAU_DAILYBUILD_BETA_AU1000036_20261130T120000Z.zip',
      groupsList: ['amtv4', 'AustralianEdition'],
    },
    reportSummary: {
      SQL: 'Validations executed. Failures count: 7',
      MRCM: 'Validations executed. Failures count: 1',
      TRACEABILITY: 'Validations are disabled.',
    },
    TestResult: {
      totalTestsRun: 1511,
      totalFailures: 8,
      totalWarnings: 10,
      totalSkips: 0,
      totalTestsIncomplete: 0,
      timeTakenInSeconds: 2940,
      assertionsFailed: [
        {
          assertionUuid: 'd1c0e34d-eb78-f6a4-9e6e-6c4b96ecad85',
          testType: 'SQL',
          testCategory: 'amtv4',
          assertionText:
            'All active members of AUEDRS simple type refsets are active.sql',
          failureCount: 511,
          firstNInstances: [
            {
              componentId: '733354000',
              detail: 'All active members of AUEDRS simple type refsets',
            },
          ],
        },
      ],
      assertionsWarning: [
        {
          assertionUuid: 'aaaa1111-0000-0000-0000-000000000000',
          testType: 'DROOL_RULES',
          assertionText: 'Active terms sharing first word…',
          failureCount: 91,
          firstNInstances: [],
        },
      ],
    },
    ...((overrides.rvfValidationResult as object) ?? {}),
  },
  ...overrides,
});

describe('parseRvfReport', () => {
  it('reads the headline figures of a real daily build', () => {
    const parsed = parseRvfReport(report(), '1795119535906', 'ncts-20261130');

    expect(parsed.runId).toBe('1795119535906');
    expect(parsed.storageLocation).toBe('ncts-20261130');
    expect(parsed.status).toBe('COMPLETE');
    expect(parsed.testFileName).toContain('DAILYBUILD_BETA');
    expect(parsed.counts.testsRun).toBe(1511);
    expect(parsed.counts.failures).toBe(8);
    expect(parsed.counts.warnings).toBe(10);
    expect(parsed.timeTakenSeconds).toBe(2940);
    expect(parsed.groups).toEqual(['amtv4', 'AustralianEdition']);
  });

  it('works out the pass rate to one decimal place', () => {
    // 1511 run, 8 failed, 10 warned -> 1493 passed -> 98.8%
    expect(parseRvfReport(report(), '1').counts.passRate).toBe(98.8);
  });

  it('reports a pass rate of zero rather than dividing by it', () => {
    const empty = parseRvfReport(
      { rvfValidationResult: { TestResult: { totalTestsRun: 0 } } },
      '1',
    );
    expect(empty.counts.passRate).toBe(0);
  });

  it('separates failures from warnings', () => {
    const parsed = parseRvfReport(report(), '1');

    expect(parsed.failures).toHaveLength(1);
    expect(parsed.warnings).toHaveLength(1);
    expect(parsed.failures[0].type).toBe('SQL');
    expect(parsed.warnings[0].type).toBe('DROOL_RULES');
  });

  it('reads an assertion and the sample rows it carries', () => {
    const [failure] = parseRvfReport(report(), '1').failures;

    expect(failure.uuid).toBe('d1c0e34d-eb78-f6a4-9e6e-6c4b96ecad85');
    expect(failure.text).toContain('AUEDRS');
    expect(failure.failureCount).toBe(511);
    expect(failure.instances).toHaveLength(1);
    expect(failure.instances[0].componentId).toBe('733354000');
  });

  it('treats a failure count of -1 as an assertion that never completed', () => {
    // RVF's sentinel. Printed as a count it would read as nonsense, and counted it would make the
    // totals disagree with the report it came from.
    const raw = report();
    raw.rvfValidationResult.TestResult.assertionsFailed[0].failureCount = -1;

    const [failure] = parseRvfReport(raw, '1').failures;

    expect(failure.neverCompleted).toBe(true);
    expect(failure.failureCount).toBe(0);
  });

  it('keeps the per-phase summary as RVF words it', () => {
    const parsed = parseRvfReport(report(), '1');

    expect(parsed.phaseSummary.SQL).toContain('Failures count: 7');
    expect(parsed.phaseSummary.TRACEABILITY).toBe('Validations are disabled.');
  });

  it('survives a report with nothing in it', () => {
    const parsed = parseRvfReport({}, '1');

    expect(parsed.counts.testsRun).toBe(0);
    expect(parsed.failures).toEqual([]);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.groups).toEqual([]);
  });

  it('survives a report that is not an object at all', () => {
    // A field that moves should cost a blank cell, not a blank page.
    expect(() => parseRvfReport(null, '1')).not.toThrow();
    expect(() => parseRvfReport('not json', '1')).not.toThrow();
    expect(parseRvfReport([], '1').counts.failures).toBe(0);
  });

  it('copes with an assertion missing every optional field', () => {
    const [failure] = parseRvfReport(
      {
        rvfValidationResult: { TestResult: { assertionsFailed: [{}] } },
      },
      '1',
    ).failures;

    expect(failure.uuid).toBeUndefined();
    expect(failure.failureCount).toBe(0);
    expect(failure.instances).toEqual([]);
  });
});

describe('parseRvfFailures', () => {
  it('reads a bare array of rows', () => {
    const rows = parseRvfFailures([
      {
        conceptId: '267207004',
        componentId: 'dabfe68d',
        detail: 'Reference component id…',
      },
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].conceptId).toBe('267207004');
    expect(rows[0].componentId).toBe('dabfe68d');
  });

  it('reads rows wrapped in an object', () => {
    // The endpoint is documented as returning anything, so neither shape is assumed.
    expect(parseRvfFailures({ rows: [{ componentId: '1' }] })).toHaveLength(1);
    expect(parseRvfFailures({ items: [{ componentId: '1' }] })).toHaveLength(1);
  });

  it('keeps a row that names no concept', () => {
    // Over half the rows in a real daily build have no conceptId at all.
    const [row] = parseRvfFailures([{ componentId: '733354000' }]);

    expect(row.componentId).toBe('733354000');
    expect(row.conceptId).toBeUndefined();
  });

  it('keeps an FSN where RVF supplied one', () => {
    // Drools and MRCM rows carry one; nothing else does.
    const [row] = parseRvfFailures([
      { conceptId: '81257011000036108', conceptFsn: 'Mannitol 0 mg powder' },
    ]);

    expect(row.conceptFsn).toBe('Mannitol 0 mg powder');
  });

  it('returns nothing for an answer it cannot read', () => {
    expect(parseRvfFailures(null)).toEqual([]);
    expect(parseRvfFailures({})).toEqual([]);
    expect(parseRvfFailures('nope')).toEqual([]);
  });
});

describe('groupsForAssertion', () => {
  const corpus = {
    'd1c0e34d-eb78-f6a4-9e6e-6c4b96ecad85': ['amtv4', 'never-run-group'],
    bbbb2222: ['component-centric-validation', 'AustralianEdition'],
    cccc3333: [],
  };

  it('narrows to the groups the run actually used', () => {
    // An assertion can sit in groups this run never executed; listing those would suggest it was
    // checked against them.
    expect(
      groupsForAssertion(corpus, 'd1c0e34d-eb78-f6a4-9e6e-6c4b96ecad85', [
        'amtv4',
        'AustralianEdition',
      ]),
    ).toEqual(['amtv4']);
  });

  it('returns several groups where an assertion belongs to several', () => {
    expect(
      groupsForAssertion(corpus, 'bbbb2222', [
        'component-centric-validation',
        'AustralianEdition',
        'amtv4',
      ]),
    ).toEqual(['component-centric-validation', 'AustralianEdition']);
  });

  it('matches regardless of case, so a case difference cannot lose the join', () => {
    expect(
      groupsForAssertion(corpus, 'BBBB2222', ['AustralianEdition']),
    ).toEqual(['AustralianEdition']);
  });

  it('returns every group when the run names none', () => {
    expect(groupsForAssertion(corpus, 'bbbb2222', [])).toEqual([
      'component-centric-validation',
      'AustralianEdition',
    ]);
  });

  it('returns nothing for an assertion the corpus does not place in a group', () => {
    expect(groupsForAssertion(corpus, 'cccc3333', ['amtv4'])).toEqual([]);
  });

  it('returns nothing for an assertion the corpus has never heard of', () => {
    // Ordinary: a corpus moves when one is published, so an older run can carry assertions it no
    // longer describes.
    expect(groupsForAssertion(corpus, 'unknown-uuid', ['amtv4'])).toEqual([]);
  });

  it('returns nothing when the corpus could not be fetched', () => {
    expect(groupsForAssertion(undefined, 'bbbb2222', ['amtv4'])).toEqual([]);
    expect(groupsForAssertion({}, 'bbbb2222', ['amtv4'])).toEqual([]);
  });

  it('returns nothing for an assertion with no uuid', () => {
    expect(groupsForAssertion(corpus, undefined, ['amtv4'])).toEqual([]);
  });
});

describe('conceptIdOf', () => {
  it('prefers the conceptId RVF gave', () => {
    expect(
      conceptIdOf({ conceptId: '267207004', componentId: 'dabfe68d-5486' }),
    ).toBe('267207004');
  });

  it('reads a componentId that is itself a concept', () => {
    // A refset assertion reports the referenced component, which is a concept, and leaves
    // conceptId empty. Without this, several hundred rows in a daily report cannot be named.
    expect(conceptIdOf({ componentId: '609285001' })).toBe('609285001');
    expect(conceptIdOf({ componentId: '733354000' })).toBe('733354000');
  });

  it('reads the long form partition too', () => {
    expect(conceptIdOf({ componentId: '81257011000036108' })).toBe(
      '81257011000036108',
    );
  });

  it('ignores a description id', () => {
    // Partition 01: asking Snowstorm to name a description as a concept is the wrong question.
    expect(conceptIdOf({ componentId: '1221171000168013' })).toBeUndefined();
  });

  it('ignores a refset member UUID', () => {
    expect(
      conceptIdOf({ componentId: 'dabfe68d-5486-4a31-92c6-91afe2eff770' }),
    ).toBeUndefined();
  });

  it('ignores a row with no identifier at all', () => {
    expect(conceptIdOf({})).toBeUndefined();
    expect(conceptIdOf({ componentId: '' })).toBeUndefined();
  });
});

describe('compareFailures', () => {
  const a = { uuid: 'aaa' };
  const b = { uuid: 'bbb' };
  const c = { uuid: 'ccc' };

  it('finds the failure that appeared overnight', () => {
    const { newlyFailing } = compareFailures([a, b], [a]);

    expect([...newlyFailing]).toEqual(['bbb']);
  });

  it('finds the failure that has gone, and says which it was', () => {
    // The assertions, not a count: the page offers them for reading, so losing their identity
    // here would mean fetching the previous report a second time to get it back.
    expect(compareFailures([a], [a, b]).fixed).toEqual([b]);
  });

  it('spots a swap behind an unchanged total', () => {
    // Two failures last night, two tonight - but not the same two, which a count cannot show.
    const { newlyFailing, fixed } = compareFailures([a, c], [a, b]);

    expect([...newlyFailing]).toEqual(['ccc']);
    expect(fixed).toEqual([b]);
  });

  it('calls nothing new when there is no earlier run', () => {
    // Everything is new in a first run, which makes the label meaningless rather than useful.
    const { newlyFailing, fixed } = compareFailures([a, b], undefined);

    expect(newlyFailing.size).toBe(0);
    expect(fixed).toBeUndefined();
  });

  it('reports nothing new when the same failures stand', () => {
    const { newlyFailing, fixed } = compareFailures([a, b], [a, b]);

    expect(newlyFailing.size).toBe(0);
    expect(fixed).toEqual([]);
  });

  it('ignores assertions carrying no uuid, which cannot be matched', () => {
    expect(compareFailures([{}, a], [a]).newlyFailing.size).toBe(0);
  });
});

describe('affectedConceptsText', () => {
  it('writes the name then the identifier, one per line', () => {
    const text = affectedConceptsText([
      {
        conceptId: '81257011000036108',
        conceptFsn:
          'Mannitol 0 mg powder for inhalation, 1 capsule (clinical drug)',
      },
      {
        conceptId: '80146011000036104',
        conceptFsn:
          'Aridol (mannitol 0 mg) powder for inhalation, 1 capsule (branded clinical drug)',
      },
    ]);

    expect(text).toBe(
      'Mannitol 0 mg powder for inhalation, 1 capsule (clinical drug) 81257011000036108\n' +
        'Aridol (mannitol 0 mg) powder for inhalation, 1 capsule (branded clinical drug) 80146011000036104',
    );
  });

  it('writes the identifier alone where there is no name', () => {
    expect(affectedConceptsText([{ componentId: '609285001' }])).toBe(
      '609285001',
    );
  });

  it('falls back to the component id for a row that is not a concept', () => {
    // A refset member UUID is still worth copying; it is what identifies the offending row.
    expect(
      affectedConceptsText([
        { componentId: 'dabfe68d-5486-4a31-92c6-91afe2eff770' },
      ]),
    ).toBe('dabfe68d-5486-4a31-92c6-91afe2eff770');
  });

  it('skips a row carrying no identifier at all', () => {
    expect(affectedConceptsText([{}, { componentId: '609285001' }])).toBe(
      '609285001',
    );
  });

  it('copies nothing for no rows', () => {
    expect(affectedConceptsText([])).toBe('');
  });
});

describe('sortFindings', () => {
  const finding = (
    uuid: string,
    type: string,
    text: string,
    failureCount: number,
  ) => ({
    uuid,
    type,
    text,
    failureCount,
  });

  const big = finding('aaa', 'SQL', 'Zebra assertion', 500);
  const small = finding('bbb', 'MRCM', 'Apple assertion', 2);
  const fresh = finding('ccc', 'DROOLS', 'Mango assertion', 1);
  const all = [big, small, fresh];
  const noGroups = () => [];

  it('puts what is newly failing first when no column is chosen', () => {
    // The default, and the reason it is the default: a failure that appeared overnight is the
    // one acted on, and report order buries it.
    const sorted = sortFindings(all, undefined, new Set(['ccc']), noGroups);
    expect(sorted.map(f => f.uuid)).toEqual(['ccc', 'aaa', 'bbb']);
  });

  it('breaks the default tie on the larger failure count', () => {
    const sorted = sortFindings(all, undefined, new Set(), noGroups);
    expect(sorted.map(f => f.failureCount)).toEqual([500, 2, 1]);
  });

  it('sorts failures numerically, not as text', () => {
    // '500' sorts before '2' as a string, which would be wrong in both directions.
    expect(
      sortFindings(
        all,
        { by: 'failures', dir: 'desc' },
        new Set(),
        noGroups,
      ).map(f => f.failureCount),
    ).toEqual([500, 2, 1]);
  });

  it('sorts the assertion column by its text, both ways', () => {
    const asc = sortFindings(
      all,
      { by: 'assertion', dir: 'asc' },
      new Set(),
      noGroups,
    );
    expect(asc.map(f => f.text)).toEqual([
      'Apple assertion',
      'Mango assertion',
      'Zebra assertion',
    ]);
    const desc = sortFindings(
      all,
      { by: 'assertion', dir: 'desc' },
      new Set(),
      noGroups,
    );
    expect(desc.map(f => f.text)).toEqual([
      'Zebra assertion',
      'Mango assertion',
      'Apple assertion',
    ]);
  });

  it('sorts groups by the resolved names, not by the assertion', () => {
    const groupsOf = (f: { uuid?: string }) =>
      f.uuid === 'aaa' ? ['zeta'] : f.uuid === 'bbb' ? ['alpha'] : ['mid'];
    const sorted = sortFindings(
      all,
      { by: 'groups', dir: 'asc' },
      new Set(),
      groupsOf,
    );
    expect(sorted.map(f => f.uuid)).toEqual(['bbb', 'ccc', 'aaa']);
  });

  it('never reorders the array it was given', () => {
    // The findings belong to the cached report; sorting in place would reorder it for everyone.
    const original = [...all];
    sortFindings(all, { by: 'assertion', dir: 'asc' }, new Set(), noGroups);
    expect(all).toEqual(original);
  });

  it('treats a finding with no uuid as not new rather than throwing', () => {
    const anonymous = { type: 'SQL', text: 'x', failureCount: 1 };
    expect(() =>
      sortFindings([anonymous], undefined, new Set(['ccc']), noGroups),
    ).not.toThrow();
  });
});

describe('failingSinceLabel', () => {
  // 02:00 UTC is midday in Brisbane. The zone is passed, so the day no longer depends on the
  // machine running the test (it used to give 19 Nov anywhere west of UTC-2).
  const since = '2026-11-20T02:00:00Z';
  const zone = 'Australia/Brisbane';

  const streak = (runs: number, atLeast: boolean, sinceDate?: string) => ({
    sinceRunId: '102',
    sinceDate,
    runs,
    atLeast,
    history: [],
  });

  it('gives the run count and the day the streak began', () => {
    expect(failingSinceLabel(streak(3, false, since), zone)).toBe(
      '3 runs · since 20 Nov',
    );
  });

  it('says nothing for a failure that is new in this run', () => {
    // It is marked NEW instead; "1 run" beside that would repeat it.
    expect(failingSinceLabel(streak(1, false, since))).toBeUndefined();
    expect(failingSinceLabel(undefined)).toBeUndefined();
  });

  it('marks both halves as bounds when the streak ran past what was read', () => {
    expect(failingSinceLabel(streak(10, true, since), zone)).toBe(
      '10+ runs · since ≤ 20 Nov',
    );
  });

  it('falls back to the count alone when the run has no finish time', () => {
    expect(failingSinceLabel(streak(4, false))).toBe('4 runs');
  });
});

describe('historySlots', () => {
  it('puts the oldest run first and the newest in the last box', () => {
    // Newest first from the server: failed now, failed, passed.
    expect(historySlots([true, true, false], 3)).toEqual([false, true, true]);
  });

  it('pads at the start when fewer runs were read than there are boxes', () => {
    // So the newest box lines up from row to row.
    expect(historySlots([true, null], 4)).toEqual([
      undefined,
      undefined,
      null,
      true,
    ]);
  });

  it('keeps only as many runs as there are boxes, newest ones', () => {
    expect(historySlots([true, false, true], 2)).toEqual([false, true]);
  });
});

describe('sorting by how long a finding has stood', () => {
  const streak = (runs: number, atLeast = false) => ({
    sinceRunId: '1',
    runs,
    atLeast,
    history: [],
  });
  const finding = (uuid: string, failureCount = 1) => ({
    uuid,
    failureCount,
  });
  const rank: Record<string, number | undefined> = {
    fresh: sinceRank(true, undefined),
    three: sinceRank(false, streak(3)),
    ten: sinceRank(false, streak(10)),
    tenPlus: sinceRank(false, streak(10, true)),
    unknown: sinceRank(false, undefined),
  };
  const sinceOf = (f: { uuid?: string }) => rank[f.uuid ?? ''];
  const noGroups = () => [];
  const findings = ['tenPlus', 'unknown', 'three', 'fresh', 'ten'].map(uuid =>
    finding(uuid),
  );

  it('puts the most recent first when ascending: NEW, then the shortest streaks', () => {
    expect(
      sortFindings(
        findings,
        { by: 'since', dir: 'asc' },
        new Set(),
        noGroups,
        sinceOf,
      ).map(f => f.uuid),
    ).toEqual(['fresh', 'three', 'ten', 'tenPlus', 'unknown']);
  });

  it('puts the longest standing first when descending, unknowns still last', () => {
    expect(
      sortFindings(
        findings,
        { by: 'since', dir: 'desc' },
        new Set(),
        noGroups,
        sinceOf,
      ).map(f => f.uuid),
    ).toEqual(['tenPlus', 'ten', 'three', 'fresh', 'unknown']);
  });

  it('breaks a tie on the larger failure count', () => {
    expect(
      sortFindings(
        [finding('three', 2), { uuid: 'three', failureCount: 9 }],
        { by: 'since', dir: 'asc' },
        new Set(),
        noGroups,
        sinceOf,
      ).map(f => f.failureCount),
    ).toEqual([9, 2]);
  });
});

describe('the default order with a history', () => {
  const streak = (runs: number) => ({
    sinceRunId: '1',
    runs,
    atLeast: false,
    history: [],
  });
  const rank: Record<string, number | undefined> = {
    fresh: sinceRank(true, undefined),
    two: sinceRank(false, streak(2)),
    five: sinceRank(false, streak(5)),
  };

  it('puts new first, then what started failing most recently, whatever the counts', () => {
    // Failure counts would put five first; the order is about how recent, not how many.
    const findings = [
      { uuid: 'five', failureCount: 500 },
      { uuid: 'two', failureCount: 3 },
      { uuid: 'fresh', failureCount: 1 },
    ];
    expect(
      sortFindings(
        findings,
        undefined,
        new Set(['fresh']),
        () => [],
        f => rank[f.uuid ?? ''],
      ).map(f => f.uuid),
    ).toEqual(['fresh', 'two', 'five']);
  });
});

describe('failingSinceLabel in a configured zone', () => {
  it('gives the start day in that zone', () => {
    // 20:00 UTC on 19 Nov is 06:00 on 20 Nov in Brisbane.
    const streak = {
      sinceRunId: '102',
      sinceDate: '2026-11-19T20:00:00Z',
      runs: 3,
      atLeast: false,
      history: [],
    };
    expect(failingSinceLabel(streak, 'Australia/Brisbane')).toBe(
      '3 runs · since 20 Nov',
    );
    expect(failingSinceLabel(streak, 'Europe/Dublin')).toBe(
      '3 runs · since 19 Nov',
    );
  });
});

describe('runLabel', () => {
  const brisbane = 'Australia/Brisbane';
  // The SI validation run: 05:35:08 UTC on 1 Dec is 15:35 on Tuesday 1 Dec in Brisbane.
  const run = '2026-12-01T05:35:08Z';

  it('calls a run from yesterday afternoon yesterday, even under 24 hours later', () => {
    // 11:32 on Wed 2 Dec in Brisbane - 20 hours after the run, but a different day.
    const now = new Date('2026-12-02T01:32:00Z');
    expect(runLabel(run, brisbane, now)).toBe('Tue 15:35');
  });

  it('calls a run earlier the same Brisbane day today', () => {
    const now = new Date('2026-12-01T13:59:00Z'); // 23:59 on 1 Dec in Brisbane
    expect(runLabel(run, brisbane, now)).toBe('Today 15:35');
  });

  it('treats one minute past Brisbane midnight as the next day', () => {
    const now = new Date('2026-12-01T14:01:00Z'); // 00:01 on 2 Dec in Brisbane
    expect(runLabel(run, brisbane, now)).toBe('Tue 15:35');
  });

  it('shows the time in the configured zone, not the browser zone', () => {
    const now = new Date('2026-12-01T06:00:00Z');
    expect(runLabel(run, 'Europe/Dublin', now)).toBe('Today 05:35');
    expect(runLabel(run, brisbane, now)).toBe('Today 15:35');
  });

  it('decides the day in the configured zone', () => {
    // 23:30 UTC on 30 Nov is 09:30 on 1 Dec in Brisbane.
    const early = '2026-11-30T23:30:00Z';
    const now = new Date('2026-12-01T02:00:00Z');
    expect(runLabel(early, brisbane, now)).toBe('Today 09:30');
    expect(runLabel(early, 'Europe/Dublin', now)).toBe('Mon 23:30');
  });

  it('switches to a date once the run is six or more days old', () => {
    const now = new Date('2026-12-07T02:00:00Z'); // Mon 7 Dec in Brisbane
    expect(runLabel(run, brisbane, now)).toBe('Tue 1 Dec');
  });

  it('says Unknown when there is no time or it cannot be read', () => {
    expect(runLabel(undefined, brisbane)).toBe('Unknown');
    expect(runLabel('not a date', brisbane)).toBe('Unknown');
  });
});
