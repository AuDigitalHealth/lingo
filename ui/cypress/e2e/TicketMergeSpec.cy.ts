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
  captureSearch,
  columnsIndex,
  openFilter,
  testNumberOfRows,
  visitBacklogPage,
} from './helpers/backlog';
import {
  createTicketViaApi,
  deleteTicketById,
  visitTicket,
} from './helpers/ticket';

// A merge deletes a ticket, so every test merges only tickets it created
// itself, found in the backlog by a title prefix no other ticket has. Never
// select rows by position from an unfiltered backlog: on UAT those are real
// tickets.
const COMMENT = 'e2e comment that should move across';

describe('Ticket Merge Spec', () => {
  let prefix: string;
  let tickets: Ticket[] = [];

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    prefix = `e2e-merge-${Date.now()}`;
    tickets = [];
  });

  afterEach(() => {
    // A merged-away ticket is already gone; deleteTicketById ignores the 404.
    tickets.forEach(t => deleteTicketById(t.id));
    tickets = [];
  });

  // Creates `count` tickets in order, so the first is the oldest.
  function createTickets(count: number) {
    for (let i = 0; i < count; i++) {
      createTicketViaApi(`${prefix}-${i}`).then(t => {
        tickets.push(t);
      });
    }
  }

  function addComment(ticket: Ticket, text: string) {
    cy.request({
      method: 'POST',
      url: `/api/tickets/${ticket.id}/comments`,
      body: { text },
    });
  }

  // Filters the backlog down to this test's tickets, then turns on merge mode.
  function showOnlyMineInMergeMode(count: number) {
    visitBacklogPage();
    openFilter(columnsIndex.title);
    cy.get('[data-testid="title-filter-input"]').type(prefix, { delay: 50 });
    captureSearch(() => {
      cy.get('button[aria-label="Apply"]:visible').click();
    });
    cy.get('body').click();
    testNumberOfRows(count);
    cy.get('[data-testid="backlog-merge-tickets"]').click();
  }

  function selectRow(index: number) {
    cy.get('tbody > tr:not(.p-datatable-emptymessage)')
      .eq(index)
      .find('.p-checkbox')
      .click();
  }

  // Selects this test's two tickets and opens the merge preview.
  function openMergePreview() {
    showOnlyMineInMergeMode(2);
    selectRow(0);
    selectRow(1);
    cy.get('[data-testid="backlog-merge-open"]').click();
    // The dialog works the preview out from the two tickets once it has
    // fetched them, along with their products and bulk product actions.
    cy.get('[data-testid="ticket-merge-modal"]', { timeout: 20000 }).should(
      'be.visible',
    );
  }

  it('shows checkboxes only in merge mode, and caps the selection at two', () => {
    createTickets(3);
    visitBacklogPage();
    cy.get('tbody .p-checkbox').should('not.exist');

    showOnlyMineInMergeMode(3);
    cy.get('[data-testid="backlog-merge-count"]').should('contain', '0 of 2');
    // Select-all would pass the cap in one click, so merge mode hides it.
    cy.get('thead .p-checkbox').should('not.exist');

    selectRow(0);
    selectRow(1);
    cy.get('[data-testid="backlog-merge-count"]').should('contain', '2 of 2');
    cy.get('[data-testid="backlog-merge-selected-ticket"]').should(
      'have.length',
      2,
    );
    // A third ticket cannot be added to the selection.
    selectRow(2);
    cy.get('[data-testid="backlog-merge-count"]').should('contain', '2 of 2');
    cy.get('tbody > tr:not(.p-datatable-emptymessage)')
      .eq(2)
      .find('.p-checkbox')
      .should('have.attr', 'data-p-highlight', 'false');

    cy.get('[data-testid="backlog-merge-cancel"]').click();
    cy.get('tbody .p-checkbox').should('not.exist');
  });

  it('previews keeping the older ticket, and cancelling changes nothing', () => {
    createTickets(2);
    cy.then(() => addComment(tickets[1], COMMENT));
    openMergePreview();

    cy.then(() => {
      const [older, newer] = tickets;
      cy.get(
        `[data-testid="ticket-merge-retain-${older.ticketNumber}"]`,
      ).should('have.attr', 'aria-pressed', 'true');
      cy.get(
        `[data-testid="ticket-merge-retain-${newer.ticketNumber}"]`,
      ).should('have.attr', 'aria-pressed', 'false');
    });
    cy.get('[data-testid="ticket-merge-comments"]').should('contain', '1');

    cy.get('[data-testid="ticket-merge-cancel"]').click();
    cy.get('[data-testid="ticket-merge-modal"]').should('not.exist');
    cy.then(() => {
      tickets.forEach(t => {
        cy.request(`/api/tickets/${t.id}`).its('status').should('eq', 200);
      });
    });
  });

  it('merges the newer ticket into the older one and moves its comment', () => {
    createTickets(2);
    cy.then(() => addComment(tickets[1], COMMENT));
    openMergePreview();

    cy.interceptMergeTickets();
    cy.get('[data-testid="ticket-merge-confirm"]').click();
    cy.get('[data-testid="warning-and-proceed-btn"]').click();
    cy.wait('@mergeTickets').its('response.statusCode').should('eq', 200);

    cy.then(() => {
      const [older, newer] = tickets;
      cy.request({ url: `/api/tickets/${newer.id}`, failOnStatusCode: false })
        .its('status')
        .should('eq', 404);

      visitTicket(older.ticketNumber);
      cy.get('[data-testid="ticket-comment-viewbox"]', {
        timeout: 20000,
      }).should('contain.text', COMMENT);
      cy.get('[data-testid^="comment-merged-from-"]').should(
        'contain.text',
        `Merged from ${newer.ticketNumber}`,
      );
    });
  });

  it('blocks discarding a ticket with an authoring task until the direction is flipped', function () {
    // Uses a live task: a background job removes, within 30 seconds, any task
    // association whose task the Authoring Platform does not have (such as the
    // stub tasks in fixtures/test-tasks.json), which would lift the block
    // mid-test. The association goes when the ticket is deleted.
    cy.request<Task[]>('/api/tasks').then(({ body }) => {
      const live = body.find(
        t => !['Promoted', 'Completed', 'Deleted'].includes(t.status),
      );
      if (!live) {
        this.skip();
        return;
      }
      createTickets(2);
      cy.then(() => {
        cy.request(
          'POST',
          `/api/tickets/${tickets[1].id}/taskAssociations/${live.key}`,
        );
      });
      openMergePreview();

      cy.then(() => {
        const [, newer] = tickets;
        cy.get('[data-testid="ticket-merge-blocked-alert"]')
          .should('contain.text', `${newer.ticketNumber} cannot be discarded`)
          .and('contain.text', `authoring task ${live.key}`);
        cy.get('[data-testid="ticket-merge-confirm"]').should('be.disabled');

        // Keeping the ticket that has the task lifts the block.
        cy.get(
          `[data-testid="ticket-merge-retain-${newer.ticketNumber}"]`,
        ).click();
        cy.get('[data-testid="ticket-merge-blocked-alert"]').should(
          'not.exist',
        );
        cy.get('[data-testid="ticket-merge-confirm"]').should('be.enabled');
      });

      cy.get('[data-testid="ticket-merge-cancel"]').click();
    });
  });
});
