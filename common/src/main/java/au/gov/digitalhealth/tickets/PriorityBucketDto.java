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

import java.io.Serializable;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.NoArgsConstructor;
import lombok.ToString;
import lombok.experimental.SuperBuilder;

@Data
@ToString(callSuper = true)
@EqualsAndHashCode(callSuper = true)
@SuperBuilder
@NoArgsConstructor
@AllArgsConstructor
public class PriorityBucketDto extends BaseAuditableDto implements Serializable {

  private String name;

  private Integer orderIndex;

  private String description;

  /**
   * How this priority derives a due date. Null is read as {@link DueDateRule#OFFSET}, so a client
   * that does not know about the field keeps the behaviour it had.
   */
  private DueDateRule dueDateRule;

  /**
   * Under {@link DueDateRule#RELEASE_END}, how many releases after the one the request landed in
   * the ticket is due: 0 is that release, 1 the one after it. Null is read as 0. Ignored by the
   * other rules.
   */
  private Integer releasesAfter;

  /**
   * SLA offset used to derive a ticket's due date from its requested date, counted in {@link
   * #slaOffsetUnit}. Null opts the priority out of due date calculation.
   */
  private Integer slaOffset;

  /** The unit {@link #slaOffset} is counted in. Null is read as {@link SlaOffsetUnit#DAYS}. */
  private SlaOffsetUnit slaOffsetUnit;

  /** How the offset date is snapped. Null is read as {@link SlaRounding#NONE}. */
  private SlaRounding slaRounding;
}
