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

// Regression testing guideline — Editing. Manual steps for each test are in
// regression/manual/Editing.md.
//
// The spec authors one product (Amoxil 500 mg tablet, 30) and then edits it.
// Because that product is new in the task, each edit is made in place rather
// than retiring released content. Each edit starts from the concept the
// previous one left the app on.

import { ActionType } from '../../../src/types/product';
import {
  createPreviewedProduct,
  fillAmoxilTablet,
  fillAutocomplete,
  fillText,
  openNewProductForm,
  previewNewProduct,
  REGRESSION_TIMEOUT,
  RegressionContext,
  setupRegressionContext,
  teardownRegressionContext,
} from '../helpers/regression';
import { searchAndLoadProduct } from '../helpers/product';

const INGREDIENT =
  'root_containedProducts_0_productDetails_activeIngredients_0';

const AUTHOR_TITLE = 'Set up: author Amoxil 500 mg tablet, 30 to edit';

describe('Regression: Editing', () => {
  // Filled in by setupRegressionContext as each piece is created.
  const ctx = {} as RegressionContext;
  let ctppId: string;

  before(() => {
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    setupRegressionContext('editing', ctx);
  });

  beforeEach(function () {
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    // Every test after the first edits the product the first one authors.
    if (this.currentTest?.title !== AUTHOR_TITLE && !ctppId) {
      this.skip();
    }
  });

  after(() => {
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    teardownRegressionContext(ctx);
  });

  it(AUTHOR_TITLE, () => {
    openNewProductForm(ctx);
    fillAmoxilTablet(ctx.branch);
    previewNewProduct(ctx.branch);
    createPreviewedProduct(ctx.branch).then(id => {
      ctppId = id;
    });
  });

  it('AD Edit – BoSS: amoxicillin to amoxicillin trihydrate', () => {
    openForUpdate(ctx, ctppId);
    fillAutocomplete(
      ctx.branch,
      `${INGREDIENT}_basisOfStrengthSubstance`,
      'Amoxicillin trihydrate',
      true,
    );
    previewAndSaveUpdate(ctx.branch).then(id => {
      ctppId = id;
    });
  });

  it('AD Edit – Strength: 500 mg to 437 mg', () => {
    openForUpdate(ctx, ctppId);
    fillText(`${INGREDIENT}_totalQuantity_value`, 437);
    previewAndSaveUpdate(ctx.branch).then(id => {
      ctppId = id;
    });
  });

  it('AD Edit – Dose Form: tablet to capsule', () => {
    openForUpdate(ctx, ctppId);
    fillAutocomplete(
      ctx.branch,
      'root_containedProducts_0_productDetails_genericForm',
      'Capsule',
      true,
    );
    previewAndSaveUpdate(ctx.branch).then(id => {
      ctppId = id;
    });
  });

  it('Description Edit: change the CTPP preferred term', () => {
    openNewProductForm(ctx);
    cy.get("[data-testid='edit-terms-toggle']").click();
    searchAndLoadProduct(
      ctppId,
      ctx.branch,
      REGRESSION_TIMEOUT,
      ActionType.editProduct,
    );
    cy.get(
      '[data-testid="product-group-CTPP"] [data-testid="edit-terms-btn"]',
      {
        timeout: REGRESSION_TIMEOUT,
      },
    )
      .first()
      .click();
    // Description 0 is the FSN; 1 is the preferred term. The modal re-renders
    // its fields once the concept has loaded, so wait for the term, then find
    // it again for each command.
    const preferredTerm = '[data-testid="description-term-1"] textarea:visible';
    cy.get(preferredTerm, { timeout: REGRESSION_TIMEOUT }).should(
      'not.have.value',
      '',
    );
    cy.wait(2000);
    cy.get(preferredTerm).first().type('{end} e2e edit', { delay: 5 });
    cy.get(preferredTerm).first().blur();
    cy.waitForEditDescriptions(ctx.branch);
    cy.get("[data-testid='edit-product-btn']")
      .should('not.be.disabled')
      .click();
    cy.wait('@putDescriptions', {
      requestTimeout: REGRESSION_TIMEOUT,
      responseTimeout: REGRESSION_TIMEOUT,
    })
      .its('response.statusCode')
      .should('eq', 200);
    cy.contains('#notistack-snackbar', 'Product edited successfully.', {
      timeout: REGRESSION_TIMEOUT,
    }).should('be.visible');
  });
});

// Loads an existing product into the form and switches to Update Mode.
function openForUpdate(ctx: RegressionContext, conceptId: string) {
  openNewProductForm(ctx);
  searchAndLoadProduct(
    conceptId,
    ctx.branch,
    REGRESSION_TIMEOUT,
    ActionType.newMedication,
  );
  cy.get('[data-testid="update-mode-switch"] input', {
    timeout: REGRESSION_TIMEOUT,
  }).check({ force: true });
  // Switching mode re-renders the form, so allow time for the button to return.
  cy.get("[data-testid='preview-btn']", { timeout: REGRESSION_TIMEOUT }).should(
    'contain.text',
    'Update Existing Product',
  );
}

// Previews the update, saves it, and yields the concept the app then shows.
function previewAndSaveUpdate(branch: string): Cypress.Chainable<string> {
  cy.waitForCalculateUpdateMedication(branch);
  cy.get("[data-testid='preview-btn']").scrollIntoView().click();
  cy.wait('@postCalculateUpdateMedication', {
    requestTimeout: REGRESSION_TIMEOUT,
    responseTimeout: REGRESSION_TIMEOUT,
  })
    .its('response.statusCode')
    .should('eq', 200);
  cy.get('body').then($body => {
    if ($body.find('[data-testid="warning-and-proceed-btn"]').length > 0) {
      cy.get('[data-testid="warning-and-proceed-btn"]').click();
    }
  });
  cy.waitForUpdateMedication(branch);
  cy.get("[data-testid='update-product-btn']", { timeout: REGRESSION_TIMEOUT })
    .scrollIntoView()
    .should('not.be.disabled')
    .click();
  cy.wait('@putMedication', {
    requestTimeout: REGRESSION_TIMEOUT,
    responseTimeout: REGRESSION_TIMEOUT,
  })
    .its('response.statusCode')
    .should('eq', 200);
  return cy
    .location('pathname', { timeout: REGRESSION_TIMEOUT })
    .should('match', /product\/view\/\d+/)
    .then(path => path.split('/').filter(Boolean).pop() as string);
}
