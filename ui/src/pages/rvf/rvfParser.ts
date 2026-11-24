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

import {
  RvfAssertion,
  RvfFailureRow,
  RvfInstance,
  RvfReport,
} from '../../types/rvf';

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
export const compareFailures = (
  current: { uuid?: string }[],
  previous: { uuid?: string }[] | undefined,
): { newlyFailing: Set<string>; fixed: number | undefined } => {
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
    fixed: previous.filter(f => f.uuid && !now.has(f.uuid)).length,
  };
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
