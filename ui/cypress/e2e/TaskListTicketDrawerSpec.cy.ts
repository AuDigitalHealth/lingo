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
import { createTicketViaApi, deleteTicketById } from './helpers/ticket';

/**
 * Opening a ticket from a task list used to navigate the author to the backlog, losing the page
 * they were working on (#2070). It now opens in a drawer over the list.
 *
 * /api/tasks is stubbed from fixtures/test-tasks.json, so AUAMT-9901 exists only in the stub -
 * the backend stores a task association by key without asking the Authoring Platform, so no real
 * task is involved. Same approach as TaskAssociationSpec.
 *
 * The fixture task is assigned to "e2e-stub" rather than the signed-in user, so it does not
 * appear on My Tasks. All Tasks applies no assignee filter and exercises the same sibling route,
 * so that is where the list behaviour is covered.
 */
const TASK = 'AUAMT-9901';
const drawer = () => cy.get('.MuiDrawer-paper');
const ticketLink = (ticketNumber: string) =>
  cy.contains('a.task-details-link', ticketNumber);

describe('Task list ticket drawer', () => {
  let ticket: Ticket | undefined;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    cy.intercept('GET', '/api/tasks', { fixture: 'test-tasks.json' });
    createTicketViaApi(`e2e-task-drawer-${Date.now()}`).then(t => {
      ticket = t;
      // Puts the ticket in the task list's Tickets column.
      cy.request('POST', `/api/tickets/${t.id}/taskAssociations/${TASK}`);
    });
  });

  afterEach(() => {
    // Deleting the ticket removes its task association.
    if (ticket) deleteTicketById(ticket.id);
    ticket = undefined;
  });

  it('opens the ticket over All Tasks instead of going to the backlog', () => {
    const t = ticket as Ticket;
    cy.visit('/dashboard/tasks/all');

    ticketLink(t.ticketNumber).click();

    // The regression: this used to land on /dashboard/tickets/backlog/individual/...
    cy.url().should('not.include', 'backlog');
    cy.url().should(
      'include',
      `/dashboard/tasks/all/individual/${t.ticketNumber}`,
    );
    drawer().should('be.visible');
    drawer().should('contain', t.ticketNumber);

    // The list the author was on is still behind the drawer.
    cy.contains(TASK).should('exist');
  });

  it('opens the ticket over the task edit page from the Task Details table', () => {
    const t = ticket as Ticket;
    cy.visit(`/dashboard/tasks/edit/${TASK}`);

    ticketLink(t.ticketNumber).click();

    cy.url().should('not.include', 'backlog');
    cy.url().should(
      'include',
      `/dashboard/tasks/edit/${TASK}/individual/${t.ticketNumber}`,
    );
    drawer().should('be.visible');

    // The task edit view stays mounted underneath - it is rendered by a separate <Routes> that
    // still matches "*".
    cy.contains('Task Details').should('exist');
  });

  it('renders the list and the drawer when the drawer path is opened directly', () => {
    const t = ticket as Ticket;
    cy.visit(`/dashboard/tasks/all/individual/${t.ticketNumber}`);

    drawer().should('be.visible');
    cy.contains(TASK).should('exist');
  });

  it('replaces the open drawer when a second ticket is clicked', () => {
    const first = ticket as Ticket;
    createTicketViaApi(`e2e-task-drawer-second-${Date.now()}`).then(second => {
      cy.request('POST', `/api/tickets/${second.id}/taskAssociations/${TASK}`);
      cy.visit(`/dashboard/tasks/all/individual/${first.ticketNumber}`);

      ticketLink(second.ticketNumber).click();

      // One /individual/ segment, not two - the path must not accumulate.
      cy.url().should(
        'include',
        `/dashboard/tasks/all/individual/${second.ticketNumber}`,
      );
      cy.url().should('not.include', `${first.ticketNumber}/individual`);

      deleteTicketById(second.id);
    });
  });
});
