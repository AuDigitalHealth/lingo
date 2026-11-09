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
  LazyTicketTableState,
  TicketDataTableFilters,
  generateDefaultFilters,
} from '../../../../../types/tickets/table';

/**
 * OR groups on the backlog. Each group is a full set of column filters; a ticket is shown
 * if it matches every filter in any one group. The column filters show one group at a
 * time - `filters` in the lazy state - and the others wait in `otherFilterGroups`.
 */

export const MAX_FILTER_GROUPS = 10;

export const allFilterGroups = (
  state: LazyTicketTableState,
): TicketDataTableFilters[] => {
  const others = state.otherFilterGroups ?? [];
  const active = state.activeFilterGroup ?? 0;
  return [...others.slice(0, active), state.filters, ...others.slice(active)];
};

export const activeFilterGroup = (state: LazyTicketTableState) =>
  state.activeFilterGroup ?? 0;

const withFilterGroups = (
  state: LazyTicketTableState,
  groups: TicketDataTableFilters[],
  active: number,
): LazyTicketTableState => ({
  ...state,
  filters: groups[active],
  otherFilterGroups: groups.filter((_, index) => index !== active),
  activeFilterGroup: active,
});

/** Shows another group in the column filters. The results do not change. */
export const selectFilterGroup = (
  state: LazyTicketTableState,
  index: number,
): LazyTicketTableState =>
  withFilterGroups(state, allFilterGroups(state), index);

/** Adds an empty group and shows it. An empty group adds no tickets until it is given filters. */
export const addFilterGroup = (
  state: LazyTicketTableState,
): LazyTicketTableState => {
  const groups = [...allFilterGroups(state), generateDefaultFilters()];
  return withFilterGroups(state, groups, groups.length - 1);
};

export const removeFilterGroup = (
  state: LazyTicketTableState,
  index: number,
): LazyTicketTableState => {
  const groups = allFilterGroups(state).filter((_, i) => i !== index);
  if (groups.length === 0) groups.push(generateDefaultFilters());

  const active = activeFilterGroup(state);
  let nextActive = active;
  if (index < active) nextActive = active - 1;
  if (nextActive >= groups.length) nextActive = groups.length - 1;

  return { ...withFilterGroups(state, groups, nextActive), first: 0, page: 0 };
};

/** How many columns a group filters on. */
export const countActiveFilters = (filters: TicketDataTableFilters) => {
  const defaults = generateDefaultFilters();
  return Object.keys(filters).filter(
    key =>
      JSON.stringify(filters[key]?.value) !==
      JSON.stringify(defaults[key]?.value),
  ).length;
};

/** Puts restored groups - from a saved filter - into the state, showing the first. */
export const withFilterGroupsRestored = (
  state: LazyTicketTableState,
  groups: TicketDataTableFilters[],
): LazyTicketTableState => ({
  ...withFilterGroups(
    state,
    groups.length > 0 ? groups : [generateDefaultFilters()],
    0,
  ),
  first: 0,
  page: 0,
});
