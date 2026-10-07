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

// The backlog row behind the drawer renders the same element ids.
const drawer = () => cy.get('.MuiDrawer-paper');

type Named = { id: number; name?: string; label?: string };

function idByName(path: string, name: string) {
  return cy.request<Named[]>(path).then(res => {
    const found = res.body.find(r => (r.name ?? r.label) === name);
    expect(found, `${name} in ${path}`).to.exist;
    return found?.id as number;
  });
}

const savedTicket = (ticket: Ticket) =>
  cy
    .request<Ticket>(`/api/tickets/ticketNumber/${ticket.ticketNumber}`)
    .its('body');

describe('Ticket Drawer Spec', () => {
  let ticket: Ticket | undefined;
  let release: string | undefined;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    createTicketViaApi(`e2e-drawer-${Date.now()}`).then(t => {
      ticket = t;
    });
  });

  afterEach(() => {
    // The ticket first: a release in use cannot be deleted.
    if (ticket) deleteTicketById(ticket.id);
    ticket = undefined;
    if (release) {
      idByName('/api/tickets/iterations', release).then(id =>
        cy.request('DELETE', `/api/tickets/iterations/${id}`),
      );
    }
    release = undefined;
  });

  it('saves an edited description, and cancel discards an edit', () => {
    const t = ticket as Ticket;
    visitTicket(t.ticketNumber);

    cy.get('#ticket-description-edit').click();
    cy.get('[data-testid="ticket-description-editor"] .ProseMirror').type(
      'e2e description',
    );
    cy.interceptPutTicket();
    cy.get('[data-testid="ticket-description-save"]').click();
    cy.wait('@putTicket').its('response.statusCode').should('eq', 200);
    drawer().should('contain.text', 'e2e description');
    savedTicket(t).its('description').should('contain', 'e2e description');

    cy.get('#ticket-description-edit').click();
    cy.get('[data-testid="ticket-description-editor"] .ProseMirror').type(
      ' - discarded',
    );
    cy.get('[data-testid="ticket-description-cancel"]').click();
    drawer().should('not.contain.text', 'discarded');
    savedTicket(t).its('description').should('not.contain', 'discarded');
  });

  it('shows the ticket changes in its history', () => {
    const t = ticket as Ticket;
    const renamed = `${t.title}-renamed`;
    cy.request('PATCH', `/api/tickets/${t.id}`, { title: renamed });

    visitTicket(t.ticketNumber);
    cy.get('#ticket-history-header').should('contain.text', 'changes').click();
    drawer()
      .find('.MuiAccordionDetails-root')
      .should('contain.text', t.title)
      .and('contain.text', renamed);
  });

  it('deletes the ticket from the drawer', () => {
    const t = ticket as Ticket;
    visitTicket(t.ticketNumber);

    cy.intercept('DELETE', `/api/tickets/${t.id}`).as('deleteTicket');
    cy.get('[data-testid="ticket-delete"]').click();
    cy.get('[data-testid="warning-and-proceed-btn"]').click();
    cy.wait('@deleteTicket').its('response.statusCode').should('eq', 204);
    cy.url().should('not.include', '/individual/');
    cy.request({
      url: `/api/tickets/ticketNumber/${t.ticketNumber}`,
      failOnStatusCode: false,
    })
      .its('status')
      .should('eq', 404);
    ticket = undefined;
  });

  it('clears the release, status and schedule', () => {
    const t = ticket as Ticket;
    release = `e2e-drawer-release-${Date.now()}`;
    cy.request('POST', '/api/tickets/iterations', {
      name: release,
      startDate: '2024-01-01T00:00:00.000Z',
      active: true,
      completed: false,
    });
    idByName('/api/tickets/iterations', release).then(id =>
      cy.request('PUT', `/api/tickets/${t.id}/iteration/${id}`),
    );
    idByName('/api/tickets/state', 'To Do').then(id =>
      cy.request('PUT', `/api/tickets/${t.id}/state/${id}`),
    );
    cy.request<Named[]>('/api/tickets/schedules').then(res =>
      cy.request('PUT', `/api/tickets/${t.id}/schedule/${res.body[0].id}`),
    );

    visitTicket(t.ticketNumber);
    cy.get('#ticket-fields-edit').click();
    ['iteration', 'state', 'schedule'].forEach(field => {
      cy.intercept('DELETE', `/api/tickets/${t.id}/${field}`).as(
        `clear-${field}`,
      );
      // A set field shows its value in a tooltip on hover, which can cover
      // the next select.
      drawer().find(`#ticket-${field}-select-${t.id}`).click({ force: true });
      cy.get(`#ticket-${field}-select-${t.id}-container > ul > li`)
        .eq(0)
        .click({ force: true });
      cy.wait(`@clear-${field}`)
        .its('response.statusCode')
        .should('be.within', 200, 299);
    });

    savedTicket(t).then(saved => {
      expect(saved.iteration).to.equal(null);
      expect(saved.state).to.equal(null);
      expect(saved.schedule).to.equal(null);
    });
  });

  it('will not let a closed ticket be edited', () => {
    const t = ticket as Ticket;
    idByName('/api/tickets/state', 'Closed').then(id =>
      cy.request('PUT', `/api/tickets/${t.id}/state/${id}`),
    );

    visitTicket(t.ticketNumber);
    cy.get('#ticket-fields-edit').click();
    drawer()
      .find(`#ticket-iteration-select-${t.id}`)
      .should('have.class', 'Mui-disabled');
    drawer()
      .find(`#ticket-iteration-select-${t.id}`)
      .closest('[aria-label]')
      .should('have.attr', 'aria-label', 'Ticket is Closed.');
  });
});
