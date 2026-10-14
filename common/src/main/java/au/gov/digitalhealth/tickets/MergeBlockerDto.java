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
import java.util.List;
import lombok.NonNull;

/**
 * One reason a merge cannot proceed. Carried in the preview so the UI can explain the block before
 * the user commits, and in the 409 problem detail if they commit anyway.
 *
 * @param items names of the offending records, so the message can say which products are in the way
 */
public record MergeBlockerDto(
    @NonNull MergeBlockerType type, @NonNull String detail, @NonNull List<String> items)
    implements Serializable {

  public MergeBlockerDto {
    items = items == null ? List.of() : List.copyOf(items);
  }
}
