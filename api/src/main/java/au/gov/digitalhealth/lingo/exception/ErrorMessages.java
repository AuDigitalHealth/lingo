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

public class ErrorMessages {

  public static final String TICKET_ID_NOT_FOUND = "Ticket with ID %s not found";

  public static final String COMMENT_ID_NOT_FOUND = "Comment with ID %s not found";

  public static final String COMMENT_NOT_FOUND_FOR_TICKET =
      "Comment with ID %s not found for Ticket with Id %s";

  public static final String TICKET_NUMBER_NOT_FOUND = "Ticket with Number %s not found";
  public static final String LABEL_ID_NOT_FOUND = "Label with ID %s not found";

  public static final String LABEL_NAME_NOT_FOUND = "Label with Name %s not found";

  public static final String EXTERNAL_REQUESTOR_NAME_NOT_FOUND =
      "External Requestor with Name %s not found";

  public static final String EXTERNAL_REQUESTOR_ID_NOT_FOUND =
      "External Requestor with ID %s not found";
  public static final String TASK_ASSOCIATION_ID_NOT_FOUND = "TaskAssociation with ID %s not found";
  public static final String TASK_ASSOCIATION_ALREADY_EXISTS =
      "TaskAssociation already exists for ticket with id %s";
  public static final String PRIORITY_BUCKET_ID_NOT_FOUND = "Priority Bucket with ID %s not found";
  public static final String ADDITIONAL_FIELD_VALUE_ID_NOT_FOUND =
      "Additional field with ID %s not found";
  public static final String ITERATION_NOT_FOUND = "Iteration with ID %s not found";

  public static final String STATE_NOT_FOUND = "State with ID %s not found";

  public static final String STATE_LABEL_NOT_FOUND = "State with Label %s not found";

  public static final String TICKET_ASSOCIATION_EXISTS =
      "Association between tickets %s and %s already exists";

  public static final String ID_NOT_FOUND = "ID %s not found";

  public static final String MERGE_IDS_REQUIRED =
      "Both retainedTicketId and discardedTicketId must be supplied";

  public static final String MERGE_INTO_SELF = "A ticket cannot be merged into itself";

  public static final String MERGE_RETAINED_TICKET_CLOSED =
      "Ticket %s is closed and cannot be the ticket retained by a merge";

  public static final String MERGE_BLOCKED_BY_PRODUCTS =
      "%s cannot be discarded: it has %s product(s) (%s). Remove them, or merge in the other direction.";

  public static final String MERGE_BLOCKED_BY_BULK_PRODUCT_ACTIONS =
      "%s cannot be discarded: it has %s bulk product action(s) (%s). Remove them, or merge in the other direction.";

  public static final String MERGE_BLOCKED_BY_TASK_ASSOCIATION =
      "%s cannot be discarded: it is associated with authoring task %s. Remove the association, or merge in the other direction.";

  public static final String MERGE_DUPLICATE_ADDITIONAL_FIELD_TYPE =
      "%s has more than one value for additional field '%s'. This ticket's data must be corrected before it can be merged.";

  public static final String MERGE_CONFLICT_UNRESOLVED =
      "No choice supplied for additional field '%s' (retained: %s, discarded: %s)";

  public static final String MERGE_CHOICE_NOT_IN_CONFLICT =
      "Additional field type %s is not in conflict between these tickets";

  public static final String MERGE_CHOICE_DUPLICATED =
      "More than one choice supplied for additional field type %s";

  public static final String MERGE_CONCURRENT_MODIFICATION =
      "One of these tickets changed while the merge was being prepared. Reload and try again.";

  private ErrorMessages() {}
}
