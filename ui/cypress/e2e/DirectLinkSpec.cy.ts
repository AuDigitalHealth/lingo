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

// Opening a page of the app directly (a link from an email, a bookmark) must
// land on that page. It used to land on My Tasks whenever the login check
// answered before the app config did; delaying each reply in turn makes both
// orders happen every time.
const TARGET = '/dashboard/settings/label';

const delayReply = (url: string) =>
  cy.intercept('GET', url, req => {
    req.on('response', res => {
      res.setDelay(2000);
    });
  });

function expectToStayOnTarget() {
  cy.visit(TARGET);
  cy.contains('Labels', { timeout: 30000 }).should('be.visible');
  // Stays there: the redirect after login used to move it on to My Tasks.
  cy.wait(2000);
  cy.location('pathname').should('eq', TARGET);
}

describe('Direct Link Spec', () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));
  });

  it('opens a direct link', () => {
    expectToStayOnTarget();
  });

  it('opens a direct link when the login check answers last', () => {
    delayReply('/api/auth');
    expectToStayOnTarget();
  });

  it('opens a direct link when the app config answers last', () => {
    delayReply('/config');
    expectToStayOnTarget();
  });
});
