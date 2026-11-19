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

import { MinifyError, minifyExpression } from '@aehrc/ecl-core';

/**
 * Minifies an ECL expression into the form stored in a query specification
 * reference set (#1861), using ecl-core's `minifyExpression`:
 *
 * - piped display terms (`123 |term|`) are removed;
 * - whitespace is removed wherever the grammar allows, and is one space where
 *   it is required (after `AND`, `OR`, `MINUS`, between set items);
 * - quoted strings (term filters) and block comments are kept;
 * - the result holds no tab, carriage return or line feed, so it is safe to
 *   export in an RF2 file.
 *
 * Operand order, brackets and refinement groups are never changed, so the
 * minified expression means exactly what the original meant.
 *
 * ECL that does not parse is returned with only the RF2 clean-up (each tab,
 * line break or control character becomes a space, and the ends are
 * trimmed), so Snowstorm still reports the error to the author.
 */
export function minifyEcl(ecl: string): string {
  try {
    return minifyExpression(ecl);
  } catch (error) {
    if (error instanceof MinifyError) {
      return ecl.replace(/[\s\p{Cc}]/gu, ' ').trim();
    }
    throw error;
  }
}
