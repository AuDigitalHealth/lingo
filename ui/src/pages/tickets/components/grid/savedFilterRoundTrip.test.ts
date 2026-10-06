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
  generateGlobalSearchConditions,
  generateOrderCondition,
  generateSearchConditions,
} from './GenerateSearchConditions';
import {
  generateFilterConditions,
  generateOrderConditions,
} from './GenerateFilterConditions';
import { generateDefaultTicketTableLazyState } from '../../../../types/tickets/table';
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
// when it is loaded, by generateFilterConditions / generateOrderConditions. These tests save a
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

const load = (body: ReturnType<typeof generateSearchConditions>) =>
  generateFilterConditions(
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
    lazyState.filters.labels.constraints[0].value = [labels[0]];

    expect(load(generateSearchConditions(lazyState, '')).labels).toEqual(
      lazyState.filters.labels,
    );
  });

  it('restores an external requestor filter', () => {
    const lazyState = generateDefaultTicketTableLazyState();
    lazyState.filters.externalRequestors.constraints[0].value = [
      externalRequestors[0],
    ];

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

describe('generateGlobalSearchConditions', () => {
  it('sends nothing for an empty quick search', () => {
    expect(generateGlobalSearchConditions('')).toBeUndefined();
  });

  it('searches ticket number, title and comments for the term', () => {
    expect(generateGlobalSearchConditions('abc')).toEqual([
      { key: 'ticketNumber', operation: '=', condition: 'or', value: 'abc' },
      { key: 'title', operation: '=', condition: 'or', value: 'abc' },
      { key: 'comments.text', operation: '=', condition: 'or', value: 'abc' },
    ]);
  });
});
