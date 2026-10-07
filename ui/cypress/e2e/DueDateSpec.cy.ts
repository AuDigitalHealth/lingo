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
  captureSearch,
  chooseFilterMatchMode,
  columnsIndex,
  deleteTicketFilterByName,
  filterByTitle,
  loadSavedFilter,
  openFilter,
  saveFilterAsNew,
  testNumberOfRows,
  visitBacklogPage,
} from './helpers/backlog';
import {
  createTicketViaApi,
  deleteTicketById,
  setDueDateViaApi,
  visitTicket,
} from './helpers/ticket';

const IS_NOT_NULL = {
  key: 'duedate',
  operation: 'isNotNull',
  condition: 'and',
};
const IS_NULL = { key: 'duedate', operation: 'isNull', condition: 'and' };

// Formats a due date the way TicketFields renders it.
function displayedDueDate(isoDate: string) {
  return new Date(isoDate).toLocaleDateString(undefined, {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
}

describe('Due Date Spec', () => {
  let ticket: Ticket | undefined;
  let filterName: string | undefined;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    createTicketViaApi(`e2e-due-date-${Date.now()}`).then(t => {
      ticket = t;
    });
  });

  afterEach(() => {
    if (ticket) deleteTicketById(ticket.id);
    if (filterName) deleteTicketFilterByName(filterName);
    ticket = undefined;
    filterName = undefined;
  });

  it('can set and clear a due date on a ticket', () => {
    // An empty picker opens on the current month.
    const today = new Date();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const expected = `${today.getFullYear()}-${month}-15`;

    visitTicket(ticket.ticketNumber);
    cy.get('#ticket-fields-edit').click();
    cy.intercept('PUT', '/api/tickets/*/dueDate').as('putDueDate');

    cy.get('[data-testid="ticket-due-date-input"]')
      .find('button[aria-label^="Choose date"]')
      .click();
    cy.get('.MuiDateCalendar-root')
      .find('button[role="gridcell"]:not(.MuiPickersDay-dayOutsideMonth)')
      .contains(/^15$/)
      .click();

    cy.wait('@putDueDate').then(({ request, response }) => {
      expect(request.body).to.deep.equal({ dueDate: expected });
      expect(response?.statusCode).to.eq(200);
      expect((response?.body as Ticket).dueDate).to.eq(expected);
    });
    cy.get('#ticket-fields-edit-close').click();
    cy.get('[data-testid="ticket-due-date-value"]').should(
      'have.text',
      displayedDueDate(expected),
    );

    cy.get('#ticket-fields-edit').click();
    cy.get('[data-testid="ticket-due-date-input"]').find('input').focus();
    cy.get('[data-testid="ticket-due-date-input"]')
      .find('button.clearButton')
      .click({ force: true });
    cy.wait('@putDueDate')
      .its('request.body')
      .should('deep.equal', { dueDate: null });
    cy.get('#ticket-fields-edit-close').click();
    cy.get('[data-testid="ticket-due-date-value"]').should('not.exist');
  });

  it(
    'filters the backlog on whether the due date is blank',
    { scrollBehavior: false },
    () => {
      setDueDateViaApi(ticket.id, '2030-01-15');
      visitBacklogPage();
      filterByTitle(ticket.title);

      openFilter(columnsIndex.dueDate);
      captureSearch(() => chooseFilterMatchMode('Is Not Blank'))
        .its('request.body.searchConditions')
        .should('deep.include', IS_NOT_NULL);
      cy.get('[data-testid="blank-date-filter-note"]').should(
        'have.text',
        'Tickets with a date',
      );
      testNumberOfRows(1);

      captureSearch(() => chooseFilterMatchMode('Is Blank'))
        .its('request.body.searchConditions')
        .should('deep.include', IS_NULL);
      cy.get('[data-testid="blank-date-filter-note"]').should(
        'have.text',
        'Tickets with no date',
      );
      testNumberOfRows(0);
    },
  );

  it(
    'restores a due date blank filter from a saved filter',
    { scrollBehavior: false },
    () => {
      filterName = `e2e-due-date-${Date.now()}`;
      setDueDateViaApi(ticket.id, '2030-01-15');
      visitBacklogPage();
      filterByTitle(ticket.title);
      openFilter(columnsIndex.dueDate);
      captureSearch(() => chooseFilterMatchMode('Is Not Blank'));
      cy.get('body').click();

      saveFilterAsNew(filterName)
        .its('request.body.filter.searchConditions')
        .should('deep.include', IS_NOT_NULL);

      captureSearch(() => {
        cy.get('[data-testid="backlog-filter-clear"]').click();
      });

      loadSavedFilter(filterName)
        .its('request.body.searchConditions')
        .should('deep.include', IS_NOT_NULL);
      testNumberOfRows(1);

      openFilter(columnsIndex.dueDate);
      cy.get('[data-testid="blank-date-filter-note"]').should(
        'have.text',
        'Tickets with a date',
      );
    },
  );
});
