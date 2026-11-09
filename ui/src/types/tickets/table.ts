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

import { DataTableFilterMetaData } from 'primereact/datatable';
import { JiraUser } from '../JiraUserResponse';
import {
  ExternalRequestor,
  Iteration,
  LabelType,
  PriorityBucket,
  Schedule,
  State,
  UiSearchConfiguration,
} from './ticket';
import { Task } from '../task';
import { FilterMatchMode } from 'primereact/api';
import { useEffect, useState } from 'react';

export interface LazyTicketTableState {
  first: number;
  rows: number;
  page: number;
  sortField?: string;
  sortOrder?: 0 | 1 | -1 | null | undefined;
  /** The filter group the column filters are showing and editing. */
  filters: TicketDataTableFilters;
  /**
   * The other OR groups, in order, without the one in `filters`. Absent or empty until
   * someone adds an OR group, so a backlog without groups behaves as it always has.
   */
  otherFilterGroups?: TicketDataTableFilters[];
  /** Where `filters` sits among all the groups. */
  activeFilterGroup?: number;
}

export interface LazyTicketTableStateOrderConditions {
  sortField?: string;
  sortOrder?: 0 | 1 | -1 | null | undefined;
}

export const generateDefaultFilters = () => {
  const defaultTicketTableFilters: TicketDataTableFilters = {
    priorityBucket: { value: [], matchMode: FilterMatchMode.EQUALS },
    ticketNumber: { value: null, matchMode: FilterMatchMode.CONTAINS },
    title: { value: null, matchMode: FilterMatchMode.CONTAINS },
    schedule: { value: [], matchMode: FilterMatchMode.EQUALS },
    iteration: { value: [], matchMode: FilterMatchMode.EQUALS },
    state: { value: [], matchMode: FilterMatchMode.EQUALS },
    labels: { value: null, matchMode: FilterMatchMode.CUSTOM },
    externalRequestors: { value: null, matchMode: FilterMatchMode.CUSTOM },
    taskAssociation: { value: null, matchMode: FilterMatchMode.EQUALS },
    assignee: { value: [], matchMode: FilterMatchMode.EQUALS },
    dueDate: {
      value: null,
      matchMode: FilterMatchMode.DATE_IS,
    },
    created: {
      value: null,
      matchMode: FilterMatchMode.DATE_IS,
    },
  };

  return defaultTicketTableFilters;
};

export const generateDefaultTicketTableLazyState = () => {
  const defaultTicketTableLazyState: LazyTicketTableState = {
    first: 0,
    rows: 20,
    page: 0,
    sortField: '',
    sortOrder: 0,
    filters: generateDefaultFilters(),
  };

  return defaultTicketTableLazyState;
};
export interface TicketDataTableFilters {
  assignee?: AssigneeMetaData;
  title?: TitleMetaData;
  ticketNumber?: TicketNumberMetaData;
  labels?: LabelFilterMetaData;
  externalRequestors?: ExternalRequestorFilterMetaData;
  state?: StateMetaData;
  iteration?: IterationMetaData;
  schedule?: ScheduleMetaData;
  priorityBucket?: PriorityBucketMetaData;
  taskAssociation?: TaskAssociationMetaData;
  dueDate?: CreatedMetaData;
  created?: CreatedMetaData;
  // Add more filter keys as needed
  // eslint-disable-next-line
  [key: string]: any;
}

interface IterationMetaData extends DataTableFilterMetaData {
  value: Iteration[];
}

interface StateMetaData extends DataTableFilterMetaData {
  value: State[];
}

/**
 * A filter on a field a ticket can hold several of, such as labels. `has` and `hasNone`
 * both have to hold, so "has AMT" with "has none of MC" finds AMT tickets without MC.
 */
export interface CollectionFilterValue<T> {
  has: T[];
  /** Whether the ticket needs any one of `has`, or every one of them. */
  hasMode: 'any' | 'all';
  hasNone: T[];
  /**
   * "Missing at least one of" - a rule older saved filters can hold. It still searches,
   * but the filter menu can only remove it, not edit it.
   */
  legacyMissingSome?: T[];
}

interface LabelFilterMetaData extends DataTableFilterMetaData {
  value: CollectionFilterValue<LabelType> | null;
}

interface ExternalRequestorFilterMetaData extends DataTableFilterMetaData {
  value: CollectionFilterValue<ExternalRequestor> | null;
}
interface AssigneeMetaData extends DataTableFilterMetaData {
  value: JiraUser[];
}

interface TitleMetaData extends DataTableFilterMetaData {
  value: string | null;
}

interface TicketNumberMetaData extends DataTableFilterMetaData {
  value: string | null;
}

interface ScheduleMetaData extends DataTableFilterMetaData {
  value: Schedule[];
}

interface PriorityBucketMetaData extends DataTableFilterMetaData {
  value: PriorityBucket[];
}

interface TaskAssociationMetaData extends DataTableFilterMetaData {
  value: Task | null;
}

/**
 * A date column's filter. The match mode widens to a plain string because the backlog
 * adds two modes of its own - "is blank" and "is not blank" - that PrimeReact's own
 * union does not know about, and the value widens to a boolean because those modes
 * carry a placeholder rather than a date.
 */
export interface CreatedMetaData extends Omit<
  DataTableFilterMetaData,
  'matchMode'
> {
  value: Date | Date[] | boolean | null;
  matchMode?: string;
}

export function hasFiltersChanged(filters: TicketDataTableFilters): boolean {
  const defaults = generateDefaultFilters();
  for (const key in filters) {
    // eslint-disable-next-line
    if (filters.hasOwnProperty(key)) {
      const defaultValue = defaults[key as keyof TicketDataTableFilters]?.value;
      const currentValue = filters[key as keyof TicketDataTableFilters]?.value;

      if (JSON.stringify(defaultValue) !== JSON.stringify(currentValue)) {
        return true;
      }
    }
  }
  return false;
}

export function hasSortChanged(
  sortField: string | undefined,
  sortOrder: 1 | 0 | -1 | undefined | null,
) {
  const defaultLazyState = generateDefaultTicketTableLazyState();
  if (sortField !== defaultLazyState.sortField) return true;
  if (sortOrder !== defaultLazyState.sortOrder) return true;
  return false;
}

export function useFilterExists(
  uiSearchConfiguration:
    | UiSearchConfiguration
    | { id: number; grouping: number },
) {
  const [filterExists, setFilterExists] = useState(false);
  useEffect(() => {
    setFilterExists(checkFilterExists(uiSearchConfiguration));
  }, [uiSearchConfiguration]);

  return filterExists;
}

export const checkFilterExists = (
  uiSearchConfiguration:
    | UiSearchConfiguration
    | { id: number; grouping: number },
) => {
  if ('filter' in uiSearchConfiguration) return true;
  return false;
};
