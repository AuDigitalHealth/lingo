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

/** One validation run, as the build list shows it. */
export interface RvfRun {
  runId: string;
  /** Required alongside the run id to fetch the report - RVF will not answer without it. */
  storageLocation?: string;
  testFileName?: string;
  /** RVF's own state. COMPLETE means finished, not passed. */
  state?: string;
  kind?: 'DAILY' | 'RELEASE' | 'OTHER';
  groups?: string;
  startTime?: string;
  endTime?: string;
  totalTestsRun?: number;
  totalFailures?: number;
  totalWarnings?: number;
  severity?: RvfSeverity;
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
