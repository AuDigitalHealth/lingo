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

import {
  AdditionalFieldValue,
  LabelType,
  Ticket,
  TicketExternalRequestorDto,
  TicketMergeAdditionalFieldChoice,
  TicketMergeFieldSource,
  TicketMergeRequest,
} from '../../../../../types/tickets/ticket';
import { additionalFieldValuesMatch } from '../../../../../utils/helpers/tickets/additionalFieldUtils';

/**
 * Pure merge logic, deliberately free of React and react-query.
 *
 * The repo has no MSW and no react-query test wrapper, so anything that lives inside the modal is
 * effectively only testable end to end. Keeping the decisions here means they can be unit tested
 * directly, and the modal is left doing nothing but rendering them.
 *
 * The backend is authoritative for everything below - these functions drive the preview and build
 * the request, they do not perform the merge.
 */

export interface MergeDirection {
  retained: Ticket;
  discarded: Ticket;
}

export type AdditionalFieldMergeOutcome =
  | 'UNCHANGED'
  | 'CARRIED_ACROSS'
  | 'CONFLICT';

export interface AdditionalFieldMergeEntry {
  /** AdditionalFieldType.name - the identifier, used as the map key. */
  typeName: string;
  /** AdditionalFieldType.id - what the backend keys choices on. */
  typeId: number;
  /** AdditionalFieldType.displayName - what to render. */
  displayName: string;
  retainedValue?: AdditionalFieldValue;
  discardedValue?: AdditionalFieldValue;
  outcome: AdditionalFieldMergeOutcome;
}

export interface MergedChip<T> {
  value: T;
  /** True when this arrived from the discarded ticket, so the preview can mark it as new. */
  isNew: boolean;
}

export type MergeBlockerKind =
  | 'PRODUCTS'
  | 'BULK_PRODUCT_ACTIONS'
  | 'TASK_ASSOCIATION';

export interface MergeBlocker {
  kind: MergeBlockerKind;
  names: string[];
}

const CLOSED = 'closed';

export function isClosed(ticket: Ticket | undefined): boolean {
  return ticket?.state?.label?.toLowerCase().trim() === CLOSED;
}

/**
 * The newer ticket is folded into the older one, which is what an author almost always wants: the
 * original request is the one other records already point at.
 *
 * A closed ticket can be discarded but never retained - merging into it would reopen signed-off
 * work - so a closed ticket is forced to the discarded side regardless of age. Ties, and tickets
 * with no creation date, fall back to the lower id so the default is always deterministic.
 */
export function defaultMergeDirection(a: Ticket, b: Ticket): MergeDirection {
  if (isClosed(a) && !isClosed(b)) {
    return { retained: b, discarded: a };
  }
  if (isClosed(b) && !isClosed(a)) {
    return { retained: a, discarded: b };
  }

  const aCreated = Date.parse(a.created ?? '');
  const bCreated = Date.parse(b.created ?? '');

  if (
    !Number.isNaN(aCreated) &&
    !Number.isNaN(bCreated) &&
    aCreated !== bCreated
  ) {
    return aCreated < bCreated
      ? { retained: a, discarded: b }
      : { retained: b, discarded: a };
  }

  return a.id <= b.id
    ? { retained: a, discarded: b }
    : { retained: b, discarded: a };
}

/** Resolves the direction the user picked, given which ticket they chose to retain. */
export function directionFor(
  a: Ticket,
  b: Ticket,
  retainedId: number,
): MergeDirection {
  return a.id === retainedId
    ? { retained: a, discarded: b }
    : { retained: b, discarded: a };
}

/** Whether the user is allowed to retain this ticket. */
export function canRetain(ticket: Ticket | undefined): boolean {
  return ticket !== undefined && !isClosed(ticket);
}

/**
 * One entry per additional field type either ticket holds a value for, sorted by display name.
 *
 * Keyed on `additionalFieldType.name` rather than the value id, because the two tickets' values for
 * one type are different rows with different ids. Matching is case-insensitive, as
 * MapAdditionalFieldValueToType already does elsewhere.
 */
export function computeAdditionalFieldMerge(
  retained: Ticket | undefined,
  discarded: Ticket | undefined,
): AdditionalFieldMergeEntry[] {
  const byName = new Map<string, AdditionalFieldMergeEntry>();

  const put = (value: AdditionalFieldValue, side: 'retained' | 'discarded') => {
    const key = value.additionalFieldType.name.toLowerCase();
    const existing = byName.get(key);
    const entry: AdditionalFieldMergeEntry = existing ?? {
      typeName: value.additionalFieldType.name,
      typeId: value.additionalFieldType.id,
      displayName:
        value.additionalFieldType.displayName ?? value.additionalFieldType.name,
      outcome: 'UNCHANGED',
    };
    if (side === 'retained') {
      entry.retainedValue = value;
    } else {
      entry.discardedValue = value;
    }
    byName.set(key, entry);
  };

  retained?.['ticket-additional-fields']?.forEach(v => put(v, 'retained'));
  discarded?.['ticket-additional-fields']?.forEach(v => put(v, 'discarded'));

  const entries = [...byName.values()];
  entries.forEach(entry => {
    if (entry.discardedValue === undefined) {
      // Only the retained ticket holds it, so the merge leaves it alone.
      entry.outcome = 'UNCHANGED';
    } else if (entry.retainedValue === undefined) {
      entry.outcome = 'CARRIED_ACROSS';
    } else if (
      additionalFieldValuesMatch(entry.retainedValue, entry.discardedValue)
    ) {
      // Both hold the same thing - there is nothing for the user to decide.
      entry.outcome = 'UNCHANGED';
    } else {
      entry.outcome = 'CONFLICT';
    }
  });

  return entries.sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export function additionalFieldConflicts(
  entries: AdditionalFieldMergeEntry[],
): AdditionalFieldMergeEntry[] {
  return entries.filter(entry => entry.outcome === 'CONFLICT');
}

/** Every conflict starts on the retained ticket's value. */
export function defaultFieldChoices(
  entries: AdditionalFieldMergeEntry[],
): Record<string, TicketMergeFieldSource> {
  const choices: Record<string, TicketMergeFieldSource> = {};
  additionalFieldConflicts(entries).forEach(entry => {
    choices[entry.typeName] = 'RETAINED';
  });
  return choices;
}

/** The labels the retained ticket ends up with, marking the ones that arrived in the merge. */
export function previewMergedLabels(
  retained: Ticket | undefined,
  discarded: Ticket | undefined,
): MergedChip<LabelType>[] {
  const seen = new Set<number>();
  const merged: MergedChip<LabelType>[] = [];

  (retained?.labels ?? []).forEach(label => {
    seen.add(label.id);
    merged.push({ value: label, isNew: false });
  });
  (discarded?.labels ?? []).forEach(label => {
    if (!seen.has(label.id)) {
      seen.add(label.id);
      merged.push({ value: label, isNew: true });
    }
  });

  return merged;
}

/**
 * The external requestors the retained ticket ends up with.
 *
 * Where both tickets name the same requestor the earlier request date wins, matching the backend.
 * A missing date never displaces a known one: absent means unrecorded, not earliest.
 */
export function previewMergedExternalRequestors(
  retained: Ticket | undefined,
  discarded: Ticket | undefined,
): MergedChip<TicketExternalRequestorDto>[] {
  const byRequestor = new Map<number, MergedChip<TicketExternalRequestorDto>>();

  (retained?.externalRequestors ?? []).forEach(requestor => {
    byRequestor.set(requestor.externalRequestorId, {
      value: requestor,
      isNew: false,
    });
  });

  (discarded?.externalRequestors ?? []).forEach(requestor => {
    const existing = byRequestor.get(requestor.externalRequestorId);
    if (existing === undefined) {
      byRequestor.set(requestor.externalRequestorId, {
        value: requestor,
        isNew: true,
      });
      return;
    }
    if (isEarlier(requestor.dateRequested, existing.value.dateRequested)) {
      byRequestor.set(requestor.externalRequestorId, {
        value: { ...existing.value, dateRequested: requestor.dateRequested },
        isNew: false,
      });
    }
  });

  return [...byRequestor.values()].sort((a, b) =>
    a.value.name.localeCompare(b.value.name),
  );
}

function isEarlier(
  candidate: string | undefined,
  current: string | undefined,
): boolean {
  if (candidate === undefined) {
    return false;
  }
  if (current === undefined) {
    return true;
  }
  const candidateTime = Date.parse(candidate);
  const currentTime = Date.parse(current);
  if (Number.isNaN(candidateTime) || Number.isNaN(currentTime)) {
    return false;
  }
  return candidateTime < currentTime;
}

/**
 * Work on the discarded ticket that a merge would destroy, so the dialog can say what is in the
 * way before the user commits. The backend enforces this; here it only explains it, and flipping
 * the direction is usually the fix.
 */
export function findMergeBlockers(
  discarded: Ticket | undefined,
): MergeBlocker[] {
  const blockers: MergeBlocker[] = [];

  const productNames = (discarded?.products ?? []).map(p => p.name);
  if (productNames.length > 0) {
    blockers.push({ kind: 'PRODUCTS', names: productNames });
  }

  const bulkActionNames = (discarded?.bulkProductActions ?? []).map(
    a => a.name,
  );
  if (bulkActionNames.length > 0) {
    blockers.push({ kind: 'BULK_PRODUCT_ACTIONS', names: bulkActionNames });
  }

  if (discarded?.taskAssociation) {
    blockers.push({
      kind: 'TASK_ASSOCIATION',
      names: [discarded.taskAssociation.taskId],
    });
  }

  return blockers;
}

export function describeMergeBlockers(
  blockers: MergeBlocker[],
  discardedTicketNumber: string,
): string {
  if (blockers.length === 0) {
    return '';
  }
  const parts = blockers.map(blocker => {
    switch (blocker.kind) {
      case 'PRODUCTS':
        return `${blocker.names.length} product(s) (${blocker.names.join(', ')})`;
      case 'BULK_PRODUCT_ACTIONS':
        return `${blocker.names.length} bulk product action(s) (${blocker.names.join(', ')})`;
      case 'TASK_ASSOCIATION':
      default:
        return `authoring task ${blocker.names.join(', ')}`;
    }
  });
  return `${discardedTicketNumber} cannot be discarded: it has ${parts.join(', and ')}. Remove them, or merge in the other direction.`;
}

/** Whether the two tickets already reference each other, in either direction. */
export function ticketsAreAssociated(
  a: Ticket | undefined,
  b: Ticket | undefined,
): boolean {
  if (a === undefined || b === undefined) {
    return false;
  }
  const associations = [
    ...(a.ticketSourceAssociations ?? []),
    ...(a.ticketTargetAssociations ?? []),
  ];
  return associations.some(
    association =>
      association.associationSource?.id === b.id ||
      association.associationTarget?.id === b.id,
  );
}

/**
 * Builds the request body.
 *
 * Only conflicts produce a choice. A value only one ticket holds carries across on its own, and
 * sending a choice for it would invite the backend to treat a settled case as a decision.
 */
export function buildMergeRequest(args: {
  retained: Ticket;
  discarded: Ticket;
  entries: AdditionalFieldMergeEntry[];
  choices: Record<string, TicketMergeFieldSource>;
  transferAttachments: boolean;
}): TicketMergeRequest {
  const additionalFieldChoices: TicketMergeAdditionalFieldChoice[] =
    additionalFieldConflicts(args.entries).map(entry => ({
      additionalFieldTypeId: entry.typeId,
      keep: args.choices[entry.typeName] ?? 'RETAINED',
    }));

  return {
    retainedTicketId: args.retained.id,
    discardedTicketId: args.discarded.id,
    transferAttachments: args.transferAttachments,
    additionalFieldChoices,
  };
}
