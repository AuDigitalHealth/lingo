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
import { evaluatePromotion } from './useCanPromoteTask';
import { Task, TaskStatus } from '../../../types/task';
import { Activity, ConceptReview } from '../../../types/ConceptReview';

const HEAD = Date.parse('2026-09-10T00:00:00Z');

// Field names as /api/tasks sends them (api/.../util/Task.java).
const task = (overrides: Record<string, unknown> = {}) =>
  ({
    key: 'AUAMT-1',
    branchPath: 'MAIN/SNOMEDCT-AU/AUAMT/AUAMT-1',
    branchState: 'FORWARD',
    status: TaskStatus.ReviewCompleted,
    branchHeadTimestamp: HEAD,
    feedbackMessagesStatus: 'read',
    latestClassificationJson: {
      status: 'COMPLETED',
      creationDate: '2026-09-11T00:00:00Z',
      equivalentConceptsFound: false,
      inferredRelationshipChangesFound: false,
    },
    ...overrides,
  }) as unknown as Task;

const evaluate = (
  t: Task | null,
  extra: {
    conceptReviews?: ConceptReview[];
    activities?: Activity[];
    hasUnsavedConcepts?: boolean;
    deletedCrsConceptFound?: boolean;
  } = {},
) =>
  evaluatePromotion({
    task: t,
    conceptReviews: extra.conceptReviews,
    activities: extra.activities,
    hasUnsavedConcepts: extra.hasUnsavedConcepts ?? false,
    deletedCrsConceptFound: extra.deletedCrsConceptFound ?? false,
  });

const titles = (flags: { checkTitle: string }[]) =>
  flags.map(f => f.checkTitle);

describe('evaluatePromotion', () => {
  it('cannot promote without a task', () => {
    expect(evaluate(null)).toEqual({
      promotable: false,
      warnings: [],
      blockingIssues: [],
    });
  });

  it('promotes a reviewed, classified task that is ahead of the project', () => {
    const result = evaluate(task());

    expect(result.promotable).toBe(true);
    expect(titles(result.blockingIssues)).toEqual([]);
  });

  it('reports only the missing branch, as a fatal blocker', () => {
    const result = evaluate(task({ branchPath: undefined }));

    expect(result.promotable).toBe(false);
    expect(titles(result.blockingIssues)).toEqual(['Branch Not Provided']);
    expect(result.warnings).toEqual([]);
  });

  it.each(['BEHIND', 'DIVERGED', 'STALE'])(
    'blocks a task whose branch is %s',
    branchState => {
      expect(titles(evaluate(task({ branchState })).blockingIssues)).toContain(
        'Task and Project Diverged',
      );
    },
  );

  it('blocks a task with nothing to promote', () => {
    expect(
      titles(evaluate(task({ branchState: 'UP_TO_DATE' })).blockingIssues),
    ).toEqual(['No Changes To Promote']);
  });

  it('blocks unsaved concepts', () => {
    expect(
      titles(evaluate(task(), { hasUnsavedConcepts: true }).blockingIssues),
    ).toEqual(['Unsaved concepts found']);
  });

  it('blocks equivalent concepts', () => {
    const result = evaluate(
      task({
        latestClassificationJson: {
          status: 'COMPLETED',
          creationDate: '2026-09-11T00:00:00Z',
          equivalentConceptsFound: true,
        },
      }),
    );

    expect(titles(result.blockingIssues)).toEqual(['Equivalencies Found']);
  });

  it('blocks unapproved concepts while the task is in review', () => {
    const result = evaluate(task({ status: TaskStatus.InReview }), {
      conceptReviews: [
        { approved: true },
        { approved: false },
      ] as ConceptReview[],
    });

    expect(titles(result.blockingIssues)).toEqual(['Concepts Not Approved']);
    expect(titles(result.warnings)).toContain('Task is still in review');
  });

  it('only warns about a task with no review and no feedback', () => {
    const result = evaluate(
      task({ status: TaskStatus.InProgress, feedbackMessagesStatus: 'none' }),
    );

    expect(result.promotable).toBe(true);
    expect(titles(result.warnings)).toContain('No review completed');
  });

  it('does not warn about the review when the task has had feedback', () => {
    const result = evaluate(
      task({ status: TaskStatus.InProgress, feedbackMessagesStatus: 'read' }),
    );

    expect(titles(result.warnings)).not.toContain('No review completed');
  });

  it('treats a classification run after the last change as current', () => {
    expect(titles(evaluate(task()).warnings)).toContain(
      'Classification Current',
    );
  });

  it('warns when changes were made after the classification ran', () => {
    const result = evaluate(
      task({ branchHeadTimestamp: Date.parse('2026-09-12T00:00:00Z') }),
    );

    expect(titles(result.warnings)).toContain('Classification Not Current');
  });

  it('warns when no classification has run', () => {
    expect(
      titles(evaluate(task({ latestClassificationJson: undefined })).warnings),
    ).toContain('Classification Not Run');
  });

  describe('a saved classification', () => {
    const saved = (completionDate?: string) =>
      task({
        latestClassificationJson: {
          status: 'SAVED',
          creationDate: '2026-09-11T00:00:00Z',
          completionDate,
        },
      });
    const activity = (commitDate: string, activityType: string) =>
      ({ commitDate, activityType }) as Activity;

    it('is current when it was the last change', () => {
      const result = evaluate(saved('2026-09-11T01:00:00Z'), {
        activities: [
          activity('2026-09-10T00:00:00Z', 'CONTENT_CHANGE'),
          activity('2026-09-11T01:00:00Z', 'CLASSIFICATION_SAVE'),
        ],
      });

      expect(titles(result.warnings)).toContain('Classification Current');
    });

    it('is not current when content changed after it', () => {
      const result = evaluate(saved('2026-09-11T01:00:00Z'), {
        activities: [
          activity('2026-09-11T01:00:00Z', 'CLASSIFICATION_SAVE'),
          activity('2026-09-12T00:00:00Z', 'CONTENT_CHANGE'),
        ],
      });

      expect(titles(result.warnings)).toContain('Classification Not Current');
    });

    it('does not depend on the order the activities arrive in', () => {
      const result = evaluate(saved('2026-09-11T01:00:00Z'), {
        activities: [
          activity('2026-09-11T01:00:00Z', 'CLASSIFICATION_SAVE'),
          activity('2026-09-10T00:00:00Z', 'CONTENT_CHANGE'),
        ],
      });

      expect(titles(result.warnings)).toContain('Classification Current');
    });

    it('may not be current when it has no completion date', () => {
      expect(titles(evaluate(saved()).warnings)).toContain(
        'Classification May Not Be Current',
      );
    });
  });
});
