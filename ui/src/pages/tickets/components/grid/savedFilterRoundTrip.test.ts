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
  generateOrderCondition,
  generateSearchConditions,
} from './GenerateSearchConditions';
import {
  generateOrderConditions,
  restoreSearch,
} from './GenerateFilterConditions';
import {
  CollectionFilterValue,
  generateDefaultTicketTableLazyState,
} from '../../../../types/tickets/table';
import { SearchConditionBody } from '../../../../types/tickets/search';
import {
  addFilterGroup,
  allFilterGroups,
  withFilterGroupsRestored,
} from './helpers/filterGroups';
import {
  ExternalRequestor,
  Iteration,
  LabelType,
  PriorityBucket,
  Schedule,
  State,
} from '../../../../types/tickets/ticket';
import { Task } from '../../../../types/task';
import { JiraUser } from '../../../../types/JiraUserResponse';

// A saved filter is written by generateSearchConditions / generateOrderCondition and read back,
// when it is loaded, by restoreSearch / generateOrderConditions. These tests save a
// table state and load it again, and expect to get the same state back.

const named = <T>(name: string) => ({ name }) as T;

const priorityBuckets = ['1', '2', 'Unassigned'].map(n =>
  named<PriorityBucket>(n),
);
const iterations = ['Release A', 'Unassigned'].map(n => named<Iteration>(n));
const states = ['To Do', 'Closed', 'Unassigned'].map(
  label => ({ label }) as State,
);
const labels = ['ARTG Cancelled', 'Unassigned'].map(n => named<LabelType>(n));
const externalRequestors = ['Hospital', 'Unassigned'].map(n =>
  named<ExternalRequestor>(n),
);
const schedules = ['S4', 'Unassigned'].map(n => named<Schedule>(n));
const jiraUsers = ['cgillespie', 'Unassigned'].map(n => named<JiraUser>(n));
const tasks = ['AUAMT-1234', 'Unassigned'].map(key => ({ key }) as Task);

const restore = (body: SearchConditionBody) =>
  restoreSearch(
    body,
    priorityBuckets,
    iterations,
    states,
    labels,
    externalRequestors,
    tasks,
    jiraUsers,
    schedules,
  );

/** The first filter group of a saved search, loaded back. */
const load = (body: SearchConditionBody) => restore(body).filterGroups[0];

const SORTABLE_COLUMNS = [
  'priorityBucket',
  'ticketNumber',
  'title',
  'schedule',
  'iteration',
  'state',
  'taskAssociation',
  'assignee',
  'dueDate',
  'created',
];

describe('saved filter sort round trip', () => {
  it.each(
    SORTABLE_COLUMNS.flatMap(field => [
      [field, 1],
      [field, -1],
    ]),
  )('restores a sort on %s (order %d)', (field, order) => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.sortField = field as string;
    lazyState.sortOrder = order as 1 | -1;

    expect(generateOrderConditions(generateOrderCondition(lazyState))).toEqual({
      sortField: field,
      sortOrder: order,
    });
  });

  it('saves no sort when none is set', () => {
    expect(
      generateOrderCondition(generateDefaultTicketTableLazyState()),
    ).toBeUndefined();
    expect(generateOrderConditions(undefined)).toEqual({});
  });
});

describe('saved filter column round trip', () => {
  const MATCH_MODES = [FilterMatchMode.EQUALS, FilterMatchMode.NOT_EQUALS];

  it.each(MATCH_MODES)('restores a priority filter (%s)', matchMode => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.priorityBucket = {
      value: [priorityBuckets[0], priorityBuckets[2]],
      matchMode,
    };

    const filters = load(generateSearchConditions(lazyState, ''));

    expect(filters.priorityBucket).toEqual(lazyState.filters.priorityBucket);
  });

  it.each(MATCH_MODES)('restores a release filter (%s)', matchMode => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.iteration = { value: [iterations[0]], matchMode };

    expect(load(generateSearchConditions(lazyState, '')).iteration).toEqual(
      lazyState.filters.iteration,
    );
  });

  it.each(MATCH_MODES)('restores a status filter (%s)', matchMode => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.state = { value: [states[1]], matchMode };

    expect(load(generateSearchConditions(lazyState, '')).state).toEqual(
      lazyState.filters.state,
    );
  });

  it.each(MATCH_MODES)('restores a schedule filter (%s)', matchMode => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.schedule = { value: [schedules[0]], matchMode };

    expect(load(generateSearchConditions(lazyState, '')).schedule).toEqual(
      lazyState.filters.schedule,
    );
  });

  it.each(MATCH_MODES)('restores an assignee filter (%s)', matchMode => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.assignee = {
      value: [jiraUsers[0], jiraUsers[1]],
      matchMode,
    };

    expect(load(generateSearchConditions(lazyState, '')).assignee).toEqual(
      lazyState.filters.assignee,
    );
  });

  it('restores a label filter', () => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.labels = {
      value: { has: [labels[0]], hasMode: 'any', hasNone: [] },
      matchMode: FilterMatchMode.CUSTOM,
    };

    expect(load(generateSearchConditions(lazyState, '')).labels).toEqual(
      lazyState.filters.labels,
    );
  });

  it('restores an external requestor filter', () => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.externalRequestors = {
      value: { has: [externalRequestors[0]], hasMode: 'any', hasNone: [] },
      matchMode: FilterMatchMode.CUSTOM,
    };

    expect(
      load(generateSearchConditions(lazyState, '')).externalRequestors,
    ).toEqual(lazyState.filters.externalRequestors);
  });

  it('saves Unassigned as null and loads it back as Unassigned', () => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.priorityBucket = {
      value: [priorityBuckets[2]],
      matchMode: FilterMatchMode.EQUALS,
    };

    const body = generateSearchConditions(lazyState, '');

    expect(body.searchConditions[0].valueIn).toEqual(['null']);
    expect(load(body).priorityBucket?.value).toEqual([priorityBuckets[2]]);
  });

  it('restores a filter on a specific task', () => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.taskAssociation = {
      value: tasks[0],
      matchMode: FilterMatchMode.EQUALS,
    };

    expect(
      load(generateSearchConditions(lazyState, '')).taskAssociation,
    ).toEqual(lazyState.filters.taskAssociation);
  });

  it('restores a filter on tickets with no task', () => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.taskAssociation = {
      value: tasks[1],
      matchMode: FilterMatchMode.EQUALS,
    };

    expect(
      load(generateSearchConditions(lazyState, '')).taskAssociation,
    ).toEqual(lazyState.filters.taskAssociation);
  });

  it('restores the ticket number and title filters', () => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.ticketNumber = {
      value: 'AMT-000123',
      matchMode: FilterMatchMode.CONTAINS,
    };
    lazyState.filters.title = {
      value: 'Paracetamol',
      matchMode: FilterMatchMode.CONTAINS,
    };

    const filters = load(generateSearchConditions(lazyState, ''));

    expect(filters.ticketNumber?.value).toBe('AMT-000123');
    expect(filters.title?.value).toBe('Paracetamol');
  });
});

const labelFilter = (value: CollectionFilterValue<LabelType>) => ({
  value,
  matchMode: FilterMatchMode.CUSTOM,
});

describe('Has / Has none of round trip', () => {
  it('saves has-but-not as two conditions and loads them back', () => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.labels = labelFilter({
      has: [labels[0]],
      hasMode: 'all',
      hasNone: [labels[1]],
    });

    const body = generateSearchConditions(lazyState, '');

    expect(body.searchConditions).toEqual([
      {
        key: 'labels.name',
        operation: '=',
        condition: 'and',
        valueIn: ['ARTG Cancelled'],
      },
      {
        key: 'labels.name',
        operation: '!=',
        condition: 'or',
        valueIn: ['null'],
      },
    ]);
    expect(load(body).labels).toEqual(lazyState.filters.labels);
  });

  it('loads an older Not Equals / Match Any filter as Has none of', () => {
    const body: SearchConditionBody = {
      searchConditions: [
        {
          key: 'labels.name',
          operation: '!=',
          condition: 'or',
          valueIn: ['ARTG Cancelled'],
        },
      ],
    };

    expect(load(body).labels?.value).toEqual({
      has: [],
      hasMode: 'any',
      hasNone: [labels[0]],
    });
  });

  it('keeps an older "missing at least one" rule, and saves it unchanged', () => {
    const condition = {
      key: 'externalRequestors.name',
      operation: '!=',
      condition: 'and',
      valueIn: ['Hospital', 'null'],
    };
    const restored = load({ searchConditions: [condition] });

    expect(restored.externalRequestors?.value?.legacyMissingSome).toEqual(
      externalRequestors,
    );

    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters = restored;
    expect(generateSearchConditions(lazyState, '').searchConditions).toEqual([
      condition,
    ]);
  });
});

describe('OR groups round trip', () => {
  it('sends no OR groups until one has filters', () => {
    const lazyState = addFilterGroup(generateDefaultTicketTableLazyState());

    const body = generateSearchConditions(lazyState, '');

    expect(body.searchConditions).toEqual([]);
    expect(body.orGroups).toBeUndefined();
  });

  it('saves each group and loads them back in order', () => {
    let lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.state = {
      value: [states[1]],
      matchMode: FilterMatchMode.EQUALS,
    };
    lazyState = addFilterGroup(lazyState);
    lazyState.filters.labels = labelFilter({
      has: [labels[0]],
      hasMode: 'any',
      hasNone: [],
    });

    const body = generateSearchConditions(lazyState, '');
    expect(body.searchConditions).toHaveLength(1);
    expect(body.orGroups).toHaveLength(1);

    const groups = restore(body).filterGroups;
    expect(groups).toEqual(allFilterGroups(lazyState));

    const reloaded = withFilterGroupsRestored(
      generateDefaultTicketTableLazyState(),
      groups,
    );
    expect(generateSearchConditions(reloaded, '')).toEqual(body);
  });
});

describe('quick search', () => {
  it('sends nothing for an empty quick search', () => {
    const body = generateSearchConditions(
      generateDefaultTicketTableLazyState(),
      '',
    );
    expect(body.quickSearch).toBeUndefined();
    expect(body.searchConditions).toEqual([]);
  });

  it('sends the text in its own field, apart from the column filters', () => {
    const body = generateSearchConditions(
      generateDefaultTicketTableLazyState(),
      'abc',
    );
    expect(body.quickSearch).toBe('abc');
    expect(body.searchConditions).toEqual([]);
  });

  it('loads a quick search back', () => {
    expect(
      restore({ searchConditions: [], quickSearch: 'abc' }).quickSearch,
    ).toBe('abc');
  });

  it('loads an older saved quick search into the box, not the column filters', () => {
    const body: SearchConditionBody = {
      searchConditions: [
        { key: 'ticketNumber', operation: '=', condition: 'or', value: 'abc' },
        { key: 'title', operation: '=', condition: 'or', value: 'abc' },
        { key: 'comments.text', operation: '=', condition: 'or', value: 'abc' },
        { key: 'title', operation: '=', condition: 'and', value: 'insulin' },
      ],
    };

    const restored = restore(body);

    expect(restored.quickSearch).toBe('abc');
    expect(restored.filterGroups[0].ticketNumber?.value).toBeNull();
    expect(restored.filterGroups[0].title?.value).toBe('insulin');
  });
});
