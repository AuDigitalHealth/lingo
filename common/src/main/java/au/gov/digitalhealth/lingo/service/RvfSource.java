/*
 * Copyright 2024 Australian Digital Health Agency ABN 84 425 496 912.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package au.gov.digitalhealth.lingo.service;

/**
 * Which body of validation runs the page is looking at.
 *
 * <p>Two dimensions collapsed into one choice, because that is how a reader thinks about it. DAILY
 * and PRODUCTION are both on the NCTS server and differ only by a marker in the package name; SI is
 * a different server entirely, reached a different way.
 *
 * <p>It has to travel with every call that addresses a run, not only the listing. A deployment can
 * have both servers configured, and a report fetched from the wrong one is a 404 at best - at worst
 * a run id that happens to exist on both and returns someone else's report.
 */
public enum RvfSource {
  /** The nightly build of the extension as it stands: what authoring did to content today. */
  DAILY_BUILD,

  /** Runs against a package being prepared for publication. */
  PRODUCTION_BUILD,

  /**
   * SNOMED International's validation of the configured project.
   *
   * <p>Reached through the Authoring Platform rather than by listing runs: that server has no run
   * list, so the only route to a report is the id the AP hands out for the validation it started.
   * There is therefore at most one run here, and no history to page back through.
   */
  SI_VALIDATION;

  /** Tolerant of case and of an absent value, which means the daily build. */
  public static RvfSource of(String value) {
    if (value == null || value.isBlank()) {
      return DAILY_BUILD;
    }
    try {
      return valueOf(value.trim().toUpperCase());
    } catch (IllegalArgumentException e) {
      return DAILY_BUILD;
    }
  }

  /** Whether this source lives on SNOMED International's server rather than the NCTS one. */
  public boolean isSiServer() {
    return this == SI_VALIDATION;
  }
}
