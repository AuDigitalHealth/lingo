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
import lombok.NonNull;

/**
 * The user's decision about an additional field type both tickets hold a differing value for.
 *
 * <p>Keyed by field <em>type</em> id rather than value id: the type is the axis the conflict exists
 * on, and it is what keeps the retained ticket from ending up with two values of one type.
 */
public record AdditionalFieldMergeChoice(
    @NonNull Long additionalFieldTypeId, @NonNull MergeSide keep) implements Serializable {}
