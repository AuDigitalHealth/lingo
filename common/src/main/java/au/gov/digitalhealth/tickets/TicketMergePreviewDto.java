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
import lombok.NonNull;

/**
 * What a merge would do, computed from the same plan the merge itself applies so the two cannot
 * drift.
 *
 * <p>A blocked merge still produces a preview with {@code mergeable} false and the reasons in {@code
 * blockers}, rather than an error response: the dialog needs to explain the block, not just fail.
 *
 * @param descriptionToComment the discarded ticket's description, which becomes a comment, or null
 *     when it is empty
 * @param externalRequestorDatesToAdvance requestors on both tickets where the discarded ticket
 *     carries the earlier request date, which the retained association will be moved back to
 * @param jsonFieldNamesDropped registry payloads the retained ticket already has under the same
 *     name, so the discarded copy is not carried across
 */
public record TicketMergePreviewDto(
    @NonNull TicketMinimalDto retainedTicket,
    @NonNull TicketMinimalDto discardedTicket,
    boolean mergeable,
    @NonNull List<MergeBlockerDto> blockers,
    @NonNull List<AdditionalFieldConflictDto> additionalFieldConflicts,
    int commentsToTransfer,
    @Nullable String descriptionToComment,
    int attachmentsToTransfer,
    int attachmentsToDiscard,
    @NonNull List<TicketExternalRequestorDto> externalRequestorsToAdd,
    @NonNull List<TicketExternalRequestorDto> externalRequestorDatesToAdvance,
    @NonNull List<LabelDto> labelsToAdd,
    @NonNull List<AdditionalFieldValueDto> additionalFieldValuesToAdd,
    @NonNull List<String> jsonFieldNamesToCopy,
    @NonNull List<String> jsonFieldNamesDropped,
    @NonNull List<MergeAssociationDto> associationsToRepoint,
    @NonNull List<MergeAssociationDto> associationsToDrop)
    implements Serializable {}
