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

import au.gov.digitalhealth.lingo.service.ServiceStatus.Severity;
import jakarta.annotation.Nullable;
import lombok.NonNull;

/**
 * One validation run, as the build list shows it.
 *
 * <p>Enough to identify a run and judge it at a glance; the report itself is fetched separately
 * when one is opened, because it is large and most are never opened.
 */
public record RvfRun(
    @NonNull String runId,
    @Nullable String storageLocation,
    /** The package validated, which is also what the run is named after in the list. */
    @Nullable String testFileName,
    /** RVF's own state: COMPLETE, RUNNING, FAILED. COMPLETE means finished, not passed. */
    @Nullable String state,
    /** Whether this is the nightly build, a release run, a custom run, or none of them. */
    @Nullable String kind,
    /**
     * The run channel its submitter labelled it with, such as daily, prod or custom, as RVF
     * returned it. Absent for runs submitted before RVF had channels, and for SI validations.
     */
    @Nullable String runChannel,
    /** The assertion groups it ran, as RVF reports them; for a project validation, its project. */
    @Nullable String groups,
    @Nullable String startTime,
    /**
     * When it finished, ISO-8601, from the epoch-millisecond field rather than the unzoned text.
     */
    @Nullable String endTime,
    @Nullable Integer totalTestsRun,
    @Nullable Integer totalFailures,
    @Nullable Integer totalWarnings,
    /** Colour for the row: the worse of what the run said and how long ago it ran. */
    @Nullable Severity severity) {}
