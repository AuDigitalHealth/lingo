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

// Regression testing guideline — Authoring. Manual steps for each test are in
// regression/manual/Authoring.md.

import { ActionType } from '../../../src/types/product';
import {
  addContainedProduct,
  chooseSelectOption,
  createPreviewedProduct,
  expectNewConcepts,
  fillAmoxilTablet,
  fillAutocomplete,
  fillPackHeader,
  openNewProductForm,
  previewNewProduct,
  REGRESSION_TIMEOUT,
  RegressionContext,
  setupRegressionContext,
  teardownRegressionContext,
} from '../helpers/regression';
import {
  searchAndLoadProduct,
  selectBulkPack,
  setBulkPackSize,
} from '../helpers/product';

// Amoxil 500 mg capsule, 28, blister pack.
const AMOXIL_500_CAPSULE_28 = '700027211000036107';

describe('Regression: Authoring', () => {
  // Filled in by setupRegressionContext as each piece is created.
  const ctx = {} as RegressionContext;

  before(() => {
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    setupRegressionContext('authoring', ctx);
  });

  beforeEach(() => {
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
  });

  after(() => {
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
    teardownRegressionContext(ctx);
  });

  it('Single Ingredient Tablet: Amoxil 500 mg tablet, 30', () => {
    openNewProductForm(ctx);
    fillAmoxilTablet(ctx.branch);
    previewNewProduct(ctx.branch);
    expectNewConcepts('CTPP', 1);
    expectNewConcepts('TPUU', 1);
    createPreviewedProduct(ctx.branch);
  });

  // New pack sizes of an existing product, three at once. Amoxil 500 mg
  // capsule is sold in 3, 20, 28 and 30.
  it('Multi-Pack Sizes: Amoxil 500 mg capsule in 41, 43 and 47', () => {
    openNewProductForm(ctx);
    selectBulkPack();
    searchAndLoadProduct(
      AMOXIL_500_CAPSULE_28,
      ctx.branch,
      REGRESSION_TIMEOUT,
      ActionType.newPackSize,
    );
    [41, 43, 47].forEach(size => {
      setBulkPackSize(size.toString());
      cy.get("[data-testid='create-pack-btn']").click();
      cy.wait(1000);
    });
    previewNewProduct(ctx.branch, ActionType.newPackSize);
    expectNewConcepts('MPP', 3);
    expectNewConcepts('TPP', 3);
    expectNewConcepts('CTPP', 3);
    createPreviewedProduct(ctx.branch, ActionType.newPackSize);
  });

  // Modelled on Canesten Plus cream, 20 g, tube: clotrimazole 1% and
  // hydrocortisone (as acetate) 1.12%, with a pack size it is not sold in.
  it('Multi-Ingredient Cream: Canesten Plus cream, 35 g', () => {
    openNewProductForm(ctx);
    fillPackHeader(ctx.branch, 'Canesten Plus', 'Tube');
    addContainedProduct(ctx.branch, 0, {
      brand: 'Canesten Plus',
      strengthType: 'Concentration Strength Only',
      genericForm: 'Cream',
      ingredients: [
        {
          active: 'Clotrimazole',
          boss: 'Clotrimazole',
          concentration: [0.01, 'mg/mg'],
        },
        {
          active: 'Hydrocortisone',
          precise: 'Hydrocortisone acetate',
          boss: 'Hydrocortisone acetate',
          concentration: [0.0112, 'mg/mg'],
        },
      ],
      packValue: 35000,
      packUnit: 'mg',
    });
    previewNewProduct(ctx.branch);
    expectNewConcepts('CTPP', 1);
    createPreviewedProduct(ctx.branch);
  });

  // Modelled on Afstyla (1 x 1000 units vial, 1 x inert diluent vial), 1 pack
  // (985651000168104): a no-strength diluent vial plus a lonoctocog alfa powder
  // for injection vial. Afstyla is not sold in 3333 units, so the
  // strength-level concepts are new.
  it('Injection Vial + Diluent Ampoule: Afstyla 3333 units with diluent', () => {
    openNewProductForm(ctx);
    fillPackHeader(ctx.branch, 'Afstyla', 'Container');
    addContainedProduct(ctx.branch, 0, {
      brand: 'Afstyla',
      strengthType: 'No Strength',
      genericForm: 'Diluent',
      containerType: 'Vial',
      ingredients: [{ active: 'Inert substance' }],
      packValue: 1,
      packUnit: 'Each',
    });
    addContainedProduct(ctx.branch, 1, {
      brand: 'Afstyla',
      strengthType: 'Total Quantity Only',
      genericForm: 'Injection',
      specificForm: 'Powder for injection',
      containerType: 'Vial',
      ingredients: [
        {
          active: 'Lonoctocog alfa',
          boss: 'Lonoctocog alfa',
          totalQuantity: [3333, 'international unit'],
        },
      ],
      packValue: 1,
      packUnit: 'Each',
    });
    previewNewProduct(ctx.branch);
    expectNewConcepts('MPUU', 1);
    expectNewConcepts('CTPP', 1);
    createPreviewedProduct(ctx.branch);
  });

  // Modelled on Nexium Hp7, a multipack of three existing packs. This one
  // combines two of them, which no existing product does.
  it('Combination Pack: Nexium Hp7 with Amoxil and Klacid packs', () => {
    openNewProductForm(ctx);
    chooseSelectOption('root_packType', 'Multipack');
    fillAutocomplete(ctx.branch, 'root_productName', 'Nexium Hp7');
    fillAutocomplete(ctx.branch, 'root_containerType', 'Container', true);
    addExistingPackage('Amoxil 500 mg capsule, 28');
    addExistingPackage('Klacid 500 mg tablet, 14');
    previewNewProduct(ctx.branch);
    expectNewConcepts('CTPP', 1);
    createPreviewedProduct(ctx.branch);
  });
});

// "Search and Add" an existing pack into a multipack's Contained Packages.
function addExistingPackage(term: string) {
  cy.get('[data-testid="root_containedPackages_container"]', {
    timeout: 20000,
  })
    .find("button[aria-label='Search and Add']")
    .first()
    .scrollIntoView()
    .click();
  // Cypress reports the modal's input as hidden while the modal fades in, so
  // wait for it to exist and type into it directly.
  cy.get('[data-testid="search-and-add-modal"] input', { timeout: 20000 })
    .first()
    .click({ force: true })
    .type(term, { delay: 5, force: true });
  cy.wait(3000);
  const norm = (s: string | null) =>
    (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  cy.get('ul[role="listbox"] li[role="option"]', {
    timeout: REGRESSION_TIMEOUT,
  }).then($options => {
    const options = [...$options];
    const target =
      options.find(li => norm(li.textContent).startsWith(norm(term))) ||
      options[0];
    cy.wrap(target).click();
  });
  cy.get('[data-testid="search-and-add-btn"]', { timeout: REGRESSION_TIMEOUT })
    .should('not.be.disabled')
    .click();
  cy.get('[data-testid="search-and-add-modal"]').should('not.exist');
}
