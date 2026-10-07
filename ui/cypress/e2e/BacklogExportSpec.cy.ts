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
  deleteExportPresetByName,
  filterByTitle,
  visitBacklogPage,
} from './helpers/backlog';
import { createTicketViaApi, deleteTicketById } from './helpers/ticket';

function columnCheckbox(label: string) {
  return cy
    .get('.MuiCard-root')
    .contains('label', new RegExp(`^${label}$`))
    .find('input[type="checkbox"]');
}

// Filters the backlog to the test's own ticket before opening the dialog, so
// the export covers one ticket rather than the whole shared backlog.
function openExportForTicket(ticket: Ticket) {
  visitBacklogPage();
  filterByTitle(ticket.title);
  cy.get('[data-testid="backlog-export-open"]').click();
  cy.get('[data-testid="export-ticket-count"]').should(
    'have.text',
    'Exporting 1 ticket based on the current filters.',
  );
}

describe('Backlog Export Spec', () => {
  let ticket: Ticket | undefined;
  let presetName: string | undefined;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    createTicketViaApi(`e2e-export-${Date.now()}`).then(t => {
      ticket = t;
    });
  });

  afterEach(() => {
    if (ticket) deleteTicketById(ticket.id);
    if (presetName) deleteExportPresetByName(presetName);
    ticket = undefined;
    presetName = undefined;
  });

  it(
    'saves, loads and deletes an export preset',
    { scrollBehavior: false },
    () => {
      presetName = `e2e-export-${Date.now()}`;
      openExportForTicket(ticket);

      columnCheckbox('Schedule').uncheck();
      cy.intercept('POST', '/api/tickets/exportPresets').as('postPreset');
      cy.get('[data-testid="export-preset-save"]').click();
      cy.get('[data-testid="export-preset-name"]').type(presetName);
      cy.get('[data-testid="export-preset-name-save"]').click();
      cy.wait('@postPreset').then(({ request, response }) => {
        expect(response?.statusCode).to.eq(200);
        expect(JSON.stringify(request.body)).not.to.contain('"schedule"');
      });
      cy.contains(`Saved export preset "${presetName}"`).should('be.visible');

      // Change the selection, then load the preset to put it back. Saving left
      // the preset selected, and re-picking the selected value fires no change,
      // so go through None first.
      columnCheckbox('Schedule').check();
      cy.get('[data-testid="export-preset-select"]').click();
      cy.get('[role="option"]').contains('None').click();
      cy.get('[data-testid="export-preset-select"]').click();
      cy.get('[role="option"]').contains(presetName).click();
      columnCheckbox('Schedule').should('not.be.checked');
      columnCheckbox('Title').should('be.checked');

      cy.intercept('DELETE', '/api/tickets/exportPresets/*').as('deletePreset');
      cy.get('[data-testid="export-preset-delete"]').click();
      cy.wait('@deletePreset').its('response.statusCode').should('eq', 204);
      cy.contains(`Deleted export preset "${presetName}"`).should('be.visible');
    },
  );

  it(
    'exports the filtered backlog as a CSV file',
    { scrollBehavior: false },
    () => {
      openExportForTicket(ticket);

      cy.intercept('POST', '/api/tickets/search/export').as('export');
      cy.get('[data-testid="export-submit"]').click();
      cy.wait('@export').then(({ request, response }) => {
        const body = request.body as {
          columns: string[];
          searchConditionBody: unknown;
        };
        expect(body.columns).to.include('title');
        expect(JSON.stringify(body.searchConditionBody)).to.contain(
          ticket.title,
        );
        expect(response?.statusCode).to.eq(200);
        expect(response?.headers['content-disposition']).to.match(/\.csv/);
      });
    },
  );
});
