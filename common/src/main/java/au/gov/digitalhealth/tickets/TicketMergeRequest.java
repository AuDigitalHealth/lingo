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

import jakarta.annotation.Nullable;
import java.io.Serializable;
import java.util.List;

/**
 * A request to merge {@code discardedTicketId} into {@code retainedTicketId}. The discarded ticket
 * is deleted once the merge succeeds.
 *
 * <p>The ids are nullable here and validated by hand in the controller, matching the rest of {@code
 * TicketController}. Declaring them {@code @NonNull} would make Lombok's generated null check fire
 * inside Jackson's canonical constructor, surfacing a missing field as a 500 rather than a 400.
 *
 * @param transferAttachments boxed deliberately. A primitive would deserialise an absent JSON key to
 *     {@code false}, which is the opposite of the intended default.
 * @param additionalFieldChoices one entry per field type both tickets hold a differing value for
 */
public record TicketMergeRequest(
    @Nullable Long retainedTicketId,
    @Nullable Long discardedTicketId,
    @Nullable Boolean transferAttachments,
    @Nullable List<AdditionalFieldMergeChoice> additionalFieldChoices)
    implements Serializable {

  public TicketMergeRequest {
    transferAttachments = transferAttachments == null ? Boolean.TRUE : transferAttachments;
    additionalFieldChoices =
        additionalFieldChoices == null ? List.of() : List.copyOf(additionalFieldChoices);
  }

  public boolean shouldTransferAttachments() {
    return Boolean.TRUE.equals(transferAttachments);
  }
}
