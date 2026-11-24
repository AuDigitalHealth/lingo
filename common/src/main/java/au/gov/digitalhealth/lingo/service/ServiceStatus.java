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

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.NoArgsConstructor;
import lombok.experimental.SuperBuilder;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ServiceStatus {
  private Status authoringPlatform;
  private SnowstormStatus snowstorm;
  private Status cis;
  private Status database;
  private RvfBuildStatus rvfBuild;

  @Data
  @SuperBuilder
  @NoArgsConstructor
  public static class Status {
    private boolean running;
    private String version;
  }

  @EqualsAndHashCode(callSuper = true)
  @Data
  @SuperBuilder
  @NoArgsConstructor
  public static class SnowstormStatus extends Status {
    private String effectiveDate;
  }

  /**
   * How RVF validation is going, for the builds Lingo wants to report on.
   *
   * <p>Separate from the services above on purpose. Those are what Lingo needs in order to work, so
   * one of them being down is an outage; a failing validation build is news about the content, not
   * about Lingo, and folding the two together would let one hide the other.
   */
  @Data
  @SuperBuilder
  @NoArgsConstructor
  public static class RvfBuildStatus {

    /** False when no server was configured, which keeps the indicator out of the header. */
    private boolean configured;

    /** Whether the run list could be read at all. */
    private boolean reachable;

    /**
     * Whether this RVF server can list its validation runs.
     *
     * <p>False for SNOMED International's build, which has no endpoint that lists runs - a report
     * there can only be fetched by a run id that nothing hands out. The server is healthy and the
     * credentials are right; it simply cannot answer the question, which is not the same as being
     * down and must not be shown as a fault.
     */
    private boolean runListSupported;

    /** Newest run of the nightly build. */
    private RvfBuild daily;

    /** Newest run against a release package, which happens far less often than the daily. */
    private RvfBuild release;

    /**
     * Validation of the configured project, read through the Authoring Platform.
     *
     * <p>Used where the RVF server cannot list its own runs. The AP knows the run id because it
     * started the run, so it can hand over a report the server would otherwise never give up. This
     * is validation of a project at a point in time rather than a nightly build, and the UI words
     * it that way.
     */
    private RvfBuild project;

    /** The project the {@link #project} validation belongs to, for display. */
    private String projectKey;

    /**
     * Colour for the indicator as a whole: the worst of the builds reported.
     *
     * <p>A kind that was looked for and not found counts as amber rather than being left out. A
     * badge cannot be green on the strength of having found nothing - that is the state a server
     * whose packages are named differently lands in, and green there would say all is well when
     * nothing at all has been checked.
     */
    private Severity severity;
  }

  /** How an indicator should be coloured. Worst wins wherever two of these are combined. */
  public enum Severity {
    GREEN,
    AMBER,
    RED
  }

  /** One RVF run, reduced to what an indicator needs. */
  @Data
  @SuperBuilder
  @NoArgsConstructor
  public static class RvfBuild {

    /** What the run itself said, separate from how old it is. */
    public enum Outcome {
      /** Finished with nothing failing. */
      SUCCESS,
      /** Finished, but with failing assertions. */
      FAILURES,
      /** Produced no result - reported FAILED, or stopped part way. */
      NO_RESULT,
      /** Finished, but the counts are missing, so nothing can be said about it. */
      UNKNOWN
    }

    private Outcome outcome;

    /**
     * Colour for this build: the worse of what the run said and how long ago it ran.
     *
     * <p>Kept apart from {@link #outcome} because the two answer different questions - a run that
     * passed cleanly three nights ago is still a problem, and a run that failed an hour ago is a
     * different problem. The UI shows the wording from one and the colour from both.
     */
    private Severity severity;

    /** Colour from the run's own result alone. */
    private Severity resultSeverity;

    /** Colour from how long ago it ran alone. */
    private Severity ageSeverity;

    /** RVF's own state, kept for display: COMPLETE, RUNNING, FAILED. */
    private String state;

    /**
     * Whether a newer run of this kind has started but not finished.
     *
     * <p>The figures above are the newest run that actually completed. Without this the badge
     * would change colour every night for as long as the build took to run.
     */
    private boolean newerRunInProgress;

    /** The release package validated. */
    private String releaseFile;

    private Integer totalTestsRun;
    private Integer totalFailures;
    private Integer totalWarnings;

    /** Failures in the previous completed run of the same kind, or null when there was none. */
    private Integer previousTotalFailures;

    /**
     * How the failure count moved against the previous completed run - positive for worse.
     *
     * <p>A change in the count, not a count of assertions that are newly failing. The run list
     * carries totals only, so nine failures yesterday and nine today reads as no change even if
     * they are nine different assertions.
     */
    private Integer failuresChange;

    /** Where to read this run's report on the RVF server. */
    private String reportUrl;

    /**
     * When the run finished, ISO-8601. Taken from RVF's epoch-millisecond {@code lastModified}
     * rather than its {@code endTime}, which is a locale-formatted string carrying no timezone - it
     * is UTC, but nothing in the value says so.
     */
    private String lastRunAt;

    /** When a run of this kind last finished with no failures, or null if none did. */
    private String lastSuccessfulRunAt;

    /** Hours since this run, so the UI can say how far behind it is without rounding a day away. */
    private Long hoursSinceLastRun;
  }
}
