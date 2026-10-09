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

const field = (name: string) => `#ticket-af-input-${name}`;

describe('Additional Fields Spec', () => {
  let ticket: Ticket | undefined;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    createTicketViaApi(`e2e-additional-fields-${Date.now()}`).then(t => {
      ticket = t;
      visitTicket(t.ticketNumber);
      cy.get('#ticket-fields-edit').click();
    });
  });

  afterEach(() => {
    if (ticket) deleteTicketById(ticket.id);
    ticket = undefined;
  });

  // Uses whichever list-type additional field the environment has with values: dev has AMT
  // Flags, but not every environment has a list field (UAT has none), so skip there.
  it('saves a list value on selection, and picking it again removes it', function () {
    const t = ticket as Ticket;
    cy.request<{ typeName: string; values: unknown[] }[]>(
      '/api/additionalFieldValuesForListType',
    ).then(({ body }) => {
      const listField = body.find(type => type.values.length > 0);
      if (!listField) {
        cy.log('No list-type additional field with values here; skipping.');
        this.skip();
        return;
      }
      const input = field(listField.typeName);
      cy.intercept('POST', `/api/tickets/${t.id}/additionalFieldValue/**`).as(
        'saveValue',
      );
      cy.intercept('DELETE', `/api/tickets/${t.id}/additionalFieldValue/*`).as(
        'deleteValue',
      );

      cy.get(input).click();
      cy.get(`${input}-container li`)
        .first()
        .invoke('text')
        .then(flag => {
          cy.get(`${input}-container li`).first().click();
          cy.wait('@saveValue').its('response.statusCode').should('eq', 200);
          cy.get(input).should('have.text', flag);

          cy.get(input).click();
          cy.contains(`${input}-container li`, flag).click();
          cy.wait('@deleteValue')
            .its('response.statusCode')
            .should('be.within', 200, 299);
          cy.get(input).should('not.have.text', flag);
        });
    });
  });

  it('deletes a saved value', () => {
    const t = ticket as Ticket;
    const artgId = String(900000 + Math.floor(Math.random() * 99999));
    cy.get(field('ARTGID')).type(artgId);
    cy.interceptPostAdditionalFieldValue();
    cy.get(`${field('ARTGID')}-save`).click();
    cy.wait('@postAdditionalFieldValue');

    cy.intercept('DELETE', `/api/tickets/${t.id}/additionalFieldValue/*`).as(
      'deleteValue',
    );
    cy.get(`${field('ARTGID')}-delete`)
      .should('not.be.disabled')
      .click();
    cy.get('[data-testid="confirmation-modal-action-button"]').click();
    cy.wait('@deleteValue')
      .its('response.statusCode')
      .should('be.within', 200, 299);
    cy.get(field('ARTGID')).should('have.value', '');
    cy.get(`${field('ARTGID')}-delete`).should('be.disabled');
  });

  it('will not save a date that does not exist', () => {
    cy.get(field('StartDate')).type('31022024');
    cy.contains('Your date is not valid').should('be.visible');
    cy.get(`${field('StartDate')}-save`).should('be.disabled');
  });

  it('will not save a date outside the reasonable range', () => {
    cy.get(field('StartDate')).type('01011850');
    cy.contains('Date is before the minimum reasonable date.').should(
      'be.visible',
    );
    cy.get(`${field('StartDate')}-save`).should('be.disabled');
  });
});
