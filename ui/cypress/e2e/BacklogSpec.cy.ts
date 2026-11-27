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

import { Ticket } from '../../src/types/tickets/ticket';
import {
  columnsIndex,
  filterByTitle,
  openFilter,
  testNumberOfRows,
  visitBacklogPage,
} from './helpers/backlog';
import { createTicketViaApi, deleteTicketById } from './helpers/ticket';

type Named = { id: number; name?: string; label?: string };

// Finds a reference-data row by name (or label, for states) and yields its id.
function idByName(path: string, name: string) {
  return cy.request<Named[]>(path).then(res => {
    const found = res.body.find(r => (r.name ?? r.label) === name);
    expect(found, `${name} in ${path}`).to.exist;
    return found?.id as number;
  });
}

// The table also searches on its own (a late reply to an earlier filter, for
// one), so the first search after Apply is not necessarily the one Apply caused.
// One handler per test tags only the search carrying the condition being waited
// for, under an alias unique to that step. (Filters accumulate, so a handler per
// filter would also tag every later search.)
let awaited: { key: string; alias: string } | undefined;

function watchFilteredSearches() {
  awaited = undefined;
  cy.intercept('POST', '/api/tickets/search?**', req => {
    if (awaited && JSON.stringify(req.body).includes(`"${awaited.key}"`)) {
      req.alias = awaited.alias;
    }
  });
}

// Picks one value in a multi-select column filter, applies it, and yields the
// search that carries the new condition.
function filterOn(
  column: number,
  inputTestId: string,
  value: string,
  conditionKey: string,
) {
  openFilter(column);
  cy.get(`[data-testid="${inputTestId}"]`).click();
  cy.contains('.p-multiselect-panel li', value).scrollIntoView().click();
  // Close the options panel with its own button: clicking the input again can
  // reopen it, and the open panel covers Apply.
  cy.get('.p-multiselect-panel .p-multiselect-close').click();
  cy.get('.p-multiselect-panel').should('not.exist');
  cy.then(() => {
    awaited = { key: conditionKey, alias: `filtered-${conditionKey}` };
  });
  cy.get('button[aria-label="Apply"]:visible').click();
  return cy.wait(`@filtered-${conditionKey}`);
}

const conditionFor = (key: string) => ({
  key,
  operation: '=',
  condition: 'and',
});

describe('Backlog Spec', () => {
  let ticketIds: number[] = [];
  let label: string | undefined;
  let release: string | undefined;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
  });

  afterEach(() => {
    // Tickets first: a label or release in use cannot be deleted.
    ticketIds.forEach(id => deleteTicketById(id));
    ticketIds = [];
    if (label) {
      idByName('/api/tickets/labelType', label).then(id =>
        cy.request('DELETE', `/api/tickets/labelType/${id}`),
      );
    }
    if (release) {
      idByName('/api/tickets/iterations', release).then(id =>
        cy.request('DELETE', `/api/tickets/iterations/${id}`),
      );
    }
    label = undefined;
    release = undefined;
  });

  it('shows the backlog and its controls', () => {
    visitBacklogPage();
    cy.get('tbody > tr', { timeout: 10000 }).should('exist');
    cy.get('.p-datatable-thead').should('be.visible');
    cy.get('[data-testid="create-ticket"]').should('be.visible');
    cy.get('[data-testid="backlog-filter-save"]').should('be.visible');
  });

  it('creates a ticket from the create ticket modal', () => {
    const title = `e2e-backlog-create-${Date.now()}`;
    visitBacklogPage();
    cy.get('[data-testid="create-ticket"]').click();
    cy.get('[data-testid="create-ticket-title"]').type(title);
    cy.intercept('POST', '/api/tickets').as('createTicket');
    cy.get('[data-testid="create-ticket-submit"]').click();

    cy.wait('@createTicket').then(({ response }) => {
      expect(response?.statusCode).to.eq(200);
      ticketIds.push((response?.body as Ticket).id);
    });
    cy.get('#ticket-title').should('have.text', title);
  });

  // Issue #2082: several titles in one go, added with the button, Enter and a pasted list.
  it('creates several tickets from the create ticket modal', () => {
    const stamp = Date.now();
    const titles = [1, 2, 3, 4].map(n => `e2e-backlog-multi-${stamp}-${n}`);
    visitBacklogPage();
    cy.get('[data-testid="create-ticket"]').click();
    cy.get('[data-testid="create-ticket-title"] input').type(titles[0]);
    cy.get('[data-testid="create-ticket-add-title"]').click();
    cy.get('[data-testid="create-ticket-title-1"] input')
      .should('have.focus')
      .type(`${titles[1]}{enter}`);
    cy.get('[data-testid="create-ticket-title-2"] input')
      .should('have.focus')
      .trigger('paste', {
        clipboardData: {
          getData: () => `${titles[2]}\n\n${titles[3]}\n`,
        },
      });
    cy.get('[data-testid="create-ticket-title-3"] input').should(
      'have.value',
      titles[3],
    );
    // A blank row is ignored, and a removed one is not created.
    cy.get('[data-testid="create-ticket-add-title"]').click();
    cy.get('[data-testid="create-ticket-add-title"]').click();
    cy.get('[data-testid="create-ticket-title-5"] input').type('to remove');
    cy.get('[data-testid="create-ticket-remove-title-5"]').click();

    cy.intercept('POST', '/api/tickets').as('createTicket');
    cy.get('[data-testid="create-ticket-submit"]')
      .should('have.text', 'Create 4 Tickets')
      .click();

    for (const expected of titles) {
      cy.wait('@createTicket').then(({ request, response }) => {
        expect(response?.statusCode).to.eq(200);
        expect(request.body).to.deep.equal({ title: expected });
        ticketIds.push((response?.body as Ticket).id);
      });
    }
    cy.get('#create-ticket-modal').should('not.exist');
    cy.contains('Created 4 tickets').should('be.visible');
    cy.url().should('not.include', '/individual/');
  });

  it(
    'filters on priority, label, release and status',
    { scrollBehavior: false },
    () => {
      const stamp = Date.now();
      label = `e2e-backlog-label-${stamp}`;
      release = `e2e-backlog-release-${stamp}`;
      cy.request('POST', '/api/tickets/labelType', {
        name: label,
        description: 'e2e backlog filter',
      });
      cy.request('POST', '/api/tickets/iterations', {
        name: release,
        startDate: '2024-01-01T00:00:00.000Z',
        active: true,
        completed: false,
      });

      createTicketViaApi(`e2e-backlog-filters-${stamp}`).then(ticket => {
        ticketIds.push(ticket.id);
        idByName('/api/tickets/priorityBuckets', '1').then(id =>
          cy.request('PUT', `/api/tickets/${ticket.id}/priorityBuckets/${id}`),
        );
        idByName('/api/tickets/labelType', label as string).then(id =>
          cy.request('POST', `/api/tickets/${ticket.id}/labels/${id}`),
        );
        idByName('/api/tickets/iterations', release as string).then(id =>
          cy.request('PUT', `/api/tickets/${ticket.id}/iteration/${id}`),
        );
        idByName('/api/tickets/state', 'To Do').then(id =>
          cy.request('PUT', `/api/tickets/${ticket.id}/state/${id}`),
        );

        watchFilteredSearches();
        visitBacklogPage();
        filterByTitle(ticket.title);

        // Each filter is added to the ones before it, and the ticket matches
        // them all.
        filterOn(
          columnsIndex.priority,
          'priority-filter-input',
          '1',
          'priorityBucket.name',
        )
          .its('request.body.searchConditions')
          .should('deep.include', {
            ...conditionFor('priorityBucket.name'),
            valueIn: ['1'],
          });
        testNumberOfRows(1);

        filterOn(
          columnsIndex.labels,
          'label-filter-input',
          label as string,
          'labels.name',
        )
          .its('request.body.searchConditions')
          .should('deep.include', {
            ...conditionFor('labels.name'),
            condition: 'or',
            valueIn: [label],
          });
        testNumberOfRows(1);

        filterOn(
          columnsIndex.release,
          'iteration-filter-input',
          release as string,
          'iteration.name',
        )
          .its('request.body.searchConditions')
          .should('deep.include', {
            ...conditionFor('iteration.name'),
            valueIn: [release],
          });
        testNumberOfRows(1);

        filterOn(
          columnsIndex.status,
          'state-filter-input',
          'To Do',
          'state.label',
        )
          .its('request.body.searchConditions')
          .should('deep.include', {
            ...conditionFor('state.label'),
            valueIn: ['To Do'],
          });
        testNumberOfRows(1);
      });
    },
  );
});
