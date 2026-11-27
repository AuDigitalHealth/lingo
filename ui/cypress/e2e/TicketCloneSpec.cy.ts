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

// Issue #2083: clone a ticket from its drawer.
describe('Clone ticket', () => {
  let source: Ticket | undefined;
  let clone: Ticket | undefined;
  // Tickets a test makes beyond source and clone, removed after the clone.
  let others: Ticket[] = [];

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    createTicketViaApi(`e2e-clone-${Date.now()}`).then(t => {
      source = t;
      cy.request('POST', `/api/tickets/${t.id}/comments`, {
        text: '<p>a comment to copy</p>',
      });
    });
  });

  afterEach(() => {
    // The clone first: it holds the association to the source.
    if (clone) deleteTicketById(clone.id);
    others.forEach(t => deleteTicketById(t.id));
    others = [];
    if (source) deleteTicketById(source.id);
    clone = undefined;
    source = undefined;
  });

  it('clones the open ticket, with its comments, and opens the clone', () => {
    const s = source as Ticket;
    visitTicket(s.ticketNumber);

    cy.interceptCloneTicket();
    cy.get('[data-testid="ticket-clone"]').click();
    cy.get('#ticket-clone-modal').should('contain.text', `Cloned - ${s.title}`);
    cy.get('[data-testid="ticket-clone-copy-comments"] input').check();
    cy.get('[data-testid="ticket-clone-confirm"]').click();

    cy.wait('@cloneTicket').then(({ request, response }) => {
      expect(request.body).to.deep.equal({
        copyAttachments: false,
        copyComments: true,
      });
      expect(response?.statusCode).to.eq(200);
      clone = response?.body as Ticket;
      expect(clone.title).to.eq(`Cloned - ${s.title}`);
      expect(clone.ticketNumber).not.to.eq(s.ticketNumber);

      cy.url().should('include', `/individual/${clone.ticketNumber}`);
      cy.get('#ticket-title').should('contain.text', `Cloned - ${s.title}`);
      cy.request<Ticket>(`/api/tickets/ticketNumber/${clone.ticketNumber}`)
        .its('body.comments')
        .should('have.length', 1);
    });
  });

  it('closes without cloning when cancelled', () => {
    const s = source as Ticket;
    visitTicket(s.ticketNumber);

    cy.interceptCloneTicket();
    cy.get('[data-testid="ticket-clone"]').click();
    cy.get('[data-testid="ticket-clone-cancel"]').click();
    cy.get('#ticket-clone-modal').should('not.exist');
    cy.url().should('include', `/individual/${s.ticketNumber}`);
    cy.get('@cloneTicket.all').should('have.length', 0);
  });

  it('asks for a shorter title when the prefix would make it too long', () => {
    // 250 characters fit a ticket; "Cloned - " plus them does not.
    createTicketViaApi(`e2e-clone-long-${Date.now()}-`.padEnd(250, 'x')).then(
      long => {
        others.push(long);
        visitTicket(long.ticketNumber);
        cy.interceptCloneTicket();
        cy.get('[data-testid="ticket-clone"]').click();
        cy.get('[data-testid="ticket-clone-title-alert"]').should('be.visible');
        cy.get('[data-testid="ticket-clone-confirm"]').should('be.disabled');

        const shorter = `Cloned - e2e-clone-short-${Date.now()}`;
        cy.get('[data-testid="ticket-clone-title"] textarea')
          .first()
          .clear()
          .type(shorter);
        cy.get('[data-testid="ticket-clone-confirm"]')
          .should('not.be.disabled')
          .click();

        cy.wait('@cloneTicket').then(({ request, response }) => {
          expect(request.body).to.deep.equal({
            copyAttachments: false,
            copyComments: false,
            title: shorter,
          });
          expect(response?.statusCode).to.eq(200);
          clone = response?.body as Ticket;
          expect(clone.title).to.eq(shorter);
          cy.get('#ticket-title').should('contain.text', shorter);
        });
      },
    );
  });
});
