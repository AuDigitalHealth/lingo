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

import { Comment, Ticket } from '../../src/types/tickets/ticket';
import { AttachmentUploadResponse } from '../../src/types/attachment';
import {
  createTicketViaApi,
  deleteTicketById,
  visitTicket,
} from './helpers/ticket';

// The backlog row behind the drawer renders the same element ids, so drawer
// controls are always found inside it.
const drawer = () => cy.get('.MuiDrawer-paper');

// Picks the option at `index` in one of the drawer's single/multi selects.
function pickOption(field: string, ticketId: number, index: number) {
  drawer().find(`#ticket-${field}-select-${ticketId}`).click();
  cy.get(`#ticket-${field}-select-${ticketId}-container > ul > li`)
    .eq(index)
    .click();
  cy.get('body').type('{esc}');
}

const savedTicket = (ticket: Ticket) =>
  cy
    .request<Ticket>(`/api/tickets/ticketNumber/${ticket.ticketNumber}`)
    .its('body');

describe('Ticket Spec', () => {
  let ticket: Ticket;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    createTicketViaApi(`e2e-ticket-${Date.now()}`).then(t => {
      ticket = t;
      visitTicket(t.ticketNumber);
    });
  });

  afterEach(() => {
    if (ticket) deleteTicketById(ticket.id);
  });

  it('edits the title', () => {
    cy.get('#ticket-header-edit').click();
    cy.get('#ticket-title-edit').type(' - renamed');
    cy.interceptPutTicket();
    cy.get('#ticket-title-save').click();
    cy.wait('@putTicket').its('response.statusCode').should('eq', 200);
    cy.get('#ticket-title').should('have.text', `${ticket.title} - renamed`);
  });

  it('sets the label, state, schedule and priority', () => {
    cy.get('#ticket-fields-edit').click();

    cy.interceptPutTicketLabel();
    pickOption('labels', ticket.id, 0);
    cy.wait('@putTicketLabel').its('response.statusCode').should('eq', 200);

    cy.interceptPutTicketState();
    pickOption('state', ticket.id, 1);
    cy.wait('@putTicketState').its('response.statusCode').should('eq', 200);

    cy.interceptPutTicketSchedule();
    pickOption('schedule', ticket.id, 1);
    cy.wait('@putTicketSchedule').its('response.statusCode').should('eq', 200);

    cy.interceptPutTicketPriority();
    pickOption('priority', ticket.id, 1);
    cy.wait('@putTicketPriority').its('response.statusCode').should('eq', 200);

    savedTicket(ticket).then(saved => {
      expect(saved.labels).to.have.length(1);
      expect(saved.state).to.exist;
      expect(saved.schedule).to.exist;
      expect(saved.priorityBucket).to.exist;
    });
  });

  it('saves an additional field value', () => {
    const field = '#ticket-af-input-ARTGID';
    const artgId = String(900000 + Math.floor(Math.random() * 99999));
    cy.get('#ticket-fields-edit').click();

    cy.get(`${field}-save`).should('be.disabled');
    cy.get(field).type(artgId);
    cy.get(`${field}-save`).should('not.be.disabled');
    cy.interceptPostAdditionalFieldValue();
    cy.get(`${field}-save`).click();
    cy.wait('@postAdditionalFieldValue')
      .its('response.statusCode')
      .should('eq', 200);
    cy.get(`${field}-save`).should('be.disabled');
    cy.get(`${field}-delete`).should('not.be.disabled');
  });

  it('adds, edits and deletes a comment', () => {
    const text = 'e2e comment';
    cy.interceptPostComment();
    cy.get('[data-testid="ticket-comment-edit"]').find('p').type(text);
    cy.get('[data-testid="ticket-comment-submit"]').click();

    cy.wait('@postComment').then(({ response }) => {
      const comment = response?.body as Comment;
      cy.get('[data-testid="ticket-comment-viewbox"]').should(
        'contain.text',
        text,
      );

      cy.get(`[data-testid="ticket-comment-edit-${comment.id}"]`).click();
      cy.get('[data-testid="ticket-comment-editmode"]')
        .find('p')
        .type(' - edited');
      cy.get('[data-testid="ticket-comment-update-submit"]').click();
      cy.get('[data-testid="ticket-comment-viewbox"]').should(
        'contain.text',
        `${text} - edited`,
      );

      cy.interceptDeleteComment();
      cy.get(`[data-testid="ticket-comment-delete-${comment.id}"]`).click();
      cy.get('[data-testid="confirmation-modal-action-button"]').click();
      cy.wait('@deleteComment');
      cy.get('[data-testid="ticket-comment-viewbox"]').should(
        'not.contain.text',
        text,
      );
    });
  });

  it('uploads and deletes an attachment', () => {
    cy.interceptPostAttachment();
    cy.get(`[data-testid="ticket-attachment-upload-${ticket.id}"]`).selectFile(
      'cypress/fixtures/test-file-upload.json',
      { force: true },
    );
    cy.wait('@postAttachment').then(({ response }) => {
      const { attachmentId } = response?.body as AttachmentUploadResponse;
      const attachment = `[data-testid="ticket-attachment-${attachmentId}"]`;
      cy.get(attachment).should('exist').trigger('mouseover');

      cy.interceptDeleteAttachment();
      cy.get(
        `[data-testid="ticket-attachment-${attachmentId}-delete"]`,
      ).click();
      cy.get('[data-testid="confirmation-modal-action-button"]').click();
      cy.wait('@deleteAttachment');
      cy.get(attachment).should('not.exist');
    });
  });
});
