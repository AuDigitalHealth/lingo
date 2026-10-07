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

import { Task } from '../../src/types/task';

// /api/tasks is served from fixtures/test-tasks.json (AUAMT-9901..9905), adjusted
// to the logged-in user, so these tests check what each page selects without
// creating Authoring Platform tasks or depending on what dev holds.
//   9901 New               assigned to the logged-in user
//   9902 In Progress       logged-in user is a reviewer
//   9903 Ready For Review  someone else's
//   9904 In Review         someone else's
//   9905 Review Completed  someone else's
function stubTasksForCurrentUser() {
  cy.request<{ login: string }>('/api/auth')
    .its('body.login')
    .then(login => {
      cy.fixture<Task[]>('test-tasks.json').then(tasks => {
        const mine = { username: login, displayName: login, email: '' };
        tasks[0].assignee = { ...tasks[0].assignee, ...mine };
        tasks[1].reviewers = [mine as Task['reviewers'][number]];
        cy.intercept('GET', '/api/tasks', { body: tasks }).as('getTasks');
      });
    });
}

// Retried as a whole until the grid shows exactly these tasks: the rows render
// in stages, so reading them once can catch a partial list.
function expectShownTasks(expected: string[]) {
  cy.get('.MuiDataGrid-row', { timeout: 30000 }).should($rows => {
    const keys = [...$rows]
      .map(row => /AUAMT-99\d\d/.exec(row.textContent ?? '')?.[0])
      .filter(Boolean)
      .sort();
    expect(keys).to.deep.equal(expected);
  });
}

describe('Task Spec', () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    stubTasksForCurrentUser();
  });

  it('shows the tasks I own or review on My Tasks', () => {
    cy.visit('/dashboard/tasks');
    cy.wait('@getTasks');
    expectShownTasks(['AUAMT-9901', 'AUAMT-9902']);
  });

  it('shows every task on All Tasks', () => {
    cy.visit('/dashboard/tasks/all');
    cy.wait('@getTasks');
    expectShownTasks([
      'AUAMT-9901',
      'AUAMT-9902',
      'AUAMT-9903',
      'AUAMT-9904',
      'AUAMT-9905',
    ]);
  });

  it('shows only tasks in review on Tasks Needing Review', () => {
    cy.visit('/dashboard/tasks/needReview');
    cy.wait('@getTasks');
    expectShownTasks(['AUAMT-9904']);
  });
});
