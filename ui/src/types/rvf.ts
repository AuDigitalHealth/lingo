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

import { RvfSeverity } from './applicationConfig.ts';

/**
 * Which body of runs the page is showing.
 *
 * Two dimensions collapsed into one choice, which is how a reader thinks about it: DAILY_BUILD,
 * PRODUCTION_BUILD and CUSTOM_BUILD are the same NCTS server told apart by each run's channel (or,
 * for runs from before RVF had channels, by the package name), SI_VALIDATION is a different server.
 * Which of them a deployment offers is configuration - AMT has all four, an extension validated
 * only at SNOMED International has the last.
 */
export type RvfSource =
  | 'DAILY_BUILD'
  | 'PRODUCTION_BUILD'
  | 'CUSTOM_BUILD'
  | 'SI_VALIDATION';

/**
 * Whether a source's runs form one series, each comparable with the run before it: the nightly
 * build and the release runs. Custom runs are each against whatever package someone chose, and SI
 * validation runs are one per project side by side, so comparing either with its neighbour would
 * report the difference between two packages as new and fixed failures.
 */
export const isRunSeries = (source?: RvfSource): boolean =>
  source === 'DAILY_BUILD' || source === 'PRODUCTION_BUILD';

/** One validation run, as the build list shows it. */
export interface RvfRun {
  runId: string;
  /** Required alongside the run id to fetch the report - RVF will not answer without it. */
  storageLocation?: string;
  testFileName?: string;
  /** RVF's own state. COMPLETE means finished, not passed. */
  state?: string;
  /** PROJECT is an SI validation, one per Authoring Platform project. */
  kind?: 'DAILY' | 'RELEASE' | 'CUSTOM' | 'OTHER' | 'PROJECT';
  /**
   * The channel the submitter labelled the run with - daily, prod, custom. Absent for runs from
   * before RVF had channels, and for SI validations.
   */
  runChannel?: string;
  /** The assertion groups it ran; for an SI validation, the project key instead. */
  groups?: string;
  startTime?: string;
  endTime?: string;
  totalTestsRun?: number;
  totalFailures?: number;
  totalWarnings?: number;
  severity?: RvfSeverity;
}

/**
 * How long one assertion has been failing, counted back from the run being viewed.
 *
 * RVF has no history of a failure, so the server reads back through earlier completed runs.
 */
export interface RvfFailingSince {
  /** The earliest run in the unbroken streak. */
  sinceRunId: string;
  /** When that run finished, ISO-8601. */
  sinceDate?: string;
  /** Consecutive completed runs it has failed in, this one included. */
  runs: number;
  /** The streak ran past what was looked at, so it is at least this long. */
  atLeast: boolean;
  /**
   * Every run looked at, newest first and this one included: true failed, false passed, null
   * could not be read. Goes on past the streak, so a break in it shows as one.
   */
  history: (boolean | null)[];
}

export interface RvfCounts {
  testsRun: number;
  failures: number;
  warnings: number;
  skipped: number;
  incomplete: number;
  rf2FilesLoaded: number;
  passRate: number;
}

export interface RvfInstance {
  conceptId?: string;
  conceptFsn?: string;
  componentId?: string;
  moduleId?: string;
  detail?: string;
}

export interface RvfAssertion {
  uuid?: string;
  /** SQL or DROOL_RULES - which engine ran it. */
  type?: string;
  /** The assertion group, which RVF calls the test category. */
  category?: string;
  text?: string;
  /** Rows that failed it, often far more than the instances carried. */
  failureCount: number;
  /** RVF reported -1: the assertion never completed, so there is no count to read. */
  neverCompleted?: boolean;
  instances: RvfInstance[];
}

export interface RvfReport {
  runId: string;
  storageLocation?: string;
  testFileName?: string;
  status?: string;
  startTime?: string;
  endTime?: string;
  timeTakenSeconds?: number;
  groups: string[];
  counts: RvfCounts;
  /** Failures by phase, from RVF's own summary - where to look before reading any assertion. */
  phaseSummary: Record<string, string>;
  failures: RvfAssertion[];
  warnings: RvfAssertion[];
}

/** One failing row, with the concept named where Snowstorm could name it. */
export interface RvfFailureRow {
  conceptId?: string;
  conceptFsn?: string;
  componentId?: string;
  moduleId?: string;
  detail?: string;
  fullComponent?: string;
}

/**
 * Every row an assertion failed on.
 *
 * `available: false` is an ordinary answer, not an error - a Drools or MRCM assertion has no rows
 * archived - so it must not be treated as a failed request.
 */
export interface RvfFailures {
  available: boolean;
  reason?: string;
  runId: string;
  assertionId?: string;
  /** Matching rows before the limit, so the page can say "200 of 511" honestly. */
  total: number;
  limit: number;
  rows: RvfFailureRow[];
}
