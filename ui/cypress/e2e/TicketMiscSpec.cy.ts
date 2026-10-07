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

import { AttachmentUploadResponse } from '../../src/types/attachment';
import { Ticket } from '../../src/types/tickets/ticket';
import {
  createTicketViaApi,
  deleteTicketById,
  visitTicket,
} from './helpers/ticket';

// A 1x1 transparent PNG.
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('Ticket Misc Spec', () => {
  let ticket: Ticket | undefined;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    createTicketViaApi(`e2e-misc-${Date.now()}`).then(t => {
      ticket = t;
    });
  });

  afterEach(() => {
    if (ticket) deleteTicketById(ticket.id);
    ticket = undefined;
  });

  it('previews an attachment whose name is outside Latin-1', () => {
    // U+2022 cannot go in a plain filename= header, so the server sends
    // filename*=, which the preview used to ignore (#1991).
    const fileName = 'e2e • preview.png';
    visitTicket(ticket.ticketNumber);

    cy.interceptPostAttachment();
    cy.get(`[data-testid="ticket-attachment-upload-${ticket.id}"]`).selectFile(
      {
        contents: Cypress.Buffer.from(PNG_BASE64, 'base64'),
        fileName,
        mimeType: 'image/png',
      },
      { force: true },
    );
    cy.wait('@postAttachment').then(interception => {
      const { attachmentId } = interception.response
        ?.body as AttachmentUploadResponse;

      cy.intercept('GET', `/api/attachments/download/${attachmentId}`).as(
        'download',
      );
      cy.get(`[data-testid="ticket-attachment-${attachmentId}"]`)
        .find('.MuiButton-root')
        .first()
        .click();
      cy.wait('@download')
        .its('response.headers.content-disposition')
        .should('contain', 'filename*=');
      cy.get(`img[alt="${fileName}"]`).should('be.visible');
      cy.contains('Unsupported file type').should('not.exist');
    });
  });

  it('can clear a priority once one is set', () => {
    // The backlog row behind the drawer renders a select with the same id.
    const prioritySelect = () =>
      cy.get('.MuiDrawer-paper').find(`#ticket-priority-select-${ticket.id}`);
    const priorityOptions = `#ticket-priority-select-${ticket.id}-container > ul > li`;

    visitTicket(ticket.ticketNumber);
    cy.get('#ticket-fields-edit').click();

    cy.interceptPutTicketPriority();
    prioritySelect().click();
    cy.get(priorityOptions).eq(1).click();
    cy.wait('@putTicketPriority').its('response.statusCode').should('eq', 200);
    prioritySelect().find('p').should('exist');

    cy.intercept('DELETE', `/api/tickets/${ticket.id}/priorityBuckets`).as(
      'clearPriority',
    );
    prioritySelect().click();
    cy.get(priorityOptions).eq(0).click();
    cy.wait('@clearPriority').its('response.statusCode').should('eq', 204);
    prioritySelect().find('p').should('not.exist');

    // The buckets were renamed from 1a/1b/2/3 to 1/2/3/4 in 1.4.0.
    cy.request<{ name: string }[]>('/api/tickets/priorityBuckets')
      .its('body')
      .then(buckets => {
        const names = buckets.map(b => b.name);
        expect(names).to.include.members(['1', '2', '3', '4']);
        expect(names).not.to.include.members(['1a']);
        expect(names).not.to.include.members(['1b']);
      });
  });

  it('shows real created dates rather than 1970', () => {
    cy.request<Ticket & { created: unknown }>(
      `/api/tickets/ticketNumber/${ticket.ticketNumber}`,
    )
      .its('body.created')
      .then(created => {
        expect(created).to.be.a('string');
        expect(new Date(created as string).getFullYear()).to.be.greaterThan(
          2020,
        );
      });
    visitTicket(ticket.ticketNumber);
    cy.get('#ticket-title').should('have.text', ticket.title);
    cy.contains('1970').should('not.exist');
  });
});
