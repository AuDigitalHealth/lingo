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

// Shared steps for the regression specs (cypress/e2e/regression). Each spec
// creates its own Authoring Platform task and ticket in `before`, works only on
// that task's branch, and deletes both in `after` — so a run leaves nothing
// behind and the products it authors never reach the AUAMT project branch.

import { Ticket } from '../../../src/types/tickets/ticket';
import { loadTaskPage } from './task';
import { Task } from '../../../src/types/task';
import { createTicketViaApi } from './ticket';
import { handleBrandHack, searchAndSelectAutocomplete } from './product';
import { ActionType } from '../../../src/types/product';

export const REGRESSION_TIMEOUT = 130000;

export interface RegressionContext {
  taskKey: string;
  ticketId: number;
  ticketNumber: string;
  branch: string;
}

export function regressionName(scenario: string) {
  return `e2e-regression ${scenario} ${Date.now()}`;
}

// Creates the task, its branch, and a ticket associated with it, writing each
// into `ctx` as soon as it exists so `teardownRegressionContext` can remove
// whatever was made even if a later step fails.
//
// Everything goes through the API the UI itself calls (POST /api/tasks, as the
// Create Task dialog does, and POST /snowstorm/branches/, as the task page
// does), rather than through the task list page: on dev that page fails
// whenever GET /api/tasks returns a 500, which it intermittently does.
export function setupRegressionContext(
  scenario: string,
  ctx: Partial<RegressionContext>,
) {
  const name = regressionName(scenario);
  const projectKey = Cypress.env('apProjectKey');
  cy.request<Task>({
    method: 'POST',
    url: '/api/tasks',
    body: { summary: name, description: name, projectKey },
    timeout: REGRESSION_TIMEOUT,
  }).then(response => {
    ctx.taskKey = response.body.key;
    ctx.branch = `${Cypress.env('apDefaultBranch')}/${ctx.taskKey}`;
    ensureTaskBranch(ctx.taskKey);
    waitForTaskListed(ctx.taskKey, 30);
  });
  createTicketViaApi(name).then((ticket: Ticket) => {
    ctx.ticketId = ticket.id;
    ctx.ticketNumber = ticket.ticketNumber;
  });
  cy.then(() => {
    cy.request({
      method: 'POST',
      url: `/api/tickets/${ctx.ticketId}/taskAssociations/${ctx.taskKey}`,
      timeout: REGRESSION_TIMEOUT,
    });
  });
}

// The task pages look the task up in GET /api/tasks, which the backend caches
// for 30 seconds (caching.spring.allTaskTTL), and send the user back to the task
// list when it is not there. Wait until the new task is listed.
function waitForTaskListed(taskKey: string, attempts: number) {
  cy.request<Task[]>({
    url: '/api/tasks',
    failOnStatusCode: false,
    timeout: REGRESSION_TIMEOUT,
  }).then(response => {
    const listed =
      response.status === 200 &&
      response.body.some(task => task.key === taskKey);
    if (!listed) {
      if (attempts <= 1) {
        throw new Error(`Task ${taskKey} never appeared in /api/tasks`);
      }
      cy.wait(5000);
      waitForTaskListed(taskKey, attempts - 1);
    }
  });
}

function ensureTaskBranch(taskKey: string) {
  const parent = Cypress.env('apDefaultBranch') as string;
  const branch = `${parent}/${taskKey}`;
  cy.request({
    url: `/snowstorm/branches/${branch}`,
    failOnStatusCode: false,
    timeout: REGRESSION_TIMEOUT,
  }).then(response => {
    if (response.status !== 200) {
      cy.request({
        method: 'POST',
        url: '/snowstorm/branches/',
        body: { parent, name: taskKey },
        timeout: REGRESSION_TIMEOUT,
      });
    }
  });
}

// Deletes the ticket (and with it the task association and ticket products)
// and the task, whichever of them exist. Both requests are sent before either
// is asserted, so a failure to delete one still removes the other.
export function teardownRegressionContext(ctx: Partial<RegressionContext>) {
  const project = Cypress.env('apProjectKey');
  if (ctx.ticketId) {
    cy.request({
      method: 'DELETE',
      url: `/api/tickets/${ctx.ticketId}`,
      failOnStatusCode: false,
      timeout: REGRESSION_TIMEOUT,
    }).as('deleteRegressionTicket');
  }
  if (ctx.taskKey) {
    cy.request({
      method: 'PUT',
      // Through Snomio's own /authoring-services proxy, as the UI calls it,
      // rather than the Authoring Platform host: on UAT the platform is only
      // reachable through Snomio's egress.
      url: `/authoring-services/projects/${project}/tasks/${ctx.taskKey}`,
      body: { status: 'DELETED' },
      failOnStatusCode: false,
      timeout: REGRESSION_TIMEOUT,
    }).then(response => {
      expect(response.status, `delete task ${ctx.taskKey}`).to.eq(200);
    });
  }
  if (ctx.ticketId) {
    cy.get<Cypress.Response<unknown>>('@deleteRegressionTicket')
      .its('status')
      .should('be.oneOf', [200, 204]);
  }
}

// ── Form navigation ────────────────────────────────────────────────────────────

// Opens the accordion for an rjsf array item (`<id>_<n>_container`) if it is
// collapsed. Clicking the summary toggles, so check the state first.
export function ensureExpanded(containerTestId: string) {
  cy.get(`[data-testid="${containerTestId}"]`, { timeout: 20000 })
    .find('.MuiAccordion-root')
    .first()
    .then($accordion => {
      if (!$accordion.hasClass('Mui-expanded')) {
        cy.wrap($accordion).find('.MuiAccordionSummary-root').first().click();
        cy.wait(500);
      }
    });
}

// Expands every array item that a field sits inside, outermost first. For
// root_containedPackages_0_packageDetails_containedProducts_1_productDetails_genericForm
// that is root_containedPackages_0 then
// root_containedPackages_0_packageDetails_containedProducts_1.
export function expandTo(fieldTestId: string) {
  const parts = fieldTestId.split('_');
  for (let i = 1; i < parts.length; i++) {
    if (/^\d+$/.test(parts[i])) {
      ensureExpanded(`${parts.slice(0, i + 1).join('_')}_container`);
    }
  }
}

export function fillAutocomplete(
  branch: string,
  fieldTestId: string,
  term: string,
  clearCurrentValue?: boolean,
) {
  expandTo(fieldTestId);
  cy.get(`[data-testid="${fieldTestId}"]`, { timeout: 20000 }).scrollIntoView();
  searchAndSelectAutocomplete(
    branch,
    fieldTestId,
    term,
    REGRESSION_TIMEOUT,
    clearCurrentValue,
  );
}

export function fillText(fieldTestId: string, value: string | number) {
  expandTo(fieldTestId);
  cy.get(`[data-testid="${fieldTestId}"] input`, { timeout: 20000 })
    .scrollIntoView()
    .clear();
  cy.get(`[data-testid="${fieldTestId}"] input`).type(value.toString(), {
    delay: 5,
  });
}

// Chooses an option of an rjsf select (CustomSelectWidget emits
// data-testid={id}), e.g. Pack Type or a contained product's strength type.
export function chooseSelectOption(fieldTestId: string, optionLabel: string) {
  expandTo(fieldTestId);
  cy.get(`[data-testid="${fieldTestId}"]`, { timeout: 20000 })
    .scrollIntoView()
    .find('[role="combobox"]')
    .first()
    .click({ force: true });
  cy.get('ul[role="listbox"]', { timeout: 20000 }).should('be.visible');
  cy.contains('li[role="option"]', optionLabel).click();
  // The selects drive updateSchemaOnChange, which re-renders dependent fields.
  cy.wait(2000);
}

function addArrayItem(arrayTestId: string) {
  cy.get(`[data-testid="${arrayTestId}_container"]`, { timeout: 20000 })
    .find("button[aria-label='Add Manually']")
    .first()
    .scrollIntoView()
    .click();
  cy.wait(1000);
}

// ── Product description model ─────────────────────────────────────────────────

export type StrengthType =
  | 'Total Quantity Only'
  | 'Concentration Strength Only'
  | 'No Strength';

export interface IngredientSpec {
  active: string;
  precise?: string;
  boss?: string;
  totalQuantity?: [number, string];
  concentration?: [number, string];
}

export interface ContainedProductSpec {
  brand: string;
  strengthType: StrengthType;
  genericForm: string;
  specificForm?: string;
  containerType?: string;
  ingredients: IngredientSpec[];
  packValue: number;
  packUnit: string;
}

// The top-level pack fields of a normal (non-multi) medication pack.
export function fillPackHeader(
  branch: string,
  brand: string,
  containerType: string,
) {
  // Warm up the brand search (see handleBrandHack) before the real search.
  handleBrandHack(
    branch,
    'root_productName',
    brand.slice(0, 4),
    REGRESSION_TIMEOUT,
  );
  fillAutocomplete(branch, 'root_productName', brand);
  fillAutocomplete(branch, 'root_containerType', containerType, true);
}

// Adds a contained product to the pack and fills it. `index` is the position
// the new product takes in root_containedProducts.
export function addContainedProduct(
  branch: string,
  index: number,
  spec: ContainedProductSpec,
) {
  addArrayItem('root_containedProducts');
  fillContainedProduct(branch, `root_containedProducts_${index}`, spec);
}

export function fillContainedProduct(
  branch: string,
  prefix: string,
  spec: ContainedProductSpec,
) {
  const details = `${prefix}_productDetails`;
  ensureExpanded(`${prefix}_container`);
  // The strength type re-renders the ingredient sub-schema, so set it first.
  if (spec.strengthType !== 'Total Quantity Only') {
    chooseSelectOption(`${details}_productType`, spec.strengthType);
  }
  fillAutocomplete(branch, `${details}_productName`, spec.brand);
  fillAutocomplete(branch, `${details}_genericForm`, spec.genericForm);
  if (spec.specificForm) {
    fillAutocomplete(branch, `${details}_specificForm`, spec.specificForm);
  }
  if (spec.containerType) {
    fillAutocomplete(branch, `${details}_containerType`, spec.containerType);
  }
  spec.ingredients.forEach((ingredient, i) => {
    if (i > 0) {
      addArrayItem(`${details}_activeIngredients`);
    }
    fillIngredient(branch, `${details}_activeIngredients_${i}`, ingredient);
  });
  fillText(`${prefix}_value`, spec.packValue);
  fillAutocomplete(branch, `${prefix}_unit`, spec.packUnit);
}

function fillIngredient(
  branch: string,
  prefix: string,
  ingredient: IngredientSpec,
) {
  ensureExpanded(`${prefix}_container`);
  fillAutocomplete(branch, `${prefix}_activeIngredient`, ingredient.active);
  if (ingredient.precise) {
    fillAutocomplete(branch, `${prefix}_preciseIngredient`, ingredient.precise);
  }
  if (ingredient.boss) {
    fillAutocomplete(
      branch,
      `${prefix}_basisOfStrengthSubstance`,
      ingredient.boss,
    );
  }
  if (ingredient.totalQuantity) {
    fillText(`${prefix}_totalQuantity_value`, ingredient.totalQuantity[0]);
    fillAutocomplete(
      branch,
      `${prefix}_totalQuantity_unit`,
      ingredient.totalQuantity[1],
    );
  }
  if (ingredient.concentration) {
    fillText(
      `${prefix}_concentrationStrength_value`,
      ingredient.concentration[0],
    );
    fillAutocomplete(
      branch,
      `${prefix}_concentrationStrength_unit`,
      ingredient.concentration[1],
    );
  }
}

// ── Preview and create ────────────────────────────────────────────────────────

// Number of preview concepts in a group (MP, MPUU, MPP, TP, TPUU, TPP, CTPP)
// that are new — the preview marks those with a green summary.
export function newConceptsInGroup(label: string) {
  return cy
    .get(`[data-testid="product-group-${label}"]`, { timeout: 20000 })
    .find('[data-testid="accodion-product-summary"]')
    .then($summaries => {
      return $summaries.filter((_, el) => {
        const colour = Cypress.$(el).css('background-color');
        return colour === 'rgb(0, 168, 84)';
      }).length;
    });
}

export function expectNewConcepts(label: string, count: number) {
  newConceptsInGroup(label).should('eq', count);
}

// Previews the product in the form. Like previewProduct, but allows the
// calculate request longer to start: for a larger product the UI resolves
// names and concepts for some time before it sends it.
export function previewNewProduct(branch: string, productType?: ActionType) {
  const isBulk =
    productType === ActionType.newPackSize ||
    productType === ActionType.newBrand;
  if (isBulk) {
    cy.waitForCalculateBrandPackLoad(branch);
  } else {
    cy.waitForCalculateMedicationLoad(branch);
  }
  cy.get("[data-testid='preview-btn']").scrollIntoView().click();
  proceedPastWarning(
    $body => $body.find('[data-testid="preview-cancel"]').length > 0,
  );
  cy.wait(isBulk ? '@postCalculateBrandPack' : '@postCalculateMedicationLoad', {
    requestTimeout: REGRESSION_TIMEOUT,
    responseTimeout: REGRESSION_TIMEOUT,
  })
    .its('response.statusCode')
    .should('eq', 200);
  cy.get("[data-testid='preview-cancel']", {
    timeout: REGRESSION_TIMEOUT,
  }).scrollIntoView();
}

// Accepts a warning modal if one appears (for example "At least one FSN or PT
// is the same as another FSN or PT", which a pack whose contained products
// share a brand raises). The modal can take several seconds to appear, so poll
// until it does, or until `done` reports that the action went ahead without it.
function proceedPastWarning(done: ($body: JQuery<HTMLElement>) => boolean) {
  const poll = (attempts: number) => {
    cy.get('body').then($body => {
      if (
        $body.find('[data-testid="warning-and-proceed-btn"]:visible').length
      ) {
        cy.get('[data-testid="warning-and-proceed-btn"]').click();
      } else if (!done($body) && attempts > 1) {
        cy.wait(1000);
        poll(attempts - 1);
      }
    });
  };
  poll(30);
}

// Creates the previewed product and yields the concept id the app then shows
// (the first subject of the saved product, which is the CTPP for a medication).
export function createPreviewedProduct(
  branch: string,
  productType?: ActionType,
): Cypress.Chainable<string> {
  const isBulk =
    productType === ActionType.newPackSize ||
    productType === ActionType.newBrand;
  if (isBulk) {
    cy.waitForCreateBulkBrandPack(branch);
  } else {
    cy.waitForCreateMedication(branch);
  }
  nameUnnamedConcepts();
  cy.get("[data-testid='create-product-btn']")
    .should('not.be.disabled')
    .click();
  // The app opens the saved product once the create request succeeds.
  proceedPastWarning($body =>
    /product\/view\//.test($body[0].ownerDocument.location.pathname),
  );
  cy.wait(isBulk ? '@postBulkBrandPack' : '@postMedication', {
    requestTimeout: REGRESSION_TIMEOUT,
    responseTimeout: REGRESSION_TIMEOUT,
  })
    .its('response.statusCode')
    .should('be.oneOf', [200, 201]);
  return cy
    .location('pathname', { timeout: REGRESSION_TIMEOUT })
    .should('match', /product\/view\/\d+/)
    .then(path => path.split('/').filter(Boolean).pop() as string);
}

// Gives a name to every new concept the name generator could not name, in any group. On dev the
// generator names everything; on UAT it has left the generic pack, branded pack and branded
// container unnamed, and an unnamed concept blocks Create.
function nameUnnamedConcepts() {
  const base = `Snomio regression-${Date.now()}`;
  cy.get('[data-testid^="product-group-"]').then($groups => {
    $groups.each((_, group) => {
      const label = (group.getAttribute('data-testid') ?? '').replace(
        'product-group-',
        '',
      );
      Cypress.$(group)
        .find('[data-testid="accodion-product"]')
        .each((index, product) => {
          if (
            !Cypress.$(product).text().startsWith('Generated name unavailable')
          ) {
            return;
          }
          const name = `${base} ${label} ${index + 1}`;
          cy.wrap(product).click();
          cy.wrap(product).within(() => {
            ['fsn-input', 'pt-input'].forEach(field => {
              cy.get(`[data-testid="${field}"] textarea`)
                .first()
                .clear()
                .type(name, { delay: 5 });
            });
          });
        });
    });
  });
}

// Opens a fresh "Manage Product" form on the regression ticket.
export function openNewProductForm(ctx: Partial<RegressionContext>) {
  loadTaskPage(ctx.taskKey, ctx.ticketNumber);
  cy.get("[data-testid='create-new-product']").click();
  cy.get("[data-testid='product-creation-grid']", {
    timeout: REGRESSION_TIMEOUT,
  }).should('be.visible');
}

// ── Shared products ───────────────────────────────────────────────────────────

// Amoxil 500 mg tablet, 30, blister pack. Amoxil has a capsule and a chewable
// tablet but no plain 500 mg tablet, so every pack-level concept is new.
export function fillAmoxilTablet(branch: string) {
  fillPackHeader(branch, 'Amoxil', 'Blister pack');
  addContainedProduct(branch, 0, {
    brand: 'Amoxil',
    strengthType: 'Total Quantity Only',
    genericForm: 'Tablet',
    ingredients: [
      {
        active: 'Amoxicillin',
        boss: 'Amoxicillin',
        totalQuantity: [500, 'mg'],
      },
    ],
    packValue: 30,
    packUnit: 'Each',
  });
}
