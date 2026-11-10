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
import dayjs from 'dayjs';
import { Iteration, PriorityBucket } from '../../../types/tickets/ticket';
import { calculateDueDate, derivesNoDueDate, slaLabel } from './priorityUtils';

const release = (
  name: string,
  startDate: string,
  endDate: string,
): Iteration => ({
  name,
  startDate,
  endDate,
  active: true,
  completed: false,
});

// The releases from testing on issue #1949.
const NOVEMBER = release('November 2026', '2026-10-19', '2026-11-17');
const DECEMBER = release('December 2026', '2026-11-18', '2026-12-17');
const JANUARY = release('January 2027', '2026-12-18', '2027-01-17');

// Priority 2 as V1_46 seeds it.
const PRIORITY_2 = {
  name: '2',
  description: '',
  orderIndex: 1,
  dueDateRule: 'RELEASE_END',
  releasesAfter: 1,
  slaOffset: 60,
  slaOffsetUnit: 'DAYS',
  slaRounding: 'NONE',
} as PriorityBucket;

const PRIORITY_1 = {
  ...PRIORITY_2,
  name: '1',
  releasesAfter: 0,
  slaOffset: 1,
  slaOffsetUnit: 'MONTHS',
  slaRounding: 'END_OF_MONTH',
} as PriorityBucket;

const due = (
  requested: string,
  priority: PriorityBucket,
  iterations: Iteration[],
) =>
  calculateDueDate(dayjs(requested), priority, iterations)?.format(
    'YYYY-MM-DD',
  );

describe('calculateDueDate with the release rule', () => {
  it.each(['2026-10-30', '2026-11-01'])(
    'gives a request on %s the end of the following release',
    requested => {
      expect(due(requested, PRIORITY_2, [DECEMBER, NOVEMBER])).toBe(
        '2026-12-17',
      );
    },
  );

  it('does not count a release nested inside the current one as next', () => {
    const hotfix = release('Hotfix', '2026-11-02', '2026-11-09');
    expect(due('2026-10-30', PRIORITY_2, [NOVEMBER, hotfix, DECEMBER])).toBe(
      '2026-12-17',
    );
  });

  it('falls back to the offset when no later release is set up', () => {
    expect(due('2026-12-01', PRIORITY_2, [DECEMBER])).toBe('2027-01-30');
  });

  it('falls back to the offset outside every release', () => {
    expect(due('2026-10-30', PRIORITY_2, [])).toBe('2026-12-29');
  });

  it('counts two releases on', () => {
    const priority = { ...PRIORITY_2, releasesAfter: 2 };
    expect(due('2026-10-30', priority, [NOVEMBER, DECEMBER, JANUARY])).toBe(
      '2027-01-17',
    );
  });

  it('falls back to the offset when it counts past the last release', () => {
    const priority = { ...PRIORITY_2, releasesAfter: 2 };
    expect(due('2026-10-30', priority, [NOVEMBER, DECEMBER])).toBe(
      '2026-12-29',
    );
  });

  it('reads a missing count as the release the request landed in', () => {
    const priority = { ...PRIORITY_2, releasesAfter: undefined };
    expect(due('2026-10-30', priority, [NOVEMBER, DECEMBER])).toBe(
      '2026-11-17',
    );
  });

  it('keeps a count of 0 on the release the request landed in', () => {
    expect(due('2026-10-30', PRIORITY_1, [NOVEMBER, DECEMBER])).toBe(
      '2026-11-17',
    );
  });
});

describe('labels for the release rule', () => {
  it.each([
    [0, 'Release end, else 60 days'],
    [1, 'Next release end, else 60 days'],
    [3, 'Release end + 3, else 60 days'],
  ])('names a count of %i and the fallback', (releasesAfter, label) => {
    expect(slaLabel({ ...PRIORITY_2, releasesAfter })).toBe(label);
  });

  it('still derives a due date with no offset', () => {
    expect(derivesNoDueDate({ ...PRIORITY_2, slaOffset: undefined })).toBe(
      false,
    );
  });
});
