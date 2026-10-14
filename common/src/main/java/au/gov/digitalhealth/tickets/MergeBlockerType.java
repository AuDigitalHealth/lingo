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

/** The reasons a merge can be refused. */
public enum MergeBlockerType {
  /** The discarded ticket has authored products, which a merge would delete. */
  PRODUCTS,
  /** The discarded ticket has bulk product actions, which a merge would delete. */
  BULK_PRODUCT_ACTIONS,
  /**
   * The discarded ticket is associated with an authoring task. task_association is unique on
   * ticket_id, so the retained ticket cannot take a second one.
   */
  TASK_ASSOCIATION,
  /** Merging into a closed ticket would reopen signed-off work. */
  RETAINED_TICKET_CLOSED,
  /**
   * A ticket already holds more than one value for a single additional field type. Nothing in the
   * schema prevents this, but the rest of the ticket API cannot handle it, so the data must be
   * corrected before the ticket can be merged.
   */
  DUPLICATE_ADDITIONAL_FIELD_TYPE
}
