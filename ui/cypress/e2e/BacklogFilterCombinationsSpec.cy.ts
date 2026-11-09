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

import { SearchConditionBody } from '../../src/types/tickets/search';
import {
  columnsIndex,
  deleteTicketFilterByName,
  openFilter,
  saveFilterAsNew,
  testNumberOfRows,
  visitBacklogPage,
} from './helpers/backlog';
import { createTicketViaApi, deleteTicketById } from './helpers/ticket';

// Filter combinations on the backlog (#2062): "Has / Has none of" on labels, OR groups, and the
// quick search narrowing every group. Each test makes its own labels and tickets, all named
// with one stamp, and the quick search on that stamp keeps the real backlog out of the results.

type Named = { id: number; name: string };

// The table also searches on its own, so each step waits for the first search after it that
// carries what the step changed, under an alias of its own.
let awaited:
  | { matches: (body: SearchConditionBody) => boolean; alias: string }
  | undefined;

function searchAfter(
  action: () => void,
  matches: (body: SearchConditionBody) => boolean,
  alias: string,
) {
  cy.then(() => {
    awaited = { matches, alias };
  });
  action();
  return cy.wait(`@${alias}`);
}

const hasLabelCondition = (
  body: SearchConditionBody,
  operation: string,
  valueIn: string[],
) =>
  body.searchConditions.some(
    c =>
      c.key === 'labels.name' &&
      c.operation === operation &&
      Cypress._.isEqual(c.valueIn, valueIn),
  );

// Picks options in the open Labels filter menu: `pickerTestId` is the Has or Has none list.
function pickLabels(pickerTestId: string, names: string[]) {
  cy.get(`[data-testid="${pickerTestId}"]`).click();
  names.forEach(name => {
    cy.contains('.p-multiselect-panel li', name).scrollIntoView().click();
  });
  cy.get('.p-multiselect-panel .p-multiselect-close').click();
  cy.get('.p-multiselect-panel').should('not.exist');
}

const applyFilter = () => {
  cy.get('button[aria-label="Apply"]:visible').click();
};

describe('Backlog filter combinations', () => {
  let stamp: string;
  let labelA: string;
  let labelB: string;
  let ticketIds: number[] = [];
  let filterName: string | undefined;

  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'));

    stamp = `e2e-combo-${Date.now()}`;
    labelA = `${stamp}-A`;
    labelB = `${stamp}-B`;

    awaited = undefined;
    cy.intercept('POST', '/api/tickets/search?**', req => {
      if (awaited?.matches(req.body as SearchConditionBody)) {
        req.alias = awaited.alias;
        awaited = undefined;
      }
    });

    // Ticket A has label A; ticket AB has both; ticket None has no labels.
    [labelA, labelB].forEach(name => {
      cy.request('POST', '/api/tickets/labelType', {
        name,
        description: 'e2e filter combinations',
      });
    });
    cy.request<Named[]>('/api/tickets/labelType').then(res => {
      const idOf = (name: string) =>
        res.body.find(label => label.name === name)?.id as number;
      const tickets: [string, string[]][] = [
        ['A', [labelA]],
        ['AB', [labelA, labelB]],
        ['None', []],
      ];
      tickets.forEach(([suffix, labels]) => {
        createTicketViaApi(`${stamp} ${suffix}`).then(ticket => {
          ticketIds.push(ticket.id);
          labels.forEach(name => {
            cy.request(
              'POST',
              `/api/tickets/${ticket.id}/labels/${idOf(name)}`,
            );
          });
        });
      });
    });

    visitBacklogPage();
    searchAfter(
      () => {
        cy.get('#backlog-quick-search').type(stamp, { delay: 20 });
      },
      body => body.quickSearch === stamp,
      'quickSearched',
    );
    testNumberOfRows(3);
  });

  afterEach(() => {
    // Tickets first: a label in use cannot be deleted.
    ticketIds.forEach(id => deleteTicketById(id));
    ticketIds = [];
    cy.request<Named[]>('/api/tickets/labelType').then(res => {
      res.body
        .filter(label => label.name.startsWith(stamp))
        .forEach(label => {
          cy.request('DELETE', `/api/tickets/labelType/${label.id}`);
        });
    });
    if (filterName) deleteTicketFilterByName(filterName);
    filterName = undefined;
  });

  it('finds tickets that have one label but not another', () => {
    openFilter(columnsIndex.labels);
    pickLabels('label-filter-input', [labelA]);
    pickLabels('label-filter-none-input', [labelB]);
    searchAfter(
      applyFilter,
      body =>
        hasLabelCondition(body, '=', [labelA]) &&
        hasLabelCondition(body, '!=', [labelB]),
      'hasButNot',
    );

    testNumberOfRows(1);
    cy.get('tbody').should('contain', `${stamp} A`);
  });

  it('shows tickets matching either OR group, and saves and loads both', () => {
    // Group 1: has label B - ticket AB.
    openFilter(columnsIndex.labels);
    pickLabels('label-filter-input', [labelB]);
    searchAfter(
      applyFilter,
      body => hasLabelCondition(body, '=', [labelB]),
      'groupOne',
    );
    testNumberOfRows(1);

    // Group 2: no labels at all - ticket None.
    cy.get('[data-testid="backlog-add-or-group"]').click();
    cy.get('[data-testid="backlog-filter-groups"]').should('be.visible');
    openFilter(columnsIndex.labels);
    pickLabels('label-filter-input', ['Unassigned']);
    searchAfter(
      applyFilter,
      body => (body.orGroups?.length ?? 0) === 1,
      'groupTwo',
    )
      .its('request.body.orGroups.0')
      .should('deep.equal', [
        {
          key: 'labels.name',
          operation: '=',
          condition: 'or',
          valueIn: ['null'],
        },
      ]);
    testNumberOfRows(2);

    filterName = `${stamp}-filter`;
    saveFilterAsNew(filterName)
      .its('request.body.filter')
      .should('include', { quickSearch: stamp });

    cy.get('[data-testid="backlog-filter-clear"]').click();
    cy.get('[data-testid="backlog-filter-groups"]').should('not.exist');
    cy.get('#backlog-quick-search').should('have.value', '');

    cy.get('[data-testid="backlog-filter-load"]').click();
    cy.get('[data-testid="load-filter-modal-input"]').click();
    cy.get('[data-testid="load-filter-modal-input-dropdown"] li')
      .contains(filterName)
      .click();
    searchAfter(
      () => {
        cy.get('[data-testid="load-filter-modal-submit"]').click();
      },
      body => body.quickSearch === stamp && (body.orGroups?.length ?? 0) === 1,
      'loaded',
    );

    testNumberOfRows(2);
    cy.get('#backlog-quick-search').should('have.value', stamp);
    cy.get('[data-testid="backlog-filter-group-2"]').should('be.visible');
  });
});
