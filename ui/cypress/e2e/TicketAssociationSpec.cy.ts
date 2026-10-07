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
  createTicketViaApi,
  deleteTicketById,
  visitTicket,
} from './helpers/ticket';

const drawer = () => cy.get('.MuiDrawer-paper');

// Opens the Add Association dialog on the current ticket and searches for
// `other`, yielding its option in the list.
function searchForTicket(other: Ticket) {
  drawer().find('[data-testid="ticket-association-add"]').click();
  cy.get('[data-testid="ticket-association-input"]')
    .find('input')
    .type(other.title);
  return cy.contains('.MuiAutocomplete-listbox li', other.ticketNumber, {
    timeout: 10000,
  });
}

describe('Ticket Association Spec', () => {
  let source: Ticket | undefined;
  let target: Ticket | undefined;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    const stamp = Date.now();
    createTicketViaApi(`e2e-association-source-${stamp}`).then(t => {
      source = t;
    });
    createTicketViaApi(`e2e-association-target-${stamp}`).then(t => {
      target = t;
    });
  });

  afterEach(() => {
    // Deleting a ticket removes its associations.
    if (source) deleteTicketById(source.id);
    if (target) deleteTicketById(target.id);
    source = undefined;
    target = undefined;
  });

  it('links two tickets, shows the link on both, and removes it', () => {
    const from = source as Ticket;
    const to = target as Ticket;

    visitTicket(from.ticketNumber);
    cy.intercept('POST', '/api/tickets/ticketAssociation/**').as('link');
    searchForTicket(to).click();
    cy.get('[data-testid="ticket-association-submit"]').click();
    cy.wait('@link').its('response.statusCode').should('eq', 201);

    drawer()
      .contains('Linked to:')
      .parent()
      .should('contain.text', to.ticketNumber);

    visitTicket(to.ticketNumber);
    drawer()
      .contains('Linked From:')
      .parent()
      .should('contain.text', from.ticketNumber);

    // A ticket that is already linked, either way, cannot be picked again.
    searchForTicket(from).should('have.attr', 'aria-disabled', 'true');
    // The first Escape closes the option list, the second the dialog.
    cy.get('body').type('{esc}{esc}');
    cy.contains('Add Ticket Association').should('not.exist');

    cy.intercept('DELETE', '/api/tickets/ticketAssociation/*').as('unlink');
    drawer().find('[data-testid^="ticket-association-delete-"]').click();
    cy.get('[data-testid="confirmation-modal-action-button"]').click();
    cy.wait('@unlink').its('response.statusCode').should('be.within', 200, 299);
    drawer().contains('Linked From:').should('not.exist');
  });
});
