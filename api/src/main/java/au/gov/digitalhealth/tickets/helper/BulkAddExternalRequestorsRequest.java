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
package au.gov.digitalhealth.tickets.helper;

import java.time.LocalDate;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * A single bulk import of requested ARTG IDs (issue #1959).
 *
 * <p>Only {@code additionalFieldTypeName} and {@code fieldValues} identify what to act on. Every
 * other field is optional metadata stamped across the whole batch, so an import may carry just the
 * IDs, or the IDs plus any combination of requestors, dates, priority and a comment.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class BulkAddExternalRequestorsRequest {
  private String additionalFieldTypeName;

  private List<String> fieldValues;

  private List<String> externalRequestors;

  /** The date the batch was requested. Null means today. */
  private LocalDate dateRequested;

  /** Name of the priority bucket to apply, or null to leave priorities alone. */
  private String priorityBucketName;

  /**
   * The due date shown on the bulk screen, derived there from the request date plus the priority's
   * SLA offset (issue #1949) and editable before submission. Null hands the calculation to {@code
   * TicketDueDateService}.
   */
  private LocalDate dueDate;

  /** A single comment added to every ticket in the batch. Null or blank adds none. */
  private String comment;
}
