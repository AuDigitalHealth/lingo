import { FilterMatchMode } from 'primereact/api';
import {
  CreatedMetaData,
  LazyTicketTableState,
  TicketDataTableFilters,
} from '../../../../types/tickets/table';
import { allFilterGroups } from './helpers/filterGroups';
import { collectionFilterConditions } from './helpers/collectionFilter';
import {
  blankDateOperation,
  isBlankDateMatchMode,
} from './helpers/blankDateFilter';
import {
  OrderCondition,
  SearchCondition,
  SearchConditionBody,
} from '../../../../types/tickets/search';

/**
 * The search for the backlog: the quick search text, and each filter group's column
 * filters. Groups that filter nothing are left out, so a backlog without OR groups sends
 * exactly what it always has.
 */
export const generateSearchConditions = (
  lazyState: LazyTicketTableState,
  globalFilterValue: string,
): SearchConditionBody => {
  const groups = allFilterGroups(lazyState)
    .map(generateGroupConditions)
    .filter(group => group.length > 0);

  const body: SearchConditionBody = {
    searchConditions: groups[0] ?? [],
    orderCondition: generateOrderCondition(lazyState),
  };
  if (groups.length > 1) {
    body.orGroups = groups.slice(1);
  }
  if (globalFilterValue !== '') {
    body.quickSearch = globalFilterValue;
  }
  return body;
};

/** One filter group's column filters, all of which a ticket has to match. */
export const generateGroupConditions = (
  filters: TicketDataTableFilters,
): SearchCondition[] => {
  const searchConditions: SearchCondition[] = [];

  if (filters.ticketNumber?.value) {
    const ticketNumberCondition: SearchCondition = {
      key: 'ticketNumber',
      operation: '=',
      condition: 'and',
      value: filters.ticketNumber?.value,
    };
    searchConditions.push(ticketNumberCondition);
  }

  if (filters.title?.value) {
    const titleCondition: SearchCondition = {
      key: 'title',
      operation: '=',
      condition: 'and',
      value: filters.title?.value,
    };
    searchConditions.push(titleCondition);
  }

  if (filters.assignee?.value && filters.assignee?.value.length > 0) {
    const assigneeCondition: SearchCondition = {
      key: 'assignee',
      operation: generateOperation(filters.assignee.matchMode),
      condition: 'and',
      valueIn: [],
    };

    filters.assignee?.value?.forEach(user => {
      assigneeCondition.valueIn?.push(returnNullIfUnassignedOrValue(user.name));
    });
    searchConditions.push(assigneeCondition);
  }

  searchConditions.push(
    ...collectionFilterConditions('labels.name', filters.labels?.value),
    ...collectionFilterConditions(
      'externalRequestors.name',
      filters.externalRequestors?.value,
    ),
  );

  if (filters.state?.value && filters.state?.value.length > 0) {
    const stateCondition: SearchCondition = {
      key: 'state.label',
      operation: generateOperation(filters.state.matchMode),
      condition: 'and',
      valueIn: [],
    };
    filters.state?.value?.forEach(state => {
      stateCondition.valueIn?.push(returnNullIfUnassignedOrValue(state.label));
    });
    searchConditions.push(stateCondition);
  }

  if (filters.iteration?.value && filters.iteration?.value.length > 0) {
    const iterationCondition: SearchCondition = {
      key: 'iteration.name',
      operation: generateOperation(filters.iteration.matchMode),
      condition: 'and',
      valueIn: [],
    };
    filters.iteration?.value?.forEach(iteration => {
      iterationCondition.valueIn?.push(
        returnNullIfUnassignedOrValue(iteration.name),
      );
    });

    searchConditions.push(iterationCondition);
  }

  if (filters.schedule?.value && filters.schedule?.value.length > 0) {
    const scheduleCondition: SearchCondition = {
      key: 'schedule.name',
      operation: generateOperation(filters.schedule.matchMode),
      condition: 'and',
      // value: filters.schedule?.value.valueOf,
      valueIn: [],
    };
    filters.schedule?.value?.forEach(schedule => {
      scheduleCondition.valueIn?.push(
        returnNullIfUnassignedOrValue(schedule.name),
      );
    });
    searchConditions.push(scheduleCondition);
  }

  if (
    filters.priorityBucket?.value &&
    filters.priorityBucket?.value.length > 0
  ) {
    const priorityCondition: SearchCondition = {
      key: 'priorityBucket.name',
      operation: generateOperation(filters.priorityBucket.matchMode),
      condition: 'and',
      valueIn: [],
    };
    filters.priorityBucket?.value?.forEach(priority => {
      priorityCondition.valueIn?.push(
        returnNullIfUnassignedOrValue(priority.name),
      );
    });
    searchConditions.push(priorityCondition);
  }

  if (filters.taskAssociation?.value) {
    const taskAssocationCondition: SearchCondition = {
      key:
        filters.taskAssociation?.value.key.toLowerCase() !== UNASSIGNED_VALUE
          ? 'taskAssociation.taskId'
          : 'taskAssociation',
      operation: generateOperation(filters.taskAssociation.matchMode),
      condition: 'and',
      value: returnNullIfUnassignedOrValue(filters.taskAssociation?.value.key),
    };
    searchConditions.push(taskAssocationCondition);
  }

  const dueDateCondition = generateDateCondition('duedate', filters.dueDate);
  if (dueDateCondition) {
    searchConditions.push(dueDateCondition);
  }

  const createdCondition = generateDateCondition('created', filters.created);
  if (createdCondition) {
    searchConditions.push(createdCondition);
  }

  return searchConditions;
};

/**
 * Turns one date column's filter into a search condition. "Is blank" and "is not blank"
 * ask whether the column holds a date at all, so they produce a condition carrying no
 * value; every other mode needs a date before there is anything to search for.
 */
const generateDateCondition = (
  key: string,
  filter: CreatedMetaData | undefined,
): SearchCondition | undefined => {
  if (!filter) return undefined;

  if (isBlankDateMatchMode(filter.matchMode)) {
    return {
      key: key,
      operation: blankDateOperation(filter.matchMode),
      condition: 'and',
    };
  }

  const filterValue = filter.value;
  if (!filterValue || typeof filterValue === 'boolean') return undefined;

  let setValue = '';
  if (Array.isArray(filterValue)) {
    const [first, second] = filterValue;
    setValue = first.toISOString();
    if (second !== null && second !== undefined) {
      setValue += '-';
      setValue += second.toISOString();
    }
  } else {
    setValue = filterValue.toISOString();
  }

  let operator = filter.matchMode === FilterMatchMode.DATE_BEFORE ? '<=' : '=';
  operator = filter.matchMode === FilterMatchMode.DATE_IS_NOT ? '!=' : operator;
  operator = filter.matchMode === FilterMatchMode.DATE_AFTER ? '>=' : operator;

  return {
    key: key,
    operation: operator,
    condition: 'and',
    value: setValue,
  };
};

export const generateOrderCondition = (lazyState: LazyTicketTableState) => {
  if (
    lazyState.sortField !== undefined &&
    lazyState.sortField !== '' &&
    lazyState.sortOrder !== null &&
    lazyState.sortOrder !== undefined
  ) {
    const field = Object.prototype.hasOwnProperty.call(
      mappedFields,
      lazyState.sortField,
    )
      ? mappedFields[lazyState.sortField]
      : lazyState.sortField;
    const orderCondition: OrderCondition = {
      fieldName: field,
      order: lazyState.sortOrder,
    };
    return orderCondition;
  }
  return undefined;
};

const generateOperation = (
  filterMatchMode:
    | 'startsWith'
    | 'contains'
    | 'notContains'
    | 'endsWith'
    | 'equals'
    | 'notEquals'
    | 'in'
    | 'notIn'
    | 'lt'
    | 'lte'
    | 'gt'
    | 'gte'
    | 'between'
    | 'dateIs'
    | 'dateIsNot'
    | 'dateBefore'
    | 'dateAfter'
    | 'custom'
    | undefined,
): string => {
  if (filterMatchMode === FilterMatchMode.EQUALS) return '=';
  if (filterMatchMode === FilterMatchMode.NOT_EQUALS) return '!=';
  return '=';
};

type MappedFields = {
  [key: string]: string;
};

const mappedFields: MappedFields = {
  priorityBucket: 'priorityBucket.name',
  iteration: 'iteration.name',
  taskAssociation: 'taskAssociation.taskId',
  state: 'state.label',
  schedule: 'schedule.grouping',
};

export const UNASSIGNED_VALUE = 'unassigned';

const returnNullIfUnassignedOrValue = (str: string): string => {
  if (isUnassignedValue(str)) return 'null';
  return str;
};
const isUnassignedValue = (str: string) => {
  return str.toLocaleLowerCase() === UNASSIGNED_VALUE;
};
