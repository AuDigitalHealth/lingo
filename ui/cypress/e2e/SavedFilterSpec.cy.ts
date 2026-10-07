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
  deleteTicketFilterByName,
  filterByTitle,
  loadSavedFilter,
  saveFilterAsNew,
  visitBacklogPage,
} from './helpers/backlog';
import { createTicketViaApi, deleteTicketById } from './helpers/ticket';

describe('Saved Filter Spec', () => {
  let ticket: Ticket | undefined;
  let filterName: string | undefined;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    createTicketViaApi(`e2e-saved-filter-${Date.now()}`).then(t => {
      ticket = t;
    });
    filterName = `e2e-saved-filter-${Date.now()}`;
  });

  afterEach(() => {
    if (ticket) deleteTicketById(ticket.id);
    if (filterName) deleteTicketFilterByName(filterName);
    ticket = undefined;
    filterName = undefined;
  });

  it(
    'shows which filter is loaded and updates it in place',
    { scrollBehavior: false },
    () => {
      visitBacklogPage();
      filterByTitle(ticket.title);
      saveFilterAsNew(filterName).its('response.statusCode').should('eq', 200);

      cy.get('[data-testid="backlog-filter-clear"]').click();
      cy.get('[data-testid="backlog-filter-load"]').should(
        'not.contain.text',
        'Loaded:',
      );
      loadSavedFilter(filterName);
      cy.get('[data-testid="backlog-filter-load"]')
        .should('contain.text', 'Loaded:')
        .and('contain.text', filterName.slice(0, 20));

      cy.intercept('POST', '/api/tickets/ticketFilters').as('postFilter');
      cy.intercept('PUT', '/api/tickets/ticketFilters/*').as('putFilter');
      cy.get('[data-testid="backlog-filter-save"]').click();
      cy.get('[data-testid="save-filter-mode-new"]').should('be.visible');
      cy.get('[data-testid="save-filter-mode-update"]')
        .should('be.visible')
        .click();
      cy.get('[data-testid="save-filter-modal-save"]')
        .should('have.text', 'Update Filter')
        .click();
      cy.wait('@putFilter').its('response.statusCode').should('eq', 200);
      cy.get('@postFilter.all').should('have.length', 0);
    },
  );

  it(
    'will not save a filter under a name that is already taken',
    { scrollBehavior: false },
    () => {
      visitBacklogPage();
      filterByTitle(ticket.title);
      saveFilterAsNew(filterName).its('response.statusCode').should('eq', 200);

      cy.get('[data-testid="backlog-filter-save"]').click();
      cy.get('[data-testid="save-filter-modal-input"]')
        .find('input')
        .type(filterName);
      cy.get('[data-testid="save-filter-modal-input"]').should(
        'contain.text',
        'A filter with this name already exists',
      );
      cy.get('[data-testid="save-filter-modal-save"]').should('be.disabled');
    },
  );
});
