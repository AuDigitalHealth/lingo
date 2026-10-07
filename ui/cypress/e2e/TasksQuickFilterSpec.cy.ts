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

// /api/tasks is stubbed from fixtures/test-tasks.json, so these tests change
// nothing and do not depend on what tasks the Authoring Platform holds.
const quickFilter = () => cy.get('.MuiDataGrid-root input[type="search"]');

describe('Tasks Quick Filter Spec', () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    cy.intercept('GET', '/api/tasks', { fixture: 'test-tasks.json' }).as(
      'getTasks',
    );
  });

  it('lists a task in the Ready For Review status', () => {
    cy.visit('/dashboard/tasks/all');
    cy.wait('@getTasks');
    // The first load of the task list can take 20s or more.
    cy.contains('e2e stub ready for review task', { timeout: 30000 }).should(
      'be.visible',
    );
    cy.contains('AUAMT-9903').should('be.visible');
    cy.contains("It looks like we're having issues").should('not.exist');
  });

  it('narrows the task list with the quick filter', () => {
    cy.visit('/dashboard/tasks/all');
    cy.wait('@getTasks');
    cy.contains('e2e stub alpha task', { timeout: 30000 }).should('be.visible');

    quickFilter().type('e2e stub ready for review', { delay: 50 });
    quickFilter().should('have.value', 'e2e stub ready for review');
    cy.get('.MuiDataGrid-row')
      .should('have.length', 1)
      .and('contain.text', 'e2e stub ready for review task');
  });
});
