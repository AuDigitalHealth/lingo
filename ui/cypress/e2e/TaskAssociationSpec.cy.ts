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

import { Task } from '../../src/types/task';
import { Ticket } from '../../src/types/tickets/ticket';
import {
  createTicketViaApi,
  deleteTicketById,
  visitTicket,
} from './helpers/ticket';

// /api/tasks is served from fixtures/test-tasks.json, so the task picked here
// (AUAMT-9901) exists only in the stub. The backend stores a task association
// by key without asking the Authoring Platform, so no real task is involved.
const TASK = 'AUAMT-9901';
const drawer = () => cy.get('.MuiDrawer-paper');

describe('Task Association Spec', () => {
  let ticket: Ticket | undefined;
  // A ticket a test creates through the UI rather than the API.
  let created: Ticket | undefined;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    cy.intercept('GET', '/api/tasks', { fixture: 'test-tasks.json' });
    createTicketViaApi(`e2e-task-association-${Date.now()}`).then(t => {
      ticket = t;
    });
  });

  afterEach(() => {
    // Deleting the ticket removes its task association.
    if (ticket) deleteTicketById(ticket.id);
    if (created) deleteTicketById(created.id);
    ticket = undefined;
    created = undefined;
  });

  it('adds a task to a ticket and removes it', () => {
    const t = ticket as Ticket;
    visitTicket(t.ticketNumber);
    cy.get('#ticket-fields-edit').click();

    cy.intercept('POST', `/api/tickets/${t.id}/taskAssociations/*`).as(
      'addTask',
    );
    drawer().find('[data-testid="ticket-task-add"]').click();
    cy.get('label')
      .contains('Search for a task by key')
      .parent()
      .find('input')
      .type(TASK);
    cy.contains('.MuiAutocomplete-listbox li', TASK).click();
    cy.get('[data-testid="ticket-task-association-submit"]').click();
    cy.wait('@addTask').its('response.statusCode').should('eq', 200);
    drawer().find(`a[href*="/dashboard/tasks/edit/${TASK}/"]`).should('exist');

    cy.intercept('DELETE', `/api/tickets/${t.id}/taskAssociations/*`).as(
      'removeTask',
    );
    drawer().find('[data-testid="ticket-task-delete"]').click();
    cy.get('[data-testid="confirmation-modal-action-button"]').click();
    cy.wait('@removeTask')
      .its('response.statusCode')
      .should('be.within', 200, 299);
    drawer().find('[data-testid="ticket-task-add"]').should('be.visible');
    cy.request<Ticket>(`/api/tickets/ticketNumber/${t.ticketNumber}`)
      .its('body.taskAssociation')
      .should('not.exist');
  });

  it('creates a new ticket from a task and links it to the task', () => {
    const title = `e2e-task-created-${Date.now()}`;
    // The task page only lets the task's assignee add a ticket, so serve the
    // stub task as assigned to whoever is logged in. It is served In Progress:
    // the page moves its assignee's New tasks to In Progress through the
    // Authoring Platform, which does not have this task.
    cy.request<{ login: string }>('/api/auth')
      .its('body.login')
      .then(login => {
        cy.fixture<Task[]>('test-tasks.json').then(tasks => {
          cy.intercept(
            'GET',
            '/api/tasks',
            tasks.map(task =>
              task.key === TASK
                ? {
                    ...task,
                    status: 'In Progress',
                    assignee: { ...task.assignee, username: login },
                  }
                : task,
            ),
          );
        });
      });
    // Nor does Snowstorm have its branch, and while that lookup fails the page
    // keeps reloading the task, so serve an unlocked branch.
    const branchPath = `MAIN/SNOMEDCT-AU/AUAMT/${TASK}`;
    cy.intercept(
      'GET',
      `/snowstorm/branches/${encodeURIComponent(branchPath)}`,
      {
        path: branchPath,
        state: 'UP_TO_DATE',
        locked: false,
        containsContent: false,
        metadata: { internal: { classified: 'false' } },
      },
    );

    cy.visit(`/dashboard/tasks/edit/${TASK}`);
    cy.get('[data-testid="tickets-link"]', { timeout: 20000 }).click();
    cy.intercept({ method: 'POST', pathname: '/api/tickets' }).as('create');
    cy.intercept('POST', `/api/tickets/*/taskAssociations/${TASK}`).as(
      'addTask',
    );
    cy.get('[data-testid="add-ticket-btn"]').should('be.enabled').click();
    cy.get('[data-testid="create-task-ticket-btn"]').click();
    cy.get('[data-testid="create-ticket-title"]').find('input').type(title);
    cy.get('[data-testid="create-ticket-submit"]').click();

    cy.wait('@create').then(({ response }) => {
      expect(response?.statusCode).to.be.within(200, 201);
      created = response?.body as Ticket;
    });
    cy.wait('@addTask').its('response.statusCode').should('eq', 200);

    // The author stays on the task.
    cy.location('pathname').should('include', `/dashboard/tasks/edit/${TASK}`);
    cy.then(() => {
      const t = created as Ticket;
      cy.contains(
        '#notistack-snackbar',
        `Created ticket ${t.ticketNumber} and linked it to ${TASK}`,
      ).should('be.visible');
      cy.request<Ticket>(`/api/tickets/ticketNumber/${t.ticketNumber}`).then(
        ({ body }) => {
          expect(body.title).to.eq(title);
          expect(body.taskAssociation?.taskId).to.eq(TASK);
        },
      );
    });
    cy.get('[aria-label="tickets"]').should('contain.text', title);
  });
});
