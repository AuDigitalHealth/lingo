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

import { FilterMatchMode } from 'primereact/api';
import { JiraUser } from '../../../../types/JiraUserResponse';
import { Task } from '../../../../types/task';
import {
  LazyTicketTableStateOrderConditions,
  TicketDataTableFilters,
  generateDefaultFilters,
} from '../../../../types/tickets/table';
import {
  ExternalRequestor,
  Iteration,
  LabelType,
  PriorityBucket,
  Schedule,
  State,
} from '../../../../types/tickets/ticket';
import {
  OrderCondition,
  SearchCondition,
  SearchConditionBody,
} from '../../../../types/tickets/search';
import {
  BLANK_FILTER_VALUE,
  blankDateMatchMode,
  isBlankDateOperation,
} from './helpers/blankDateFilter';
import { restoreCollectionCondition } from './helpers/collectionFilter';

export interface RestoredSearch {
  /** Every filter group, the first one first. There is always at least one. */
  filterGroups: TicketDataTableFilters[];
  quickSearch: string;
}

const TEXT_SEARCH_KEYS = ['ticketNumber', 'title', 'comments.text'];

/**
 * Filters saved before the quick search had its own field hold it as conditions on the
 * ticket number, title and comments marked "or". Column filters are marked "and".
 */
const isOldQuickSearch = (condition: SearchCondition) =>
  TEXT_SEARCH_KEYS.includes(condition.key) && condition.condition === 'or';

/** Turns a saved search back into the quick search text and the column filters of each group. */
export const restoreSearch = (
  searchConditionBody: SearchConditionBody,
  priorityBuckets: PriorityBucket[],
  iterations: Iteration[],
  states: State[],
  labels: LabelType[],
  externalRequestors: ExternalRequestor[],
  tasks: Task[] | undefined,
  jiraUsers: JiraUser[],
  schedules: Schedule[],
): RestoredSearch => {
  const groups = [
    searchConditionBody.searchConditions ?? [],
    ...(searchConditionBody.orGroups ?? []),
  ];

  const oldQuickSearch = groups.flat().find(isOldQuickSearch)?.value;

  return {
    quickSearch: searchConditionBody.quickSearch ?? oldQuickSearch ?? '',
    filterGroups: groups.map(group =>
      generateFilterConditions(
        group.filter(condition => !isOldQuickSearch(condition)),
        priorityBuckets,
        iterations,
        states,
        labels,
        externalRequestors,
        tasks,
        jiraUsers,
        schedules,
      ),
    ),
  };
};

/** One filter group's column filters, from its saved conditions. */
const generateFilterConditions = (
  searchConditions: SearchCondition[],
  priorityBuckets: PriorityBucket[],
  iterations: Iteration[],
  states: State[],
  labels: LabelType[],
  externalRequestors: ExternalRequestor[],
  tasks: Task[] | undefined,
  jiraUsers: JiraUser[],
  schedules: Schedule[],
): TicketDataTableFilters => {
  const baseFilter = generateDefaultFilters();

  searchConditions.forEach(condition => {
    switch (condition.key) {
      case 'ticketNumber':
        generateTicketNumber(baseFilter, condition);
        break;
      case 'title':
        generateTitle(baseFilter, condition);
        break;
      case 'assignee':
        generateAssignee(baseFilter, condition, jiraUsers);
        break;
      case 'labels.name':
        generateLabels(baseFilter, condition, labels);
        break;
      case 'externalRequestors.name':
        generateExternalRequestors(baseFilter, condition, externalRequestors);
        break;
      case 'state.label':
        generateStates(baseFilter, condition, states);
        break;
      case 'iteration.name':
        generateIterations(baseFilter, condition, iterations);
        break;
      case 'schedule.name':
        generateSchedule(baseFilter, condition, schedules);
        break;
      case 'priorityBucket.name':
        generatePriority(baseFilter, condition, priorityBuckets);
        break;
      // A specific task is saved as taskAssociation.taskId; "no task" (Unassigned) as
      // taskAssociation. Both are restored the same way, by task key.
      case 'taskAssociation':
      case 'taskAssociation.taskId':
        generateTask(baseFilter, condition, tasks);
        break;
      case 'created':
        generateDateFilter(baseFilter, condition, 'created');
        break;
      case 'duedate':
        generateDateFilter(baseFilter, condition, 'dueDate');
        break;
    }
  });

  return baseFilter;
};

const generatePriority = (
  filters: TicketDataTableFilters,
  searchCondition: SearchCondition,
  priorityBuckets: PriorityBucket[],
) => {
  if (searchCondition.valueIn?.length === 0) {
    return;
  }

  const values = searchCondition.valueIn
    ?.map(valueIn => {
      const bucket = priorityBuckets.find(priorityBucket => {
        return (
          priorityBucket.name === valueIn ||
          (priorityBucket.name === 'Unassigned' && valueIn === 'null')
        );
      });
      return bucket;
    })
    .filter((value): value is PriorityBucket => value !== undefined);

  if (filters.priorityBucket && values && values.length > 0) {
    filters.priorityBucket.value = values;
    filters.priorityBucket.matchMode = generateMatchMode(
      searchCondition.operation,
    );
  }
};

const generateAssignee = (
  filters: TicketDataTableFilters,
  searchCondition: SearchCondition,
  jiraUsers: JiraUser[],
) => {
  if (searchCondition.valueIn?.length === 0) {
    return;
  }

  const values = searchCondition.valueIn
    ?.map(valueIn => {
      const bucket = jiraUsers.find(jiraUser => {
        return (
          jiraUser.name === valueIn ||
          (jiraUser.name === 'Unassigned' && valueIn === 'null')
        );
      });
      return bucket;
    })
    .filter((value): value is JiraUser => value !== undefined);

  if (filters.assignee && values) {
    filters.assignee.value = values;
    filters.assignee.matchMode = generateMatchMode(searchCondition.operation);
  }
};

const generateTitle = (
  filters: TicketDataTableFilters,
  searchCondition: SearchCondition,
) => {
  if (searchCondition.value && filters.title) {
    filters.title.value = searchCondition.value;
  }
};

const generateTicketNumber = (
  filters: TicketDataTableFilters,
  searchCondition: SearchCondition,
) => {
  if (searchCondition.value && filters.ticketNumber) {
    filters.ticketNumber.value = searchCondition.value;
  }
};

const generateLabels = (
  filters: TicketDataTableFilters,
  searchCondition: SearchCondition,
  labels: LabelType[],
) => {
  if (filters.labels) {
    filters.labels.value = restoreCollectionCondition(
      filters.labels.value,
      searchCondition,
      labels,
    );
  }
};

const generateExternalRequestors = (
  filters: TicketDataTableFilters,
  searchCondition: SearchCondition,
  externalRequestors: ExternalRequestor[],
) => {
  if (filters.externalRequestors) {
    filters.externalRequestors.value = restoreCollectionCondition(
      filters.externalRequestors.value,
      searchCondition,
      externalRequestors,
    );
  }
};

const generateSchedule = (
  filters: TicketDataTableFilters,
  searchCondition: SearchCondition,
  schedules: Schedule[],
) => {
  if (searchCondition.valueIn?.length === 0) {
    return;
  }

  const values = searchCondition.valueIn
    ?.map(valueIn => {
      const schedule = schedules.find(schedule => {
        return (
          schedule.name === valueIn ||
          (schedule.name === 'Unassigned' && valueIn === 'null')
        );
      });
      return schedule;
    })
    .filter((value): value is Schedule => value !== undefined);

  if (filters.schedule && values && values.length > 0) {
    filters.schedule.value = values;
  }

  if (filters.schedule && values) {
    filters.schedule.value = values;
    filters.schedule.matchMode = generateMatchMode(searchCondition.operation);
  }
};

const generateStates = (
  filters: TicketDataTableFilters,
  searchCondition: SearchCondition,
  states: State[],
) => {
  if (searchCondition.valueIn?.length === 0) {
    return;
  }

  const values = searchCondition.valueIn
    ?.map(valueIn => {
      const state = states.find(state => {
        return (
          state.label === valueIn ||
          (state.label === 'Unassigned' && valueIn === 'null')
        );
      });
      return state;
    })
    .filter((value): value is State => value !== undefined);

  if (filters.state && values) {
    filters.state.value = values;
    filters.state.matchMode = generateMatchMode(searchCondition.operation);
  }
};

const generateIterations = (
  filters: TicketDataTableFilters,
  searchCondition: SearchCondition,
  iterations: Iteration[],
) => {
  if (searchCondition.valueIn?.length === 0) {
    return;
  }

  const values = searchCondition.valueIn
    ?.map(valueIn => {
      const iteration = iterations.find(iteration => {
        return (
          iteration.name === valueIn ||
          (iteration.name === 'Unassigned' && valueIn === 'null')
        );
      });
      return iteration;
    })
    .filter((value): value is Iteration => value !== undefined);

  if (filters.iteration && values) {
    filters.iteration.value = values;
    filters.iteration.matchMode = generateMatchMode(searchCondition.operation);
  }
};

const generateTask = (
  filters: TicketDataTableFilters,
  searchCondition: SearchCondition,
  tasks: Task[] | undefined,
) => {
  if (searchCondition.valueIn?.length === 0) {
    return;
  }

  const searchValue = searchCondition.value;

  const task = tasks?.find(task => {
    return (
      task.key === searchValue ||
      (task.key === 'Unassigned' && searchValue === 'null')
    );
  });
  if (filters.taskAssociation && task) {
    filters.taskAssociation.value = task;
    filters.taskAssociation.matchMode = generateMatchMode(
      searchCondition.operation,
    );
  }
};

/**
 * Rebuilds a date column's filter from a saved search. The blank match modes carry no
 * date, so they are restored from the operation alone.
 */
const generateDateFilter = (
  filters: TicketDataTableFilters,
  searchCondition: SearchCondition,
  field: 'created' | 'dueDate',
) => {
  const filter = filters[field];
  if (!filter) {
    return;
  }

  if (isBlankDateOperation(searchCondition.operation)) {
    filter.value = BLANK_FILTER_VALUE;
    filter.matchMode = blankDateMatchMode(searchCondition.operation);
    return;
  }

  if (!searchCondition.value) {
    return;
  }

  const dates = splitDateFilterValue(searchCondition.value)
    .map(parseFilterDate)
    .filter((date): date is Date => date !== undefined);

  if (dates.length === 0) {
    return;
  }

  filter.value = dates.length > 1 ? dates : dates[0];
  filter.matchMode = dateMatchMode(searchCondition.operation);
};

/**
 * A saved range is two ISO datetimes joined by a hyphen. Matching each datetime whole
 * keeps the hyphens inside a date out of the split.
 */
const ISO_DATE_RANGE =
  /^(\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)(?:\s*-\s*(\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?))?$/;

const splitDateFilterValue = (value: string): string[] => {
  const match = ISO_DATE_RANGE.exec(value);
  if (!match) {
    return [value];
  }
  return match[2] ? [match[1], match[2]] : [match[1]];
};

/**
 * Filters are saved as ISO datetimes, but older saved searches hold a day-first date, so
 * both are accepted.
 */
const parseFilterDate = (value: string): Date | undefined => {
  const dayFirst = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(value);
  if (dayFirst) {
    const [, day, month, year] = dayFirst;
    const fullYear = year.length === 2 ? 2000 + Number(year) : Number(year);
    return new Date(fullYear, Number(month) - 1, Number(day));
  }

  const parsed = new Date(value);
  return isNaN(parsed.getTime()) ? undefined : parsed;
};

const dateMatchMode = (operation: string) => {
  if (operation === '!=') return FilterMatchMode.DATE_IS_NOT;
  if (operation === '<=') return FilterMatchMode.DATE_BEFORE;
  if (operation === '>=') return FilterMatchMode.DATE_AFTER;
  return FilterMatchMode.DATE_IS;
};

const generateMatchMode = (matchMode: string) => {
  if (matchMode === '=') return FilterMatchMode.EQUALS;
  if (matchMode === '!=') return FilterMatchMode.NOT_EQUALS;
  return FilterMatchMode.EQUALS;
};

export const generateOrderConditions = (
  orderCondition: OrderCondition | undefined,
): LazyTicketTableStateOrderConditions => {
  if (!orderCondition) return {};

  // generateOrderCondition saves a column with no mapping (ticketNumber, dueDate, ...) under its
  // own name, so a name with no reverse mapping is that column.
  const returnObj = {
    sortField:
      reverseMappedFields[orderCondition.fieldName] ?? orderCondition.fieldName,
    sortOrder: orderCondition.order,
  };

  return returnObj;
};

type MappedFields = {
  [key: string]: string;
};

const reverseMappedFields: MappedFields = {
  title: 'title',
  'taskAssociation.taskId': 'taskAssociation',
  assignee: 'assignee',
  created: 'created',
  'priorityBucket.name': 'priorityBucket',
  'iteration.name': 'iteration',
  'state.label': 'state',
  'schedule.grouping': 'schedule',
};
