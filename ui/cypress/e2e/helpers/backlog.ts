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

import { Interception } from 'cypress/types/net-stubbing';
import {
  ExternalRequestor,
  Iteration,
  Ticket,
} from '../../../src/types/tickets/ticket';

export function visitBacklogPage() {
  cy.visit('/dashboard');
  // The dashboard nav can be slow to render (shared dev env / proxy latency),
  // so wait beyond Cypress's 4s default for the backlog link.
  cy.waitForGetTicketList(() => {
    cy.get('#backlog', { timeout: 30000 }).click();
  });
  cy.url().should('include', 'dashboard/tickets/backlog');
}

export function closeTicket() {
  cy.get('[data-testid="close-ticket"]').click();
}

export function createTicket(title: string): Cypress.Chainable<Ticket> {
  visitBacklogPage();

  cy.get('[data-testid="create-ticket"]').click();
  cy.get('[data-testid="create-ticket-title"]').type(title);
  // Intercept the POST request to /api/tickets
  cy.intercept('POST', '/api/tickets').as('createTicketRequest');

  cy.get('[data-testid="create-ticket-submit"]').click();

  // Wait for the intercepted request and return its response body as a Ticket
  return cy.wait('@createTicketRequest').then(interception => {
    if (interception.response && interception.response.statusCode === 200) {
      return interception.response.body as Ticket;
    } else {
      throw new Error('Failed to create ticket or invalid response');
    }
  });
}

export function visitDashboard() {
  cy.visit('/dashboard');
  cy.url().should('include', 'dashboard');
}

export function interceptAndFakeJiraUsers(): void {
  const filePath = '/cypress/fixtures/test-jiraUsers.json';
  const workingDirectory = Cypress.config('fileServerFolder');

  cy.readFile(`${workingDirectory}${filePath}`).then(usersData => {
    cy.intercept('GET', '/api/users', {
      statusCode: 200,
      body: usersData,
    }).as('getUsers');
  });
}

// Fixture payloads (previously cypress/fixtures/test-iteration.json and
// test-external-requestor.json). Inlined as constants because these plain
// async helpers can't use cy.readFile — a queued Cypress command can't be
// awaited from a Promise.
const TEST_ITERATION = {
  name: 'TestIteration',
  startDate: '2024-09-30T14:00:00.000Z',
  endDate: '2024-10-30T14:00:00.000Z',
  active: true,
  completed: false,
};

const TEST_EXTERNAL_REQUESTOR = {
  name: 'TestExternalRequestor',
  description: 'A test',
  displayColor: '#F04134',
};

// Ensure the test iteration EXISTS (idempotent get-or-create). Called from
// BacklogSpec / TicketSpec `beforeEach`, so it must be safe to run repeatedly.
//
// The original reset — DELETE every iteration, then POST the fixture — could
// never work on the shared/populated dev environment and was disabled:
//   • DELETE → 409 ResourceInUseProblem: an iteration mapped to any ticket
//     can't be deleted (IterationController.deleteIteration), and a blanket
//     delete would wipe other users' shared data.
//   • POST  → 409 ResourceAlreadyExists: once the fixture iteration exists,
//     re-POSTing the same name conflicts (IterationController.createIteration).
// Both 409s are intentional backend guards, not bugs — so the correct test
// setup is get-or-create: reuse the fixture iteration when present, create it
// only when missing.
export async function setUpIteration(): Promise<Iteration> {
  const existing = (await fetch('/api/tickets/iterations', {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  }).then(res => res.json())) as Iteration[];

  const found = existing.find(i => i.name === TEST_ITERATION.name);
  if (found) {
    return found;
  }

  const response = await fetch('/api/tickets/iterations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(TEST_ITERATION),
  });

  // Tolerate a concurrent create (409 ResourceAlreadyExists): re-fetch and use
  // the existing iteration.
  if (response.status === 409) {
    const refetched = (await fetch('/api/tickets/iterations', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    }).then(res => res.json())) as Iteration[];
    const conflict = refetched.find(i => i.name === TEST_ITERATION.name);
    if (conflict) {
      return conflict;
    }
  }
  if (!response.ok) {
    throw new Error(
      `Failed to create test iteration (${response.status}): ${await response.text()}`,
    );
  }
  return (await response.json()) as Iteration;
}

// Ensure the test external requestor EXISTS (idempotent get-or-create) — same
// rationale and 409 guards as setUpIteration above
// (ExternalRequestorController.createExternalRequestor / deleteExternalRequestor).
export async function setUpExternalRequestor(): Promise<ExternalRequestor> {
  const existing = (await fetch('/api/tickets/externalRequestors', {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  }).then(res => res.json())) as ExternalRequestor[];

  const found = existing.find(e => e.name === TEST_EXTERNAL_REQUESTOR.name);
  if (found) {
    return found;
  }

  const response = await fetch('/api/tickets/externalRequestors', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(TEST_EXTERNAL_REQUESTOR),
  });

  if (response.status === 409) {
    const refetched = (await fetch('/api/tickets/externalRequestors', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    }).then(res => res.json())) as ExternalRequestor[];
    const conflict = refetched.find(
      e => e.name === TEST_EXTERNAL_REQUESTOR.name,
    );
    if (conflict) {
      return conflict;
    }
  }
  if (!response.ok) {
    throw new Error(
      `Failed to create test external requestor (${response.status}): ${await response.text()}`,
    );
  }
  return (await response.json()) as ExternalRequestor;
}

// Column positions in the backlog table, matching defaultTableFields in
// src/pages/tickets/helpers/backlog.ts.
export const columnsIndex = {
  priority: 0,
  ticketNumber: 1,
  title: 2,
  schedule: 3,
  release: 4,
  status: 5,
  labels: 6,
  externalRequestors: 7,
  task: 8,
  assignee: 9,
  dueDate: 10,
  created: 11,
};

export function openFilter(index: number) {
  cy.get('.p-datatable-thead > tr > th')
    .eq(index)
    .find('.p-column-filter-menu-button')
    .click();
}

export function testNumberOfRows(count: number) {
  if (count === 0) {
    cy.get('tbody > tr').contains('No Tickets Found');
  } else {
    // Exclude PrimeReact's empty-message row, which is a real <tr> in tbody
    // that would otherwise be miscounted as a result.
    cy.get('tbody > tr:not(.p-datatable-emptymessage)')
      .should('exist')
      .and('have.length', count);
  }
}

// Saved filters and export presets are shared by the whole team, so a spec that
// creates one must remove it. Looked up by name because afterEach does not know
// the id a failed test was given.
export function deleteTicketFilterByName(name: string) {
  cy.request<{ id: number; name: string }[]>('/api/tickets/ticketFilters').then(
    res => {
      res.body
        .filter(f => f.name === name)
        .forEach(f => {
          cy.request({
            method: 'DELETE',
            url: `/api/tickets/ticketFilters/${f.id}`,
            failOnStatusCode: false,
          });
        });
    },
  );
}

export function deleteExportPresetByName(name: string) {
  cy.request<{ id: number; name: string }[]>('/api/tickets/exportPresets').then(
    res => {
      res.body
        .filter(p => p.name === name)
        .forEach(p => {
          cy.request({
            method: 'DELETE',
            url: `/api/tickets/exportPresets/${p.id}`,
            failOnStatusCode: false,
          });
        });
    },
  );
}

// Runs action and yields the backlog search it triggers. The intercept is
// registered fresh each time, so it always yields the search this action caused
// rather than an earlier one still unconsumed on @getTicketList.
export function captureSearch(action: () => void) {
  cy.intercept('POST', '/api/tickets/search?**').as('capturedSearch');
  action();
  return cy.wait('@capturedSearch');
}

export interface SearchCondition {
  key: string;
  operation: string;
  condition: string;
  value?: string;
}

// Like captureSearch, but yields the first search that carries `condition`. On a slower
// environment (UAT) a search from the step before can still arrive after the action, so the
// first search seen is not necessarily the one the action caused.
export function captureSearchWith(
  action: () => void,
  condition: SearchCondition,
  attempts = 5,
) {
  cy.intercept('POST', '/api/tickets/search?**').as('capturedSearch');
  action();
  return waitForSearchWith(condition, attempts);
}

function waitForSearchWith(
  condition: SearchCondition,
  attempts: number,
): Cypress.Chainable<Interception> {
  return cy.wait('@capturedSearch').then(interception => {
    const body = interception.request.body as {
      searchConditions?: SearchCondition[];
    };
    const found = (body.searchConditions ?? []).some(c =>
      Cypress._.isEqual(c, condition),
    );
    if (found) {
      return interception;
    }
    if (attempts <= 1) {
      throw new Error(
        `No backlog search carried ${JSON.stringify(condition)}; the last sent ${JSON.stringify(body.searchConditions)}`,
      );
    }
    return waitForSearchWith(condition, attempts - 1);
  });
}

export function filterByTitle(title: string) {
  openFilter(columnsIndex.title);
  cy.get('[data-testid="title-filter-input"]').type(title, { delay: 50 });
  captureSearch(() => {
    cy.get('button[aria-label="Apply"]:visible').click();
  });
  cy.get('body').click();
  testNumberOfRows(1);
}

// Picks a match mode in the open column filter menu.
export function chooseFilterMatchMode(label: string) {
  cy.get('.p-column-filter-matchmode-dropdown').click();
  // The list scrolls, and these specs run with scrollBehavior: false.
  cy.get('.p-dropdown-items-wrapper')
    .find('li')
    .contains(label)
    .scrollIntoView()
    .click();
}

export function saveFilterAsNew(name: string) {
  cy.get('[data-testid="backlog-filter-save"]').click();
  cy.get('body').then($body => {
    // Once a filter is loaded the modal defaults to updating it.
    if ($body.find('[data-testid="save-filter-mode-new"]').length > 0) {
      cy.get('[data-testid="save-filter-mode-new"]').click();
    }
  });
  cy.get('[data-testid="save-filter-modal-input"]').find('input').type(name);
  cy.intercept('POST', '/api/tickets/ticketFilters').as('postTicketFilter');
  cy.get('[data-testid="save-filter-modal-save"]').click();
  return cy.wait('@postTicketFilter');
}

// Loads a saved filter and yields the search it triggers: the first one, or, given `expected`,
// the first that carries that condition (see captureSearchWith).
export function loadSavedFilter(name: string, expected?: SearchCondition) {
  cy.get('[data-testid="backlog-filter-load"]').click();
  cy.get('[data-testid="load-filter-modal-input"]').click();
  cy.get('[data-testid="load-filter-modal-input-dropdown"] li')
    .contains(name)
    .click();
  const submit = () => {
    cy.get('[data-testid="load-filter-modal-submit"]').click();
  };
  return expected ? captureSearchWith(submit, expected) : captureSearch(submit);
}
