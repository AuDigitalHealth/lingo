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

export default interface ApplicationConfig {
  appName: string;
  imsUrl: string;
  apUrl: string;
  apProjectKeys: string[];
  apDefaultBranch: string;
  apSnodineDefaultBranch: string;
  apLanguageHeader: string;
  apApiBaseUrl: string;
  fhirServerBaseUrl: string;
  fhirServerExtension: string;
  fhirPreferredForLanguage: string;
  fhirRequestCount: string;
  snodineSnowstormProxy: string;
  snodineExtensionModules: string[];
  appEnvironment: string;
  /**
   * Whether a validation server is set up, and so whether Release Validation appears in the menu.
   *
   * Either server counts - the NCTS one or SNOMED International's. Decided on the server, which is
   * the only side that knows the addresses.
   */
  rvfConfigured?: boolean;
  /**
   * The IANA zone this deployment works in (snomio.timezone), e.g. Australia/Brisbane. Times and
   * "today" are worked out in this zone, not the viewer's browser zone.
   */
  timezone?: string;
}

export interface ServiceStatus {
  authoringPlatform: Status;
  snowstorm: StatusWithEffectiveDate;
  cis: Status;
  database: Status;
  rvfBuild?: RvfBuildStatus;
}

/** Outcome of one RVF run. The indicator maps this to a colour; see ncts-tooling#138. */
export type RvfBuildOutcome = 'SUCCESS' | 'FAILURES' | 'NO_RESULT' | 'UNKNOWN';

/** Colour, decided on the server so both sides cannot drift apart. */
export type RvfSeverity = 'GREEN' | 'AMBER' | 'RED';

export interface RvfBuild {
  outcome: RvfBuildOutcome;
  /** The worse of the run's result and its age. */
  severity: RvfSeverity;
  resultSeverity: RvfSeverity;
  ageSeverity: RvfSeverity;
  /** A newer run of this kind has started but not finished; the figures are the last completed. */
  newerRunInProgress: boolean;
  /** RVF's own state, e.g. COMPLETE - which means finished, not passed. */
  state?: string;
  releaseFile?: string;
  totalTestsRun?: number;
  totalFailures?: number;
  totalWarnings?: number;
  /** Failures in the previous run of the same kind, absent when there was no earlier one. */
  previousTotalFailures?: number;
  /** Movement in the failure count against that run - positive is worse. A count delta, not a
   * count of newly failing assertions; see the note on the server side. */
  failuresChange?: number;
  /** Where to read this run's report on the RVF server. */
  reportUrl?: string;
  /** ISO-8601. */
  lastRunAt?: string;
  /** ISO-8601, or absent when no run of this kind finished cleanly in the window read. */
  lastSuccessfulRunAt?: string;
  hoursSinceLastRun?: number;
}

export interface RvfBuildStatus {
  /** False when no RVF server is configured, which keeps the indicator out of the header. */
  configured: boolean;
  reachable: boolean;
  /** False for an RVF server with no run-list endpoint - healthy, but unable to answer. */
  runListSupported: boolean;
  /** Newest nightly run, absent if none found. */
  daily?: RvfBuild;
  /** Newest run against a release package, absent if none found. */
  release?: RvfBuild;
  /** Project validation read through the Authoring Platform, where RVF cannot list its own runs. */
  project?: RvfBuild;
  projectKey?: string;
  /** Worst of the builds reported; a kind looked for and not found counts as amber. */
  severity: RvfSeverity;
}

export interface Status {
  running: boolean;
  version: string;
}

export interface StatusWithEffectiveDate extends Status {
  effectiveDate?: string;
}
export interface SecureAppConfig {
  sentryDsn: string;
  sentryEnvironment: string;
  sentryTracesSampleRate: string;
  sentryEnabled: boolean;
}
