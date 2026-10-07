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

import { Ticket } from '../../../src/types/tickets/ticket';

// API-level setup for self-contained specs: create the ticket a test needs
// without driving the create modal, and remove it in afterEach so a failed test
// does not leave it behind on the shared environment.
export function createTicketViaApi(title: string): Cypress.Chainable<Ticket> {
  return cy
    .request<Ticket>({ method: 'POST', url: '/api/tickets', body: { title } })
    .its('body');
}

export function deleteTicketById(id: number) {
  cy.request({
    method: 'DELETE',
    url: `/api/tickets/${id}`,
    failOnStatusCode: false,
  });
}

export function setDueDateViaApi(
  id: number,
  dueDate: string | null,
): Cypress.Chainable<Ticket> {
  return cy
    .request<Ticket>({
      method: 'PUT',
      url: `/api/tickets/${id}/dueDate`,
      body: { dueDate },
    })
    .its('body');
}

export function visitTicket(ticketNumber: string) {
  cy.interceptFetchTicket();
  cy.visit(`/dashboard/tickets/backlog/individual/${ticketNumber}`);
  cy.wait('@getTicket');
}
