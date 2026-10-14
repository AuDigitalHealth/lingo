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
package au.gov.digitalhealth.lingo.exception;

import au.gov.digitalhealth.tickets.MergeBlockerDto;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * A merge that cannot proceed because of the state of the data, rather than because the request was
 * malformed.
 *
 * <p>The structured blocker list travels in the problem detail's properties as well as in the
 * message, so the UI can render the same explanation it renders from a preview instead of parsing
 * prose.
 */
public class TicketMergeBlockedProblem extends LingoProblem {

  public TicketMergeBlockedProblem(String detail, List<MergeBlockerDto> blockers) {
    super(
        "ticket-merge-blocked",
        "Merge Blocked",
        HttpStatus.CONFLICT,
        detail,
        Map.of("blockers", blockers));
  }
}
