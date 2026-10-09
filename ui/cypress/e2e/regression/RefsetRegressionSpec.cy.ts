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

// Regression testing guideline — Snodine / Refset. Manual steps for each test
// are in regression/manual/Refset.md.
//
// Works on "Pulse regularity reference set", a small AU tick-and-flick refset
// whose members are Pulse regular, Pulse irregular, Pulse irregularly irregular
// and Pulse regularly irregular. The changes are made on the spec's own task
// branch, which is deleted afterwards.

import {
  REGRESSION_TIMEOUT,
  RegressionContext,
  setupRegressionContext,
  teardownRegressionContext,
} from '../helpers/regression';

const REFSET_ID = '933703601000036108';
const REFSET_NAME = 'Pulse regularity reference set';
// Not a member: a sibling finding under "Finding of pulse rhythm".
const CONCEPT_TO_ADD = { id: '195103000', term: 'Bigeminal pulse' };
// An existing member.
const CONCEPT_TO_RETIRE = {
  id: '271638000',
  term: 'Pulse regularly irregular',
};

describe('Regression: Snodine / Refset', () => {
  // Filled in by setupRegressionContext as each piece is created.
  const ctx = {} as RegressionContext;

  before(() => {
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    setupRegressionContext('refset', ctx);
  });

  beforeEach(() => {
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    cy.intercept('POST', '**/members/bulk').as('postMembersBulk');
  });

  after(() => {
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    teardownRegressionContext(ctx);
  });

  it('Add a new concept using Tick and Flick', () => {
    openRefset(ctx);
    cy.get('[data-testid="tnf-add-btn"]', { timeout: REGRESSION_TIMEOUT })
      .should('not.be.disabled')
      .click();
    cy.get('[data-testid="tnf-selected-concept-ids"] textarea', {
      timeout: REGRESSION_TIMEOUT,
    })
      .first()
      .type(CONCEPT_TO_ADD.id, { delay: 5 });
    cy.get('[data-testid="tnf-search-modal-confirm-btn"]')
      .should('not.be.disabled')
      .click();
    cy.wait('@postMembersBulk', {
      requestTimeout: REGRESSION_TIMEOUT,
      responseTimeout: REGRESSION_TIMEOUT,
    })
      .its('response.statusCode')
      .should('eq', 201);
    cy.contains('#notistack-snackbar', 'Reference set updated successfully.', {
      timeout: REGRESSION_TIMEOUT,
    }).should('be.visible');
    cy.contains('.MuiDataGrid-row', CONCEPT_TO_ADD.term, {
      timeout: REGRESSION_TIMEOUT,
    }).should('be.visible');
    expectActiveMember(ctx.branch, CONCEPT_TO_ADD.id, true);
  });

  it('Remove an existing concept using Tick and Flick', () => {
    openRefset(ctx);
    cy.contains('.MuiDataGrid-row', CONCEPT_TO_RETIRE.term, {
      timeout: REGRESSION_TIMEOUT,
    })
      .find(`[data-testid="tnf-retire-${CONCEPT_TO_RETIRE.id}"]`)
      .should('not.be.disabled')
      .click();
    cy.contains('Confirm Retire').should('be.visible');
    cy.get('[data-testid="confirm-modal-confirm-btn"]').click();
    cy.wait('@postMembersBulk', {
      requestTimeout: REGRESSION_TIMEOUT,
      responseTimeout: REGRESSION_TIMEOUT,
    })
      .its('response.statusCode')
      .should('eq', 201);
    cy.contains(
      '#notistack-snackbar',
      'was retired from the reference set successfully',
      { timeout: REGRESSION_TIMEOUT },
    ).should('be.visible');
    cy.contains('.MuiDataGrid-row', CONCEPT_TO_RETIRE.term, {
      timeout: REGRESSION_TIMEOUT,
    }).should('not.exist');
    expectActiveMember(ctx.branch, CONCEPT_TO_RETIRE.id, false);
  });

  // The TS Browser is an external site, so check that the link points at this
  // refset on the task branch, that the browser answers, and that the branch
  // holds both changes.
  it('Review the resulting changes in the TS Browser', () => {
    openRefset(ctx);
    cy.get('[data-testid="ts-browser-link"]')
      .should('have.attr', 'target', '_blank')
      .invoke('attr', 'href')
      .then(href => {
        const url = new URL(href as string);
        expect(url.pathname).to.eq('/browser/');
        expect(url.searchParams.get('conceptId1')).to.eq(REFSET_ID);
        expect(url.searchParams.get('edition')).to.eq(
          Cypress.env('apDefaultBranch'),
        );
        expect(url.searchParams.get('release')).to.eq(ctx.taskKey);
        cy.request({ url: href as string, timeout: REGRESSION_TIMEOUT })
          .its('status')
          .should('eq', 200);
      });
    expectActiveMember(ctx.branch, CONCEPT_TO_ADD.id, true);
    expectActiveMember(ctx.branch, CONCEPT_TO_RETIRE.id, false);
  });
});

// Opens the refset from the task's Tick and Flick list, as a user would.
function openRefset(ctx: RegressionContext) {
  cy.visit(
    `/dashboard/snodine/task/${Cypress.env('apProjectKey')}/${ctx.taskKey}`,
  );
  cy.get('[data-testid="tick-flick-tab"]', {
    timeout: REGRESSION_TIMEOUT,
  }).click();
  cy.get('input[placeholder="Search…"]', { timeout: REGRESSION_TIMEOUT })
    .first()
    .type(REFSET_NAME, { delay: 5 });
  cy.get(`[data-testid="tnf-refset-link-${REFSET_ID}"]`, {
    timeout: REGRESSION_TIMEOUT,
  }).click();
  cy.contains('h4', 'Pulse regularity', { timeout: REGRESSION_TIMEOUT }).should(
    'be.visible',
  );
  cy.get('.MuiDataGrid-row', { timeout: REGRESSION_TIMEOUT }).should(
    'have.length.greaterThan',
    0,
  );
}

function expectActiveMember(
  branch: string,
  conceptId: string,
  active: boolean,
) {
  cy.request({
    url: `/snowstorm/${encodeURIComponent(branch)}/members?referenceSet=${REFSET_ID}&referencedComponentId=${conceptId}&active=true`,
    timeout: REGRESSION_TIMEOUT,
  })
    .its('body.total')
    .should('eq', active ? 1 : 0);
}
