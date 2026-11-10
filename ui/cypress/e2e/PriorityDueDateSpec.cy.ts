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
  setDueDateViaApi,
  visitTicket,
} from './helpers/ticket';

interface PriorityBucket {
  id: number;
  name: string;
  orderIndex: number;
  slaOffset?: number | null;
  slaOffsetUnit?: 'DAYS' | 'MONTHS';
  slaRounding?: 'NONE' | 'END_OF_MONTH';
}

// Every test makes its own priority with a rule it knows, because the real
// priorities are configurable (on UAT, by the people using it), and removes it
// afterwards. It is added after the existing priorities, so their order does
// not change.
function createPriorityViaApi(
  name: string,
  rule: Partial<PriorityBucket>,
): Cypress.Chainable<PriorityBucket> {
  return cy
    .request<PriorityBucket[]>('/api/tickets/priorityBuckets')
    .then(({ body }) => {
      const last = Math.max(0, ...body.map(b => b.orderIndex ?? 0));
      return cy
        .request<PriorityBucket>({
          method: 'POST',
          url: '/api/tickets/priorityBuckets',
          body: {
            name,
            description: 'e2e priority',
            orderIndex: last + 1,
            ...rule,
          },
        })
        .its('body');
    });
}

function deletePrioritiesByName(names: string[]) {
  if (names.length === 0) return;
  cy.request<PriorityBucket[]>('/api/tickets/priorityBuckets').then(
    ({ body }) => {
      body
        .filter(b => names.includes(b.name))
        .forEach(b => {
          cy.request({
            method: 'DELETE',
            url: `/api/tickets/priorityBuckets/${b.id}`,
            failOnStatusCode: false,
          });
        });
    },
  );
}

// The backend counts from the day the ticket was created in Brisbane (UTC+10,
// no daylight saving) when it has no requested date.
function brisbaneDay(instant: string) {
  return new Date(Date.parse(instant) + 10 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

function addDays(isoDay: string, days: number) {
  const date = new Date(`${isoDay}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// The bulk import screen works in the browser's own time zone and shows
// dates as DD/MM/YYYY.
function shownOnBulkImport(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

// How the ticket drawer shows a due date (see DueDateSpec).
function displayedDueDate(isoDate: string) {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

describe('Priority Due Date Spec', () => {
  let stamp: number;
  let ticket: Ticket | undefined;
  // Names of the priorities a test created, removed after its ticket.
  let priorities: string[] = [];

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    stamp = Date.now();
    priorities = [];
  });

  afterEach(() => {
    // A priority a ticket still has cannot be deleted, so the ticket goes first.
    if (ticket) deleteTicketById(ticket.id);
    ticket = undefined;
    deletePrioritiesByName(priorities);
  });

  function priority(suffix: string, rule: Partial<PriorityBucket>) {
    const name = `e2e-${suffix}-${stamp}`;
    priorities.push(name);
    return createPriorityViaApi(name, rule);
  }

  // Picks `name` in the ticket drawer's priority select.
  function choosePriority(t: Ticket, name: string) {
    visitTicket(t.ticketNumber);
    cy.get('#ticket-fields-edit').click();
    cy.interceptPutTicketPriority();
    // The backlog row behind the drawer renders a select with the same id.
    cy.get('.MuiDrawer-paper').find(`#ticket-priority-select-${t.id}`).click();
    cy.get(`[role="option"][data-value="${name}"]`).click();
    cy.wait('@putTicketPriority').its('response.statusCode').should('eq', 200);
  }

  describe('on a ticket', () => {
    it('fills a blank due date from the priority chosen', () => {
      priority('ten-days', { slaOffset: 10 }).then(bucket => {
        createTicketViaApi(`e2e-priority-due-${stamp}`).then(t => {
          ticket = t;
          // No external requestor has a requested date, so it counts from
          // the day the ticket was created.
          const expected = addDays(brisbaneDay(t.created), 10);

          choosePriority(t, bucket.name);
          cy.request<Ticket>(`/api/tickets/ticketNumber/${t.ticketNumber}`)
            .its('body.dueDate')
            .should('eq', expected);
          cy.get('#ticket-fields-edit-close').click();
          cy.get('[data-testid="ticket-due-date-value"]').should(
            'have.text',
            displayedDueDate(expected),
          );
        });
      });
    });

    it('keeps a due date the ticket already has when asked to', () => {
      const set = '2031-03-14';
      priority('ten-days', { slaOffset: 10 }).then(bucket => {
        createTicketViaApi(`e2e-priority-due-${stamp}`).then(t => {
          ticket = t;
          setDueDateViaApi(t.id, set);
          choosePriority(t, bucket.name);
          cy.get('[data-testid="confirmation-modal-reverse-button"]')
            .should('have.text', `Keep ${displayedDueDate(set)}`)
            .click();
          cy.request<Ticket>(`/api/tickets/ticketNumber/${t.ticketNumber}`)
            .its('body.dueDate')
            .should('eq', set);
        });
      });
    });

    it('replaces a due date the ticket already has when asked to', () => {
      const set = '2031-03-14';
      priority('ten-days', { slaOffset: 10 }).then(bucket => {
        createTicketViaApi(`e2e-priority-due-${stamp}`).then(t => {
          ticket = t;
          const expected = addDays(brisbaneDay(t.created), 10);
          setDueDateViaApi(t.id, set);
          choosePriority(t, bucket.name);
          cy.intercept('PUT', '/api/tickets/*/dueDate').as('putDueDate');
          cy.get('[data-testid="confirmation-modal-action-button"]')
            .should('have.text', `Change to ${displayedDueDate(expected)}`)
            .click();
          cy.wait('@putDueDate')
            .its('request.body')
            .should('deep.equal', { dueDate: expected });
          cy.get('#ticket-fields-edit-close').click();
          cy.get('[data-testid="ticket-due-date-value"]').should(
            'have.text',
            displayedDueDate(expected),
          );
        });
      });
    });

    it('gives no due date for a priority set to "No due date"', () => {
      priority('no-due-date', { slaOffset: null }).then(bucket => {
        createTicketViaApi(`e2e-priority-due-${stamp}`).then(t => {
          ticket = t;
          choosePriority(t, bucket.name);
          cy.request<Ticket>(`/api/tickets/ticketNumber/${t.ticketNumber}`)
            .its('body.dueDate')
            .should('not.exist');
        });
      });
    });
  });

  describe('on the bulk import screen', () => {
    function openBulkImport() {
      cy.visit('/dashboard/tickets/backlog');
      cy.get('[data-testid="backlog-bulk-add-external-requester"]', {
        timeout: 20000,
      }).click();
    }

    it('previews the due date from the priority chosen', () => {
      priority('ten-days', { slaOffset: 10 });
      priority('next-month', {
        slaOffset: 1,
        slaOffsetUnit: 'MONTHS',
        slaRounding: 'END_OF_MONTH',
      });
      openBulkImport();
      const today = new Date();
      const [y, m, d] = [
        today.getFullYear(),
        today.getMonth(),
        today.getDate(),
      ];
      cy.get('#bulk-request-date').should(
        'have.value',
        shownOnBulkImport(today),
      );

      cy.get('#bulk-priority-select').click();
      cy.get(`[role="option"][data-value="e2e-ten-days-${stamp}"]`).click();
      cy.get('#bulk-due-date').should(
        'have.value',
        shownOnBulkImport(new Date(y, m, d + 10)),
      );

      // A rule in whole months, rounded to the end of the month, is the end
      // of next month rather than a count of days.
      cy.get('#bulk-priority-select').click();
      cy.get(`[role="option"][data-value="e2e-next-month-${stamp}"]`).click();
      cy.get('#bulk-due-date').should(
        'have.value',
        // Day 0 of the month after next is the last day of next month.
        shownOnBulkImport(new Date(y, m + 2, 0)),
      );
    });

    it('allows an import with no external requester', () => {
      // None of the batch details are required: ARTG IDs alone are enough.
      openBulkImport();
      cy.get('[data-testid="bulk-add-submit"]').should('be.disabled');
      cy.get('#bulk-field-values').type('443270');
      cy.get('[data-testid="bulk-add-submit"]').should('not.be.disabled');
    });
  });

  describe('on the Edit Priorities page', () => {
    function rowFor(name: string) {
      return cy.contains('[data-testid^="priority-settings-row-"]', name, {
        timeout: 20000,
      });
    }

    it('creates a priority with a due date rule, edits the rule and deletes it', () => {
      const name = `e2e-settings-${stamp}`;
      priorities.push(name);
      cy.visit('/dashboard/settings/priority');

      cy.intercept('POST', '/api/tickets/priorityBuckets').as('create');
      cy.get('[data-testid="create-priority-button"]').click();
      cy.get('[data-testid="priority-modal-name"]').type(name);
      cy.get('[data-testid="priority-modal-description"]').type('e2e priority');
      // A new priority starts with no due date.
      cy.get('[data-testid="priority-modal-no-due-date"]').click();
      cy.get('[data-testid="priority-modal-sla-offset"]').type('7');
      cy.get('[data-testid="priority-modal-save"]').click();
      cy.wait('@create').then(({ response }) => {
        expect(response?.statusCode).to.eq(200);
        const bucket = response?.body as PriorityBucket;
        expect(bucket.slaOffset).to.eq(7);
        expect(bucket.slaOffsetUnit).to.eq('DAYS');
      });
      rowFor(name).should('contain.text', '7 days');

      cy.intercept('PUT', '/api/tickets/priorityBuckets/*').as('update');
      rowFor(name).find('[data-testid^="priority-settings-row-edit-"]').click();
      cy.get('[data-testid="priority-modal-sla-offset"]').clear().type('14');
      cy.get('[data-testid="priority-modal-save"]').click();
      cy.wait('@update').its('response.body.slaOffset').should('eq', 14);
      rowFor(name).should('contain.text', '14 days');

      cy.intercept('DELETE', '/api/tickets/priorityBuckets/*').as('delete');
      rowFor(name)
        .find('[data-testid^="priority-settings-row-delete-"]')
        .click();
      cy.get('[data-testid="confirmation-modal-action-button"]').click();
      cy.wait('@delete').its('response.statusCode').should('eq', 204);
      cy.contains('[data-testid^="priority-settings-row-"]', name).should(
        'not.exist',
      );
    });

    it('will not delete a priority a ticket has', () => {
      priority('in-use', { slaOffset: 10 }).then(bucket => {
        createTicketViaApi(`e2e-priority-due-${stamp}`).then(t => {
          ticket = t;
          cy.request(
            'PUT',
            `/api/tickets/${t.id}/priorityBuckets/${bucket.id}`,
          );
        });
        cy.visit('/dashboard/settings/priority');
        cy.intercept('DELETE', '/api/tickets/priorityBuckets/*').as('delete');
        rowFor(bucket.name)
          .find('[data-testid^="priority-settings-row-delete-"]')
          .click();
        cy.get('[data-testid="confirmation-modal-action-button"]').click();
        cy.wait('@delete')
          .its('response.statusCode')
          .should('be.within', 400, 499);
        rowFor(bucket.name).should('exist');
      });
    });
  });
});
