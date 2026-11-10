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
package au.gov.digitalhealth.tickets;

/**
 * Which rule a priority uses to turn a ticket's requested date into a due date (issue #1949).
 *
 * <p>The rule is data on the priority rather than a branch in code, because which priorities track
 * the release calendar is a policy that differs between the deployments Snomio serves and changes
 * without a release.
 */
public enum DueDateRule {
  /** Requested date plus the priority's SLA offset, snapped by its rounding rule. */
  OFFSET,

  /**
   * The end date of a release counted from the one the requested date falls inside: the release
   * itself when the priority's {@code releasesAfter} is 0, the release after it when it is 1, and
   * so on. The work is due when that release ships.
   *
   * <p>Falls back to {@link #OFFSET} when the requested date is outside every release window, when
   * no release has both a start and an end date recorded, or when not enough later releases have
   * been set up yet — an unconfigured release calendar must not leave tickets with no due date.
   */
  RELEASE_END
}
