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

import { SearchCondition } from '../../../../../types/tickets/search';
import { CollectionFilterValue } from '../../../../../types/tickets/table';

/**
 * Converting a "Has / Has none of" filter - on labels or external requesters - to the
 * search conditions the backend reads, and back again when a saved filter is loaded.
 *
 * - Has any of:   operation "=",  condition "or"
 * - Has all of:   operation "=",  condition "and"
 * - Has none of:  operation "!=", condition "or"
 * - Missing at least one of (older saved filters only): operation "!=", condition "and"
 *
 * Unassigned is sent as "null", and means the ticket has none of these at all.
 */

interface Named {
  name: string;
}

export const emptyCollectionFilter = <T>(): CollectionFilterValue<T> => ({
  has: [],
  hasMode: 'any',
  hasNone: [],
});

/** The filter, or null when it filters nothing - which is what marks a column unfiltered. */
export const normaliseCollectionFilter = <T>(
  filter: CollectionFilterValue<T> | null | undefined,
): CollectionFilterValue<T> | null => {
  if (!filter) return null;
  const isEmpty =
    filter.has.length === 0 &&
    filter.hasNone.length === 0 &&
    (filter.legacyMissingSome?.length ?? 0) === 0;
  return isEmpty ? null : filter;
};

const toSearchValue = (item: Named) =>
  item.name.toLowerCase() === 'unassigned' ? 'null' : item.name;

export const collectionFilterConditions = <T extends Named>(
  key: string,
  filter: CollectionFilterValue<T> | null | undefined,
): SearchCondition[] => {
  if (!filter) return [];

  const conditions: SearchCondition[] = [];
  if (filter.has.length > 0) {
    conditions.push({
      key,
      operation: '=',
      condition: filter.hasMode === 'all' ? 'and' : 'or',
      valueIn: filter.has.map(toSearchValue),
    });
  }
  if (filter.hasNone.length > 0) {
    conditions.push({
      key,
      operation: '!=',
      condition: 'or',
      valueIn: filter.hasNone.map(toSearchValue),
    });
  }
  if (filter.legacyMissingSome && filter.legacyMissingSome.length > 0) {
    conditions.push({
      key,
      operation: '!=',
      condition: 'and',
      valueIn: filter.legacyMissingSome.map(toSearchValue),
    });
  }
  return conditions;
};

/** The filter with one saved condition folded in. */
export const restoreCollectionCondition = <T extends Named>(
  filter: CollectionFilterValue<T> | null | undefined,
  condition: SearchCondition,
  options: T[],
): CollectionFilterValue<T> | null => {
  const values = (condition.valueIn ?? [])
    .map(value =>
      options.find(
        option =>
          option.name === value ||
          (option.name === 'Unassigned' && value === 'null'),
      ),
    )
    .filter((value): value is T => value !== undefined);
  if (values.length === 0) return filter ?? null;

  const restored = { ...(filter ?? emptyCollectionFilter<T>()) };
  if (condition.operation === '!=') {
    // Missing one of a single value is the same as having none of it.
    if (condition.condition === 'and' && values.length > 1) {
      restored.legacyMissingSome = values;
    } else {
      restored.hasNone = [...restored.hasNone, ...values];
    }
  } else {
    restored.has = values;
    restored.hasMode = condition.condition === 'and' ? 'all' : 'any';
  }
  return restored;
};
