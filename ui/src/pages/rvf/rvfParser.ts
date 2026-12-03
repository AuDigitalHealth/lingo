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

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import {
  RvfAssertion,
  RvfFailingSince,
  RvfFailureRow,
  RvfInstance,
  RvfReport,
} from '../../types/rvf';

// main.tsx extends these too; repeated here so the helpers below also work in unit tests.
dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * When a run finished, as the run strip and the "Ran ..." line show it: "Today 15:35",
 * "Tue 15:35", "Fri 13 Nov".
 *
 * Worked out in the deployment's zone (snomio.timezone), not the browser's, so everyone sees the
 * same time. "Today" means the same calendar day in that zone - not "less than 24 hours ago",
 * which called yesterday afternoon's run "Today" until the same time the next day.
 */
export const runLabel = (
  iso: string | undefined,
  zone: string | undefined,
  now: Date = new Date(),
): string => {
  if (!iso) return 'Unknown';
  const tz = zone || dayjs.tz.guess();
  const when = dayjs(iso).tz(tz);
  if (!when.isValid()) return 'Unknown';
  const today = dayjs(now).tz(tz).startOf('day');
  // Whole calendar days between the two dates, so a run at 23:59 yesterday is still one day ago.
  const days = today.diff(when.startOf('day'), 'day');
  const time = when.format('HH:mm');
  if (days < 1) return `Today ${time}`;
  if (days < 6) return `${when.format('ddd')} ${time}`;
  return when.format('ddd D MMM');
};

/**
 * Reads RVF's own report format.
 *
 * <p>Lingo passes the report through untouched, so the shape knowledge lives here, beside the page
 * that draws it. Everything is read defensively: the report is a large document from another
 * system, and a field that moves should cost a blank cell rather than a blank page.
 */

type Json = Record<string, unknown>;

const asRecord = (value: unknown): Json | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Json)
    : undefined;

const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const asString = (value: unknown): string | undefined =>
  value === null || value === undefined ? undefined : String(value);

const asInt = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const toInstance = (value: unknown): RvfInstance => {
  const row = asRecord(value) ?? {};
  return {
    conceptId: asString(row.conceptId),
    conceptFsn: asString(row.conceptFsn),
    componentId: asString(row.componentId),
    moduleId: asString(row.moduleId),
    detail: asString(row.detail),
  };
};

const toAssertion = (value: unknown): RvfAssertion => {
  const assertion = asRecord(value) ?? {};
  const failureCount = asInt(assertion.failureCount);
  return {
    uuid: asString(assertion.assertionUuid),
    type: asString(assertion.testType),
    category: asString(assertion.testCategory),
    text: asString(assertion.assertionText),
    // -1 is RVF's sentinel for an assertion that never completed: a fault in the validation
    // rather than a finding about the content, and printing it as a count would be nonsense.
    failureCount: failureCount < 0 ? 0 : failureCount,
    neverCompleted: failureCount < 0,
    instances: asArray(assertion.firstNInstances).map(toInstance),
  };
};

/**
 * Turns RVF's report into what the page needs.
 *
 * <p>Note what `status` does and does not mean: a run that is queued or running carries only a
 * message, and a run RVF reports as FAILED still has a well-formed TestResult. So the presence of
 * counts is not the same as the run having finished cleanly, and the page judges on the failure
 * count rather than on the word.
 */
export const parseRvfReport = (
  raw: unknown,
  runId: string,
  storageLocation?: string,
): RvfReport => {
  const root = asRecord(raw) ?? {};
  const result = asRecord(root.rvfValidationResult) ?? {};
  const testResult = asRecord(result.TestResult) ?? {};
  const config = asRecord(result.validationConfig) ?? {};

  const testsRun = asInt(testResult.totalTestsRun);
  const failures = asInt(testResult.totalFailures);
  const warnings = asInt(testResult.totalWarnings);

  const phaseSummary: Record<string, string> = {};
  const summary = asRecord(result.reportSummary);
  if (summary) {
    Object.entries(summary).forEach(([phase, text]) => {
      phaseSummary[phase] = String(text);
    });
  }

  return {
    runId,
    storageLocation,
    testFileName: asString(config.testFileName),
    status: asString(root.status),
    startTime: asString(result.startTime),
    endTime: asString(result.endTime),
    timeTakenSeconds: Number(testResult.timeTakenInSeconds) || undefined,
    groups: asArray(config.groupsList).map(String),
    counts: {
      testsRun,
      failures,
      warnings,
      skipped: asInt(testResult.totalSkips),
      incomplete: asInt(testResult.totalTestsIncomplete),
      rf2FilesLoaded: asInt(result.totalRF2FilesLoaded),
      passRate:
        testsRun > 0
          ? Math.round(((testsRun - failures - warnings) * 1000) / testsRun) /
            10
          : 0,
    },
    phaseSummary,
    failures: asArray(testResult.assertionsFailed).map(toAssertion),
    warnings: asArray(testResult.assertionsWarning).map(toAssertion),
  };
};

/**
 * Reads the failing rows.
 *
 * <p>The endpoint is documented as returning anything (`*&#47;*`), and has been seen to answer with
 * a bare array as well as an object wrapping one, so both are accepted rather than depending on a
 * shape nothing pins down.
 */
export const parseRvfFailures = (raw: unknown): RvfFailureRow[] => {
  const rows = Array.isArray(raw)
    ? raw
    : asArray((asRecord(raw) ?? {}).rows ?? (asRecord(raw) ?? {}).items);

  return rows.map(value => {
    const row = asRecord(value) ?? {};
    return {
      conceptId: asString(row.conceptId),
      conceptFsn: asString(row.conceptFsn),
      componentId: asString(row.componentId),
      moduleId: asString(row.moduleId),
      detail: asString(row.detail),
      fullComponent: asString(row.fullComponent),
    };
  });
};

/**
 * The groups an assertion belongs to, narrowed to those the run actually used.
 *
 * <p>A report never says which groups a failure belongs to, so it is resolved from the corpus by
 * UUID - compared in lower case on both sides, so a case difference cannot lose the join. The
 * result is then intersected with the run's own group list: an assertion can sit in groups this
 * run never executed, and listing those would suggest it was checked against them.
 *
 * <p>An empty answer is ordinary. The corpus moves when one is published, so an older run can
 * carry assertions it no longer describes, and an unlabelled failure is still worth reading.
 */
export const groupsForAssertion = (
  assertionGroups: Record<string, string[]> | undefined,
  uuid: string | undefined,
  groupsUsed: string[],
): string[] => {
  if (!assertionGroups || !uuid) return [];
  const groups = assertionGroups[uuid.trim().toLowerCase()];
  if (!groups || groups.length === 0) return [];
  if (groupsUsed.length === 0) return [...groups];
  return groupsUsed.filter(name => groups.includes(name));
};

/**
 * The concept a failing row is about, where one can be told.
 *
 * <p>RVF fills `conceptId` on about two thirds of rows. On the rest only `componentId` is there,
 * and it is often a concept in its own right: an assertion about refset membership reports the
 * referenced component, which is a concept. A SNOMED identifier says which - the two digits before
 * the check digit are its partition, and `00` or `10` is a concept. Reading that is what makes the
 * other few hundred rows in a daily report nameable rather than a column of dashes.
 *
 * <p>Anything else - a description, a relationship, or a refset member's UUID - returns nothing,
 * because asking Snowstorm to name it would be asking the wrong question.
 */
export const conceptIdOf = (row: {
  conceptId?: string;
  componentId?: string;
}): string | undefined => {
  if (row.conceptId) return row.conceptId;

  const id = row.componentId;
  if (!id || !/^\d{6,18}$/.test(id)) return undefined;

  const partition = id.slice(-3, -1);
  return partition === '00' || partition === '10' ? id : undefined;
};

/**
 * Which failures are new since the run before, and which have gone.
 *
 * <p>Compared by assertion UUID rather than by count. A total that has not moved can still hide a
 * failure fixed and another appearing overnight, which is the thing worth knowing - and is exactly
 * what a count alone cannot tell you.
 */
export const compareFailures = <T extends { uuid?: string }>(
  current: T[],
  previous: T[] | undefined,
): { newlyFailing: Set<string>; fixed: T[] | undefined } => {
  if (!previous) {
    // No earlier run to compare against: nothing is "new", because everything is.
    return { newlyFailing: new Set(), fixed: undefined };
  }

  const before = new Set(previous.map(f => f.uuid).filter(Boolean));
  const now = new Set(current.map(f => f.uuid).filter(Boolean));

  return {
    newlyFailing: new Set(
      current
        .map(f => f.uuid)
        .filter((uuid): uuid is string => !!uuid && !before.has(uuid)),
    ),
    // The assertions themselves rather than how many of them there are: "5 fixed" prompts the
    // obvious question, and the answer is only in the previous run's report, which the page has
    // already fetched. Counting here and fetching again to say which would be wasteful.
    fixed: previous.filter(f => f.uuid && !now.has(f.uuid)),
  };
};

/**
 * "3 runs · since 25 Nov" under the history strip, for an assertion that has failed before this
 * run.
 *
 * Nothing for one that failed only in this run: it is marked NEW instead, and "1 run" beside that
 * would say it twice. Where the streak ran past what the server looked at, both halves are bounds
 * - "10+ runs · since ≤ 10 Nov" - rather than a start date that is only where the counting stopped.
 */
export const failingSinceLabel = (
  since?: RvfFailingSince,
  zone?: string,
): string | undefined => {
  if (!since || since.runs < 2) return undefined;
  const runs = `${since.runs}${since.atLeast ? '+' : ''} runs`;
  if (!since.sinceDate) return runs;
  const date = dayjs(since.sinceDate)
    .tz(zone || dayjs.tz.guess())
    .format('D MMM');
  return `${runs} · since ${since.atLeast ? '≤ ' : ''}${date}`;
};

/**
 * One box per run for the history strip, oldest on the left so the newest sits at the end the
 * eye finishes on.
 *
 * True failed, false passed, null could not be read, undefined no run there: padded at the start
 * when fewer runs were looked at than there are boxes, so the newest always lands in the last box
 * and strips line up row to row.
 */
export const historySlots = (
  history: (boolean | null)[],
  slots = 10,
): (boolean | null | undefined)[] => {
  const oldestFirst = history.slice(0, slots).reverse();
  const padding: undefined[] = new Array<undefined>(
    Math.max(0, slots - oldestFirst.length),
  ).fill(undefined);
  return [...padding, ...oldestFirst];
};

/** One concept per line, name then identifier - what goes into a ticket without further tidying. */
export const affectedConceptsText = (
  rows: { conceptId?: string; conceptFsn?: string; componentId?: string }[],
): string =>
  rows
    .map(row => {
      const id = conceptIdOf(row) ?? row.componentId ?? '';
      return row.conceptFsn ? `${row.conceptFsn} ${id}` : id;
    })
    .filter(Boolean)
    .join('\n');

/** The sortable columns. Newness is the default order rather than a column, so it is not one. */
export type SortKey = 'type' | 'assertion' | 'since' | 'groups' | 'failures';

/**
 * How long a finding has been standing, as a number to sort on: the consecutive runs it has
 * failed (or warned) in, NEW being 1. A streak that ran past what the server read sorts just after
 * the same count read in full, since "10+" is at least as old as 10. Undefined where nothing is
 * known, which sorts last either way.
 */
export const sinceRank = (
  isNew: boolean,
  streak?: RvfFailingSince,
): number | undefined => {
  if (isNew) return 1;
  if (!streak) return undefined;
  return streak.runs + (streak.atLeast ? 0.5 : 0);
};

/**
 * Orders the findings table.
 *
 * <p>With no column chosen, what appeared overnight comes first: that is what a reader acts on,
 * and a list ordered the way the report happened to arrive buries it. After it come the findings
 * that started most recently, which is clicking the since column once. The same on both tabs, each
 * against its own new set and history. Without a history the larger failure counts lead.
 *
 * <p>Always returns a new array. The findings belong to the report held in the query cache, and
 * sorting in place would reorder what every other reader of that report sees.
 */
export const sortFindings = <
  T extends {
    uuid?: string;
    type?: string;
    text?: string;
    failureCount: number;
  },
>(
  findings: T[],
  sort: { by: SortKey; dir: 'asc' | 'desc' } | undefined,
  newlyFailing: Set<string>,
  groupsOf: (finding: T) => string[],
  /** For the since column - see sinceRank. Absent, that column sorts nothing. */
  sinceOf: (finding: T) => number | undefined = () => undefined,
): T[] => {
  const sorted = [...findings];

  // Most recent first - NEW, then the shortest streaks, that is the failures that started most
  // recently - which is the question the since column answers. Unknowns stay at the bottom
  // whichever way it is turned, and a tie goes to the larger failure count.
  const bySince = (a: T, b: T, direction: number) => {
    const aRank = sinceOf(a);
    const bRank = sinceOf(b);
    if (aRank === undefined || bRank === undefined) {
      if (aRank === bRank) return b.failureCount - a.failureCount;
      return aRank === undefined ? 1 : -1;
    }
    if (aRank !== bRank) return (aRank - bRank) * direction;
    return b.failureCount - a.failureCount;
  };

  if (!sort) {
    // What appeared overnight first, then what started failing most recently: the newer a failure,
    // the more likely the change behind it is still fresh in someone's mind. Where the history
    // could not be had, the larger failure counts lead instead, as before there was one.
    return sorted.sort((a, b) => {
      const aNew = a.uuid !== undefined && newlyFailing.has(a.uuid);
      const bNew = b.uuid !== undefined && newlyFailing.has(b.uuid);
      if (aNew !== bNew) return aNew ? -1 : 1;
      return bySince(a, b, 1);
    });
  }

  const direction = sort.dir === 'asc' ? 1 : -1;
  return sorted.sort((a, b) => {
    if (sort.by === 'failures') {
      return (a.failureCount - b.failureCount) * direction;
    }
    if (sort.by === 'since') {
      return bySince(a, b, direction);
    }
    const text = (x: T) =>
      sort.by === 'type'
        ? (x.type ?? '')
        : sort.by === 'groups'
          ? groupsOf(x).join(', ')
          : (x.text ?? '');
    // Locale compare so 'MRCM' and 'mrcm' sort together rather than by code point.
    return text(a).localeCompare(text(b)) * direction;
  });
};
