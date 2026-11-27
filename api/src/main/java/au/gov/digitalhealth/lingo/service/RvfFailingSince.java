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

import jakarta.annotation.Nullable;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import lombok.NonNull;

/**
 * How long one assertion has been failing, counted back from a given run.
 *
 * <p>RVF reports each run on its own and has no notion of a failure's history, so this is worked
 * out by reading earlier completed runs of the same source until the assertion is found passing.
 *
 * @param sinceRunId the earliest run in the unbroken streak - the run it started failing in, unless
 *     {@code atLeast} is set
 * @param sinceDate when that run finished, ISO-8601
 * @param runs how many consecutive completed runs it has failed in, the asked-about run included
 * @param atLeast the streak reached the oldest run looked at, or a run that could not be read, so
 *     it began no later than {@code sinceDate} and {@code runs} is a lower bound
 * @param history every run looked at, newest first and this one included: true where it failed,
 *     false where it passed, null where the report could not be read. It runs past the streak, so
 *     an assertion that failed, passed for a night and failed again shows as exactly that - the
 *     page draws it as one box per run, and a box saying "passed" must mean it did
 */
public record RvfFailingSince(
    @NonNull String sinceRunId,
    @Nullable String sinceDate,
    int runs,
    boolean atLeast,
    @NonNull List<Boolean> history) {

  public RvfFailingSince {
    if (runs < 1) {
      throw new IllegalArgumentException("A failing assertion has failed in at least one run");
    }
    // Not List.copyOf, which refuses the nulls that stand for an unreadable run.
    history = Collections.unmodifiableList(new ArrayList<>(history));
  }
}
