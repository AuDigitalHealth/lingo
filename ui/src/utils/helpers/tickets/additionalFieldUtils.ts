///
/// Copyright 2024 Australian Digital Health Agency ABN 84 425 496 912.
///
/// Licensed under the Apache License, Version 2.0 (the "License");
/// you may not use this file except in compliance with the License.
/// You may obtain a copy of the License at
///
///   http://www.apache.org/licenses/LICENSE-2.0
///
/// Unless required by applicable law or agreed to in writing, software
/// distributed under the License is distributed on an "AS IS" BASIS,
/// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
/// See the License for the specific language governing permissions and
/// limitations under the License.
///

import {
  AdditionalFieldTypeEnum,
  AdditionalFieldValue,
} from '../../../types/tickets/ticket';

/**
 * Renders an additional field value the way the ticket view shows it. Extracted from TicketFields
 * so the merge preview cannot drift from the ticket view it is previewing.
 */
export function formatAdditionalFieldValue(
  value: AdditionalFieldValue,
): string {
  return value.additionalFieldType.type === AdditionalFieldTypeEnum.DATE
    ? new Date(Date.parse(value.valueOf)).toLocaleDateString()
    : value.valueOf;
}

/**
 * Whether two values of the same field type say the same thing.
 *
 * DATE values are compared as instants rather than strings: the same date reaches us as both
 * `2024-01-01` and `2024-01-01T00:00:00Z` depending on how it was written, and presenting that as a
 * conflict would ask the user to choose between two identical dates. Everything else compares
 * case-insensitively on the trimmed text.
 */
export function additionalFieldValuesMatch(
  a: AdditionalFieldValue | undefined,
  b: AdditionalFieldValue | undefined,
): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }

  if (
    a.additionalFieldType.type === AdditionalFieldTypeEnum.DATE &&
    b.additionalFieldType.type === AdditionalFieldTypeEnum.DATE
  ) {
    const aTime = Date.parse(a.valueOf);
    const bTime = Date.parse(b.valueOf);
    // Fall through to text comparison when either side is unparseable, rather than calling two
    // NaNs equal.
    if (!Number.isNaN(aTime) && !Number.isNaN(bTime)) {
      return aTime === bTime;
    }
  }

  return (
    (a.valueOf ?? '').trim().toLowerCase() ===
    (b.valueOf ?? '').trim().toLowerCase()
  );
}
