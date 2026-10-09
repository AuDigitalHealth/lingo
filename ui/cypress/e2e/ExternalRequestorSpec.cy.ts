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
import { filterByTitle, visitBacklogPage } from './helpers/backlog';
import {
  createTicketViaApi,
  deleteTicketById,
  visitTicket,
} from './helpers/ticket';

const REQUESTOR = 'TestExternalRequestor';
// On an environment with many requestors (UAT has production's, about 230) this one is far down
// a dropdown that scrolls inside a popover, and Cypress cannot bring it fully into view there.
// Scroll to it, then click it without the visibility check: the click still goes to the option's
// own handler.
function pickOption(option: Cypress.Chainable<JQuery<HTMLElement>>) {
  option.scrollIntoView().click({ force: true });
}
const LABEL = 'ARTG Cancelled';

// Picks the 15th of the month an empty date picker opens on (the current one)
// and returns that date as the API sends it.
function pickThe15th(pickerTestId: string) {
  cy.get(`[data-testid="${pickerTestId}"]`)
    .find('button[aria-label^="Choose date"]')
    .click();
  cy.get('.MuiDateCalendar-root')
    .find('button[role="gridcell"]:not(.MuiPickersDay-dayOutsideMonth)')
    .contains(/^15$/)
    .click();
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  return { iso: `${today.getFullYear()}-${month}-15`, month, today };
}

function addLabelViaApi(ticket: Ticket, labelName: string) {
  cy.request<{ id: number; name: string }[]>('/api/tickets/labelType').then(
    res => {
      const label = res.body.find(l => l.name === labelName);
      expect(label, `label ${labelName}`).to.exist;
      cy.request('POST', `/api/tickets/${ticket.id}/labels/${label?.id}`);
    },
  );
}

describe('External Requestor Spec', () => {
  let ticket: Ticket | undefined;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    cy.setUpExternalRequestor();
    createTicketViaApi(`e2e-requestor-${Date.now()}`).then(t => {
      ticket = t;
    });
  });

  afterEach(() => {
    if (ticket) deleteTicketById(ticket.id);
    ticket = undefined;
  });

  it(
    'asks for an optional date requested when adding from the backlog',
    { scrollBehavior: false },
    () => {
      visitBacklogPage();
      filterByTitle(ticket.title);

      cy.get(`#ticket-er-select-${ticket.id}`).click();
      // Click the item itself: its label is a chip that does not take clicks.
      pickOption(
        cy.contains(`#ticket-er-select-${ticket.id}-container li`, REQUESTOR),
      );
      cy.get('#er-date-dialog').should(
        'contain.text',
        'Add External Requestor',
      );
      cy.get('[data-testid="er-date-confirm"]').should(
        'have.text',
        'Add without date',
      );

      const { iso, month, today } = pickThe15th('er-date-input');
      cy.get('[data-testid="er-date-input"]')
        .find('input')
        .should('have.value', `15/${month}/${today.getFullYear()}`);
      cy.get('[data-testid="er-date-confirm"]').should(
        'have.text',
        'Add with date',
      );

      cy.intercept('POST', `/api/tickets/${ticket.id}/externalRequestors/*`).as(
        'addRequestor',
      );
      cy.get('[data-testid="er-date-confirm"]').click();
      cy.wait('@addRequestor').then(({ request, response }) => {
        expect(request.body).to.deep.equal({ dateRequested: iso });
        expect(response?.statusCode).to.eq(200);
      });
      cy.get('#er-date-dialog').should('not.exist');
    },
  );

  it('can still update a ticket that has an external requestor', () => {
    visitTicket(ticket.ticketNumber);
    cy.get('#ticket-fields-edit').click();

    cy.get('#ticket-er-add-select').click();
    // The option label is a chip with pointer-events: none, so click the item.
    cy.contains('#ticket-er-add-select-container li', REQUESTOR).click();
    const { iso } = pickThe15th('ticket-er-date-input');
    cy.intercept(`/api/tickets/${ticket.id}/externalRequestors/*`).as(
      'addRequestor',
    );
    cy.get('[data-testid="ticket-er-add"]').click();
    cy.wait('@addRequestor').then(({ request, response }) => {
      expect(request.body).to.deep.equal({ dateRequested: iso });
      expect(response?.statusCode).to.eq(200);
    });
    cy.get('#ticket-fields-edit-close').click();
    cy.contains(new Date(iso).toLocaleDateString('en-AU')).should('be.visible');

    // Saving a ticket that already had a requestor used to fail with a
    // duplicate key on uq_ticket_external_requestors (#1954).
    cy.get('#ticket-header-edit').click();
    cy.get('#ticket-title-edit').type(' - renamed');
    cy.interceptPutTicket();
    cy.get('#ticket-title-save').click();
    cy.wait('@putTicket').its('response.statusCode').should('eq', 200);
    cy.get('#ticket-title').should('have.text', `${ticket.title} - renamed`);
  });

  it(
    'can add a requestor and remove a label in a bulk edit',
    { scrollBehavior: false },
    () => {
      addLabelViaApi(ticket, LABEL);
      visitBacklogPage();
      filterByTitle(ticket.title);

      cy.get('[data-testid="backlog-bulk-edit"]').click();
      cy.get(
        'tbody > tr:not(.p-datatable-emptymessage) td.p-selection-column .p-checkbox',
      )
        .should('have.length', 1)
        .click();
      // Bulk edits on the shared environment must only ever touch this ticket.
      cy.contains('Count: 1').should('be.visible');

      cy.get('#labelsToRemove').click();
      cy.contains('.p-multiselect-panel li', LABEL).scrollIntoView().click();
      cy.get('#externalRequestors').click();
      pickOption(cy.contains('.p-multiselect-panel li', REQUESTOR));
      cy.get('body').type('{esc}');

      cy.intercept('PUT', '/api/tickets/bulk').as('bulkUpdate');
      cy.get('[data-testid="bulk-edit-submit"]').click();
      cy.wait('@bulkUpdate').then(({ request, response }) => {
        const sent = request.body as Ticket[];
        expect(sent).to.have.length(1);
        expect(sent[0].id).to.eq(ticket.id);
        expect(sent[0].externalRequestors.map(e => e.name)).to.include(
          REQUESTOR,
        );
        expect(sent[0].externalRequestors[0]).to.have.property(
          'externalRequestorId',
        );
        expect(response?.statusCode).to.eq(200);
        const saved = (response?.body as Ticket[])[0];
        expect(saved.labels.map(l => l.name)).not.to.include(LABEL);
        expect(saved.externalRequestors.map(e => e.name)).to.include(REQUESTOR);
      });
    },
  );
});
