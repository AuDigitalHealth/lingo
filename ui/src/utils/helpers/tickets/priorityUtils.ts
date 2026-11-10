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

import { Dayjs } from 'dayjs';
import dayjs from 'dayjs';

import {
  Iteration,
  PriorityBucket,
  TicketDto,
} from '../../../types/tickets/ticket';

export function mapToPriorityOptions(buckets: PriorityBucket[]) {
  const priortyList = buckets.map(iteration => {
    return { value: iteration.name, label: iteration.name };
  });
  return priortyList;
}

export function sortTicketsByPriority(tickets: TicketDto[]) {
  tickets?.sort((ticketA, ticketB) => {
    const aVal = ticketA.priorityBucket
      ? ticketA.priorityBucket.orderIndex
      : -1;
    const bVal = ticketB.priorityBucket
      ? ticketB.priorityBucket.orderIndex
      : -1;
    return aVal - bVal;
  });
  return tickets;
}

// The offset as a phrase, or null when the priority has none. Lower case throughout so it reads
// as the tail of "Release end, else ...", and is capitalised by the caller when it stands alone.
export function offsetPhrase(priorityBucket: PriorityBucket) {
  const offset = priorityBucket.slaOffset;
  if (offset === undefined || offset === null) {
    return null;
  }
  const unit = priorityBucket.slaOffsetUnit ?? 'DAYS';
  const rounding = priorityBucket.slaRounding ?? 'NONE';

  // Whole months snapped to the end of the month are the two rules people actually name, so spell
  // them out rather than showing the literal "1 month, end of month".
  if (unit === 'MONTHS' && rounding === 'END_OF_MONTH') {
    if (offset === 0) return 'end of request month';
    if (offset === 1) return 'end of next month';
    return `end of month + ${offset}`;
  }

  const noun = unit.toLowerCase();
  const counted = `${offset} ${offset === 1 ? noun.slice(0, -1) : noun}`;
  return rounding === 'END_OF_MONTH' ? `${counted}, end of month` : counted;
}

export function slaLabel(priorityBucket: PriorityBucket) {
  const phrase = offsetPhrase(priorityBucket);

  if (followsTheRelease(priorityBucket)) {
    const release = releasePhrase(releasesAfter(priorityBucket));
    return phrase ? `${release}, else ${phrase}` : release;
  }
  if (phrase === null) {
    return 'No due date';
  }
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

// Named the same way as the month rules above: the two common counts in words, the rest as "+ N".
function releasePhrase(count: number) {
  if (count === 0) return 'Release end';
  if (count === 1) return 'Next release end';
  return `Release end + ${count}`;
}

function followsTheRelease(priorityBucket: PriorityBucket) {
  return priorityBucket.dueDateRule === 'RELEASE_END';
}

// Read the way the backend reads it: missing is 0, and a negative count cannot be stored.
function releasesAfter(priorityBucket: PriorityBucket) {
  return Math.max(0, priorityBucket.releasesAfter ?? 0);
}

// A priority derives nothing only when it has no offset and does not follow the release calendar.
export function derivesNoDueDate(priorityBucket: PriorityBucket) {
  return (
    !followsTheRelease(priorityBucket) &&
    (priorityBucket.slaOffset === undefined ||
      priorityBucket.slaOffset === null)
  );
}

/**
 * The release whose window covers the given day, or undefined when the calendar cannot answer --
 * no release configured with both endpoints, or the day falling in the gap between two of them.
 *
 * Mirrors `IterationRepository.findCoveringDay`, including its tie-break: where windows overlap,
 * the soonest-ending release wins, so the preview and the backend agree on which one applies.
 */
function releaseCovering(day: Dayjs, iterations: Iteration[]) {
  return soonestEnding(
    configuredReleases(iterations).filter(
      iteration =>
        !day.isBefore(dayjs(iteration.startDate), 'day') &&
        !day.isAfter(dayjs(iteration.endDate), 'day'),
    ),
  );
}

/**
 * The release `count` releases on from the given one -- 0 is the release itself, 1 the one after
 * it -- or undefined when not enough later releases have been set up.
 *
 * Mirrors `IterationRepository.findAfter`: a later release both starts and ends after this one,
 * so a release nested inside it does not count.
 */
function releaseCountedOn(
  release: Iteration,
  count: number,
  iterations: Iteration[],
) {
  if (count === 0) {
    return release;
  }
  return bySoonestEnding(
    configuredReleases(iterations).filter(
      iteration =>
        dayjs(iteration.startDate).isAfter(dayjs(release.startDate)) &&
        dayjs(iteration.endDate).isAfter(dayjs(release.endDate)),
    ),
  )[count - 1];
}

// A release missing either endpoint is not a configured release.
function configuredReleases(iterations: Iteration[]) {
  return iterations.filter(
    iteration =>
      iteration.startDate !== undefined &&
      iteration.startDate !== null &&
      iteration.endDate !== undefined &&
      iteration.endDate !== null,
  );
}

function bySoonestEnding(iterations: Iteration[]) {
  return [...iterations].sort(
    (a, b) =>
      dayjs(a.endDate).valueOf() - dayjs(b.endDate).valueOf() ||
      a.name.localeCompare(b.name),
  );
}

function soonestEnding(iterations: Iteration[]) {
  return bySoonestEnding(iterations)[0];
}

/**
 * What due date the backend would derive for a request made on `requestDate` under this priority.
 *
 * A preview of `TicketDueDateService`, kept in step with it by construction: the same rule order,
 * the same add-then-round, and the same fall-through from a release window that does not match to
 * the priority's offset. It shows the author the date they are about to submit; submitting a blank
 * due date still lets the backend derive its own, which is what makes the two agreeing worthwhile
 * rather than load-bearing.
 *
 * Returns null when there is nothing to derive -- no request date, no priority, or a priority that
 * neither follows the release calendar nor carries an offset.
 */
export function calculateDueDate(
  requestDate: Dayjs | null,
  priorityBucket: PriorityBucket | undefined,
  iterations: Iteration[],
): Dayjs | null {
  if (!requestDate || !priorityBucket) {
    return null;
  }

  if (followsTheRelease(priorityBucket)) {
    const current = releaseCovering(requestDate, iterations);
    const target =
      current &&
      releaseCountedOn(current, releasesAfter(priorityBucket), iterations);
    if (target?.endDate) {
      return dayjs(target.endDate).startOf('day');
    }
  }

  const offset = priorityBucket.slaOffset;
  if (offset === undefined || offset === null) {
    return null;
  }

  // Add then round, not the other way about -- rounding first would be a different rule for the
  // day and week units.
  const unit = priorityBucket.slaOffsetUnit ?? 'DAYS';
  const shifted =
    unit === 'MONTHS'
      ? requestDate.add(offset, 'month')
      : unit === 'WEEKS'
        ? requestDate.add(offset, 'week')
        : requestDate.add(offset, 'day');

  return priorityBucket.slaRounding === 'END_OF_MONTH'
    ? shifted.endOf('month').startOf('day')
    : shifted.startOf('day');
}
