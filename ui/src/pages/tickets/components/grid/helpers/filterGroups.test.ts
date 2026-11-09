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

import { describe, expect, it } from 'vitest';
import { FilterMatchMode } from 'primereact/api';
import {
  LazyTicketTableState,
  generateDefaultTicketTableLazyState,
} from '../../../../../types/tickets/table';
import { State } from '../../../../../types/tickets/ticket';
import {
  activeFilterGroup,
  addFilterGroup,
  allFilterGroups,
  countActiveFilters,
  removeFilterGroup,
  selectFilterGroup,
} from './filterGroups';

/** A state with three groups, filtered on status A, B and C, showing the last. */
const threeGroups = (): LazyTicketTableState => {
  let state = generateDefaultTicketTableLazyState();
  ['A', 'B', 'C'].forEach((label, index) => {
    if (index > 0) state = addFilterGroup(state);
    state.filters.state = {
      value: [{ label } as State],
      matchMode: FilterMatchMode.EQUALS,
    };
  });
  return state;
};

const statusLabels = (state: LazyTicketTableState) =>
  allFilterGroups(state).map(group => group.state?.value[0]?.label ?? '-');

describe('filter groups', () => {
  it('starts with one group and no others', () => {
    const state = generateDefaultTicketTableLazyState();
    expect(allFilterGroups(state)).toEqual([state.filters]);
    expect(activeFilterGroup(state)).toBe(0);
  });

  it('adds an empty group and shows it', () => {
    const state = threeGroups();
    expect(statusLabels(state)).toEqual(['A', 'B', 'C']);
    expect(activeFilterGroup(state)).toBe(2);

    const added = addFilterGroup(state);
    expect(statusLabels(added)).toEqual(['A', 'B', 'C', '-']);
    expect(activeFilterGroup(added)).toBe(3);
  });

  it('shows another group without changing their order', () => {
    const selected = selectFilterGroup(threeGroups(), 0);
    expect(statusLabels(selected)).toEqual(['A', 'B', 'C']);
    expect(selected.filters.state?.value[0].label).toBe('A');
  });

  it('keeps showing the same group when an earlier one is removed', () => {
    const removed = removeFilterGroup(threeGroups(), 0);
    expect(statusLabels(removed)).toEqual(['B', 'C']);
    expect(removed.filters.state?.value[0].label).toBe('C');
  });

  it('shows the last group when the shown, last group is removed', () => {
    const removed = removeFilterGroup(threeGroups(), 2);
    expect(statusLabels(removed)).toEqual(['A', 'B']);
    expect(removed.filters.state?.value[0].label).toBe('B');
  });

  it('leaves one empty group when the only group is removed', () => {
    const removed = removeFilterGroup(generateDefaultTicketTableLazyState(), 0);
    expect(allFilterGroups(removed)).toHaveLength(1);
    expect(countActiveFilters(removed.filters)).toBe(0);
  });

  it('counts the columns a group filters on', () => {
    const state = threeGroups();
    expect(countActiveFilters(state.filters)).toBe(1);
  });
});
