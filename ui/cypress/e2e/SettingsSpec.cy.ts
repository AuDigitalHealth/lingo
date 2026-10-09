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

import { createTicketViaApi, deleteTicketById } from './helpers/ticket';

// Labels, releases and external requestors share one settings pattern: a grid
// of rows with edit and delete actions, a create/edit modal, and a server that
// refuses to delete one a ticket still uses (409) or to reuse a name (409).
// Everything is named e2e-<timestamp> and removed in afterEach.

interface SettingType {
  name: string;
  route: string;
  testIdPrefix: string;
  apiPath: string;
  createButton: string;
  fillForm: (name: string) => void;
  apiBody: (name: string) => object;
  attachToTicket: (ticketId: number, id: number) => void;
  deleteFailure: string;
}

const typeInto = (testId: string, text: string) =>
  cy.get(`[data-testid='${testId}']`).clear().type(text);

// Display Colour is required on labels and external requestors.
const pickColour = (autocompleteTestId: string) => {
  cy.get(`[data-testid='${autocompleteTestId}'] > div`).click();
  cy.get("[data-testid='li-color-option-Aqua'] > div").click();
};

const SETTING_TYPES: SettingType[] = [
  {
    name: 'label',
    route: '/dashboard/settings/label',
    testIdPrefix: 'label',
    apiPath: '/api/tickets/labelType',
    createButton: 'create-label-button',
    fillForm: name => {
      typeInto('label-modal-name', name);
      typeInto('label-modal-description', 'e2e label');
      pickColour('label-modal-autocomplete');
    },
    apiBody: name => ({ name, description: 'e2e label' }),
    attachToTicket: (ticketId, id) => {
      cy.request('POST', `/api/tickets/${ticketId}/labels/${id}`);
    },
    deleteFailure: 'Failed to delete label',
  },
  {
    name: 'external requestor',
    route: '/dashboard/settings/externalRequestors',
    testIdPrefix: 'external-requestor',
    apiPath: '/api/tickets/externalRequestors',
    createButton: 'create-external-requestor-button',
    fillForm: name => {
      typeInto('external-requestor-modal-name', name);
      typeInto('external-requestor-modal-description', 'e2e requestor');
      pickColour('external-requestor-modal-autocomplete');
    },
    apiBody: name => ({
      name,
      description: 'e2e requestor',
    }),
    attachToTicket: (ticketId, id) => {
      cy.request('POST', `/api/tickets/${ticketId}/externalRequestors/${id}`);
    },
    deleteFailure: 'Failed to delete external requester',
  },
  {
    name: 'release',
    route: '/dashboard/settings/release',
    testIdPrefix: 'release',
    apiPath: '/api/tickets/iterations',
    createButton: 'create-release-button',
    fillForm: name => {
      typeInto('release-modal-name', name);
      cy.get("[data-testid='release-modal-start-date']").type('01/01/2024');
    },
    apiBody: name => ({
      name,
      startDate: '2024-01-01T00:00:00.000Z',
      active: false,
      completed: false,
    }),
    attachToTicket: (ticketId, id) => {
      cy.request('PUT', `/api/tickets/${ticketId}/iteration/${id}`);
    },
    deleteFailure: 'Failed to delete release',
  },
];

type Named = { id: number; name: string };

// Create responses are either the new row or the whole list, depending on type.
const idOf = (body: Named | Named[], name: string) =>
  (Array.isArray(body) ? body.find(r => r.name === name) : body)?.id;

function createViaApi(type: SettingType, name: string) {
  return cy
    .request<Named | Named[]>('POST', type.apiPath, type.apiBody(name))
    .then(res => idOf(res.body, name) as number);
}

function deleteByNamePrefix(type: SettingType, prefix: string) {
  cy.request<Named[]>(type.apiPath).then(res => {
    res.body
      .filter(r => r.name.startsWith(prefix))
      .forEach(r => {
        cy.request({
          method: 'DELETE',
          url: `${type.apiPath}/${r.id}`,
          failOnStatusCode: false,
        });
      });
  });
}

const row = (id: number) => cy.get(`.MuiDataGrid-row[data-id='${id}']`);

// The grids sort by name, page 20 rows at a time and draw only the rows in view, so on an
// environment with many settings (UAT carries production's) a new one can be pages away. Narrow
// the grid to it with the toolbar's quick filter first.
function showOnly(name: string) {
  cy.get('input[placeholder="Search…"]', { timeout: 30000 })
    .clear()
    .type(name, { delay: 5 });
}

describe('Settings Spec', () => {
  SETTING_TYPES.forEach(type => {
    describe(type.name, () => {
      let name: string;
      let ticketId: number | undefined;

      beforeEach(() => {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
        cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
        name = `e2e-${type.testIdPrefix}-${Date.now()}`;
      });

      afterEach(() => {
        // The ticket first: the setting cannot be deleted while it uses it.
        if (ticketId !== undefined) deleteTicketById(ticketId);
        ticketId = undefined;
        deleteByNamePrefix(type, name);
      });

      it(`creates, renames and deletes a ${type.name}`, () => {
        cy.visit(type.route);
        cy.intercept('POST', type.apiPath).as('create');
        cy.get(`[data-testid='${type.createButton}']`, {
          timeout: 30000,
        }).click();
        type.fillForm(name);
        cy.get(`[data-testid='${type.testIdPrefix}-modal-save']`).click();

        cy.wait('@create').then(({ response }) => {
          expect(response?.statusCode).to.eq(200);
          const id = idOf(response?.body as Named | Named[], name) as number;
          showOnly(name);
          row(id).should('contain.text', name);

          cy.intercept('PUT', `${type.apiPath}/${id}`).as('update');
          cy.get(`[data-testid='${type.testIdPrefix}-settings-row-edit-${id}']`)
            .first()
            .click();
          typeInto(`${type.testIdPrefix}-modal-name`, `${name}-renamed`);
          cy.get(`[data-testid='${type.testIdPrefix}-modal-save']`).click();
          cy.wait('@update').its('response.statusCode').should('eq', 200);
          row(id).should('contain.text', `${name}-renamed`);

          cy.intercept('DELETE', `${type.apiPath}/${id}`).as('delete');
          cy.get(
            `[data-testid='${type.testIdPrefix}-settings-row-delete-${id}']`,
          )
            .first()
            .click();
          cy.get('[data-testid="confirmation-modal-action-button"]').click();
          cy.wait('@delete')
            .its('response.statusCode')
            .should('be.within', 200, 299);
          row(id).should('not.exist');
        });
      });

      it(`will not delete a ${type.name} that a ticket uses`, () => {
        createViaApi(type, name).then(id => {
          createTicketViaApi(`${name}-ticket`).then(ticket => {
            ticketId = ticket.id;
            type.attachToTicket(ticket.id, id);
          });

          cy.visit(type.route);
          showOnly(name);
          cy.intercept('DELETE', `${type.apiPath}/${id}`).as('delete');
          cy.get(
            `[data-testid='${type.testIdPrefix}-settings-row-delete-${id}']`,
            { timeout: 30000 },
          )
            .first()
            .click();
          cy.get('[data-testid="confirmation-modal-action-button"]').click();
          cy.wait('@delete').its('response.statusCode').should('eq', 409);
          cy.contains(type.deleteFailure).should('be.visible');
          row(id).should('exist');
        });
      });

      it(`will not create a second ${type.name} with the same name`, () => {
        createViaApi(type, name);
        cy.visit(type.route);
        cy.intercept('POST', type.apiPath).as('create');
        cy.get(`[data-testid='${type.createButton}']`, {
          timeout: 30000,
        }).click();
        type.fillForm(name);
        cy.get(`[data-testid='${type.testIdPrefix}-modal-save']`).click();
        cy.wait('@create').its('response.statusCode').should('eq', 409);
      });
    });
  });
});
