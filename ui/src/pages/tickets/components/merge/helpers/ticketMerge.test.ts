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

import { describe, expect, it } from 'vitest';
import {
  AdditionalFieldTypeEnum,
  AdditionalFieldValue,
  Ticket,
} from '../../../../../types/tickets/ticket';
import {
  additionalFieldConflicts,
  buildMergeRequest,
  computeAdditionalFieldMerge,
  defaultFieldChoices,
  defaultMergeDirection,
  describeMergeBlockers,
  directionFor,
  findMergeBlockers,
  previewMergedExternalRequestors,
  previewMergedLabels,
  ticketsAreAssociated,
} from './ticketMerge';

const ticket = (overrides: Partial<Ticket>): Ticket =>
  ({
    id: 1,
    title: 'a ticket',
    ticketNumber: 'AMT-000001',
    description: '',
    created: '2024-01-01T00:00:00Z',
    state: null,
    schedule: null,
    labels: [],
    externalRequestors: [],
    assignee: null,
    iteration: null,
    ...overrides,
  }) as Ticket;

const fieldValue = (
  name: string,
  valueOf: string,
  type: AdditionalFieldTypeEnum = AdditionalFieldTypeEnum.STRING,
  typeId = 10,
): AdditionalFieldValue =>
  ({
    id: Math.floor(Math.random() * 100000),
    valueOf,
    additionalFieldType: {
      id: typeId,
      name,
      displayName: `${name} label`,
      description: `${name} description`,
      type,
      display: true,
    },
  }) as AdditionalFieldValue;

describe('defaultMergeDirection', () => {
  it('folds the newer ticket into the older one', () => {
    const older = ticket({ id: 1, created: '2024-01-01T00:00:00Z' });
    const newer = ticket({ id: 2, created: '2024-06-01T00:00:00Z' });

    expect(defaultMergeDirection(older, newer).retained.id).toBe(1);
  });

  it('gives the same answer whichever order the tickets arrive in', () => {
    const older = ticket({ id: 1, created: '2024-01-01T00:00:00Z' });
    const newer = ticket({ id: 2, created: '2024-06-01T00:00:00Z' });

    expect(defaultMergeDirection(newer, older).retained.id).toBe(1);
  });

  it('breaks a tie on creation date with the lower id', () => {
    const a = ticket({ id: 7, created: '2024-01-01T00:00:00Z' });
    const b = ticket({ id: 3, created: '2024-01-01T00:00:00Z' });

    expect(defaultMergeDirection(a, b).retained.id).toBe(3);
  });

  it('falls back to the lower id when a creation date is missing', () => {
    const a = ticket({ id: 9, created: undefined as unknown as string });
    const b = ticket({ id: 4, created: undefined as unknown as string });

    expect(defaultMergeDirection(a, b).retained.id).toBe(4);
  });

  it('never retains a closed ticket, even when it is the older one', () => {
    // Duplicates are routinely closed as duplicates, so the older ticket is often the closed one.
    // Merging into it would reopen signed-off work.
    const closedOlder = ticket({
      id: 1,
      created: '2024-01-01T00:00:00Z',
      state: { label: 'Closed' },
    } as Partial<Ticket>);
    const openNewer = ticket({ id: 2, created: '2024-06-01T00:00:00Z' });

    const direction = defaultMergeDirection(closedOlder, openNewer);
    expect(direction.retained.id).toBe(2);
    expect(direction.discarded.id).toBe(1);
  });
});

describe('directionFor', () => {
  it('honours the ticket the user chose to retain', () => {
    const a = ticket({ id: 1 });
    const b = ticket({ id: 2 });

    expect(directionFor(a, b, 2).retained.id).toBe(2);
    expect(directionFor(a, b, 2).discarded.id).toBe(1);
  });
});

describe('computeAdditionalFieldMerge', () => {
  it('carries across a value only the discarded ticket holds', () => {
    const retained = ticket({});
    const discarded = ticket({
      'ticket-additional-fields': [fieldValue('StartDate', '2024-02-02')],
    });

    const entries = computeAdditionalFieldMerge(retained, discarded);
    expect(entries).toHaveLength(1);
    expect(entries[0].outcome).toBe('CARRIED_ACROSS');
  });

  it('leaves a value only the retained ticket holds unchanged', () => {
    const retained = ticket({
      'ticket-additional-fields': [fieldValue('StartDate', '2024-02-02')],
    });

    const entries = computeAdditionalFieldMerge(retained, ticket({}));
    expect(entries[0].outcome).toBe('UNCHANGED');
  });

  it('reports differing values for one type as a conflict', () => {
    const retained = ticket({
      'ticket-additional-fields': [fieldValue('StartDate', '2024-01-01')],
    });
    const discarded = ticket({
      'ticket-additional-fields': [fieldValue('StartDate', '2024-09-09')],
    });

    expect(computeAdditionalFieldMerge(retained, discarded)[0].outcome).toBe(
      'CONFLICT',
    );
  });

  it('does not ask the user to choose between identical values', () => {
    const retained = ticket({
      'ticket-additional-fields': [fieldValue('ARTGID', '123456')],
    });
    const discarded = ticket({
      'ticket-additional-fields': [fieldValue('ARTGID', '123456')],
    });

    expect(computeAdditionalFieldMerge(retained, discarded)[0].outcome).toBe(
      'UNCHANGED',
    );
  });

  it('treats the same date written two ways as identical', () => {
    // A spurious conflict here would ask the user to choose between two identical dates.
    const retained = ticket({
      'ticket-additional-fields': [
        fieldValue('StartDate', '2024-01-01', AdditionalFieldTypeEnum.DATE),
      ],
    });
    const discarded = ticket({
      'ticket-additional-fields': [
        fieldValue(
          'StartDate',
          '2024-01-01T00:00:00Z',
          AdditionalFieldTypeEnum.DATE,
        ),
      ],
    });

    expect(computeAdditionalFieldMerge(retained, discarded)[0].outcome).toBe(
      'UNCHANGED',
    );
  });

  it('ignores case and surrounding whitespace when comparing text values', () => {
    const retained = ticket({
      'ticket-additional-fields': [fieldValue('Note', 'Urgent')],
    });
    const discarded = ticket({
      'ticket-additional-fields': [fieldValue('Note', '  urgent ')],
    });

    expect(computeAdditionalFieldMerge(retained, discarded)[0].outcome).toBe(
      'UNCHANGED',
    );
  });

  it('matches field types case-insensitively on name', () => {
    const retained = ticket({
      'ticket-additional-fields': [fieldValue('ARTGID', '111')],
    });
    const discarded = ticket({
      'ticket-additional-fields': [fieldValue('artgid', '222')],
    });

    const entries = computeAdditionalFieldMerge(retained, discarded);
    expect(entries).toHaveLength(1);
    expect(entries[0].outcome).toBe('CONFLICT');
  });

  it('sorts entries by display name', () => {
    const discarded = ticket({
      'ticket-additional-fields': [
        fieldValue('Zebra', '1', AdditionalFieldTypeEnum.STRING, 1),
        fieldValue('Alpha', '2', AdditionalFieldTypeEnum.STRING, 2),
      ],
    });

    const entries = computeAdditionalFieldMerge(ticket({}), discarded);
    expect(entries.map(e => e.typeName)).toEqual(['Alpha', 'Zebra']);
  });
});

describe('defaultFieldChoices', () => {
  it('defaults every conflict to the retained ticket and ignores the rest', () => {
    const retained = ticket({
      'ticket-additional-fields': [
        fieldValue(
          'StartDate',
          '2024-01-01',
          AdditionalFieldTypeEnum.STRING,
          1,
        ),
      ],
    });
    const discarded = ticket({
      'ticket-additional-fields': [
        fieldValue(
          'StartDate',
          '2024-09-09',
          AdditionalFieldTypeEnum.STRING,
          1,
        ),
        fieldValue('ARTGID', '999', AdditionalFieldTypeEnum.STRING, 2),
      ],
    });

    const entries = computeAdditionalFieldMerge(retained, discarded);
    const choices = defaultFieldChoices(entries);

    expect(choices).toEqual({ StartDate: 'RETAINED' });
    expect(additionalFieldConflicts(entries)).toHaveLength(1);
  });
});

describe('buildMergeRequest', () => {
  const retained = ticket({
    id: 1,
    'ticket-additional-fields': [
      fieldValue('StartDate', '2024-01-01', AdditionalFieldTypeEnum.STRING, 55),
    ],
  });
  const discarded = ticket({
    id: 2,
    'ticket-additional-fields': [
      fieldValue('StartDate', '2024-09-09', AdditionalFieldTypeEnum.STRING, 55),
      fieldValue('ARTGID', '999', AdditionalFieldTypeEnum.STRING, 66),
    ],
  });
  const entries = computeAdditionalFieldMerge(retained, discarded);

  it('sends a choice only for the conflicting type', () => {
    const request = buildMergeRequest({
      retained,
      discarded,
      entries,
      choices: defaultFieldChoices(entries),
      transferAttachments: true,
    });

    expect(request.additionalFieldChoices).toEqual([
      { additionalFieldTypeId: 55, keep: 'RETAINED' },
    ]);
  });

  it('keys choices on the field type id, not the display name', () => {
    const request = buildMergeRequest({
      retained,
      discarded,
      entries,
      choices: { StartDate: 'DISCARDED' },
      transferAttachments: true,
    });

    expect(request.additionalFieldChoices[0]).toEqual({
      additionalFieldTypeId: 55,
      keep: 'DISCARDED',
    });
  });

  it('carries the ticket ids and the attachment decision through', () => {
    const request = buildMergeRequest({
      retained,
      discarded,
      entries,
      choices: {},
      transferAttachments: false,
    });

    expect(request.retainedTicketId).toBe(1);
    expect(request.discardedTicketId).toBe(2);
    expect(request.transferAttachments).toBe(false);
  });
});

describe('previewMergedLabels', () => {
  it('unions labels, marking the ones arriving from the discarded ticket', () => {
    const shared = { id: 1, name: 'S8' };
    const retained = ticket({ labels: [shared] } as Partial<Ticket>);
    const discarded = ticket({
      labels: [shared, { id: 2, name: 'Duplicate' }],
    } as Partial<Ticket>);

    const merged = previewMergedLabels(retained, discarded);
    expect(merged).toHaveLength(2);
    expect(merged.find(m => m.value.id === 1)?.isNew).toBe(false);
    expect(merged.find(m => m.value.id === 2)?.isNew).toBe(true);
  });
});

describe('previewMergedExternalRequestors', () => {
  it('adds a requestor only the discarded ticket names, keeping its request date', () => {
    // toTicketExternalRequestorDto drops dateRequested, so losing it here is an easy regression.
    const retained = ticket({ externalRequestors: [] });
    const discarded = ticket({
      externalRequestors: [
        { externalRequestorId: 1, name: 'TGA', dateRequested: '2024-03-01' },
      ],
    } as Partial<Ticket>);

    const merged = previewMergedExternalRequestors(retained, discarded);
    expect(merged).toHaveLength(1);
    expect(merged[0].value.dateRequested).toBe('2024-03-01');
    expect(merged[0].isNew).toBe(true);
  });

  it('keeps the earlier request date when both tickets name the same requestor', () => {
    const retained = ticket({
      externalRequestors: [
        { externalRequestorId: 1, name: 'TGA', dateRequested: '2024-06-01' },
      ],
    } as Partial<Ticket>);
    const discarded = ticket({
      externalRequestors: [
        { externalRequestorId: 1, name: 'TGA', dateRequested: '2024-01-15' },
      ],
    } as Partial<Ticket>);

    const merged = previewMergedExternalRequestors(retained, discarded);
    expect(merged).toHaveLength(1);
    expect(merged[0].value.dateRequested).toBe('2024-01-15');
  });

  it('does not let an unknown date displace a known one', () => {
    const retained = ticket({
      externalRequestors: [
        { externalRequestorId: 1, name: 'TGA', dateRequested: '2024-06-01' },
      ],
    } as Partial<Ticket>);
    const discarded = ticket({
      externalRequestors: [{ externalRequestorId: 1, name: 'TGA' }],
    } as Partial<Ticket>);

    expect(
      previewMergedExternalRequestors(retained, discarded)[0].value
        .dateRequested,
    ).toBe('2024-06-01');
  });
});

describe('findMergeBlockers', () => {
  it('finds nothing on a clean ticket', () => {
    expect(findMergeBlockers(ticket({}))).toEqual([]);
  });

  it('reports products, bulk actions and a task association together', () => {
    const discarded = ticket({
      products: [{ name: 'Panadol' }],
      bulkProductActions: [{ name: 'a bulk action' }],
      taskAssociation: { taskId: 'AU-1234' },
    } as Partial<Ticket>);

    const blockers = findMergeBlockers(discarded);
    expect(blockers.map(b => b.kind)).toEqual([
      'PRODUCTS',
      'BULK_PRODUCT_ACTIONS',
      'TASK_ASSOCIATION',
    ]);
  });

  it('names the offending records in the message', () => {
    const discarded = ticket({
      products: [{ name: 'Panadol' }],
    } as Partial<Ticket>);

    const message = describeMergeBlockers(
      findMergeBlockers(discarded),
      'AMT-000123',
    );
    expect(message).toContain('Panadol');
    expect(message).toContain('AMT-000123');
  });
});

describe('ticketsAreAssociated', () => {
  const a = ticket({ id: 1 });
  const b = ticket({ id: 2 });

  it('detects an association in the source direction', () => {
    const withSource = ticket({
      id: 1,
      ticketSourceAssociations: [
        { associationSource: { id: 1 }, associationTarget: { id: 2 } },
      ],
    } as Partial<Ticket>);

    expect(ticketsAreAssociated(withSource, b)).toBe(true);
  });

  it('detects an association in the target direction', () => {
    const withTarget = ticket({
      id: 1,
      ticketTargetAssociations: [
        { associationSource: { id: 2 }, associationTarget: { id: 1 } },
      ],
    } as Partial<Ticket>);

    expect(ticketsAreAssociated(withTarget, b)).toBe(true);
  });

  it('ignores an association with an unrelated ticket', () => {
    const withOther = ticket({
      id: 1,
      ticketSourceAssociations: [
        { associationSource: { id: 1 }, associationTarget: { id: 99 } },
      ],
    } as Partial<Ticket>);

    expect(ticketsAreAssociated(withOther, b)).toBe(false);
  });

  it('is false when either ticket is missing', () => {
    expect(ticketsAreAssociated(undefined, b)).toBe(false);
    expect(ticketsAreAssociated(a, undefined)).toBe(false);
  });
});
