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

import { matchRoutes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

/**
 * Route ranking for the tasks area.
 *
 * Opening a ticket in a drawer over a task list (#2070) needs `/individual/:ticketNumber` to
 * resolve on those pages. The first attempt added a `/*` to the three existing task-list routes,
 * which changed how they ranked against each other and stopped My Tasks loading. They are now
 * left alone and the drawer paths are separate sibling routes, so the existing paths cannot
 * resolve anywhere new.
 *
 * These patterns mirror the `/dashboard/tasks` block of `router/index.tsx`; importing the real
 * router is not an option in a unit test, as it pulls in every page in the app. Keep the two in
 * step - if a path is added or changed there, change it here.
 */
const TASK_ROUTES = [
  {
    path: '/dashboard/tasks',
    id: 'tasksRoot',
    children: [
      { path: '/dashboard/tasks', id: 'myTasks' },
      { path: '/dashboard/tasks/all', id: 'allTasks' },
      { path: '/dashboard/tasks/needReview', id: 'needReview' },
      {
        path: '/dashboard/tasks/individual/:ticketNumber',
        id: 'myTasksDrawer',
      },
      {
        path: '/dashboard/tasks/all/individual/:ticketNumber',
        id: 'allTasksDrawer',
      },
      {
        path: '/dashboard/tasks/needReview/individual/:ticketNumber',
        id: 'needReviewDrawer',
      },
      { path: '/dashboard/tasks/edit/:branchKey/*', id: 'taskEdit' },
    ],
  },
];

const resolve = (pathname: string): string | undefined => {
  const matches = matchRoutes(TASK_ROUTES, pathname);
  return matches?.[matches.length - 1]?.route.id;
};

describe('tasks route ranking', () => {
  describe('the pages that already existed still resolve where they did', () => {
    it.each([
      ['/dashboard/tasks', 'myTasks'],
      ['/dashboard/tasks/all', 'allTasks'],
      ['/dashboard/tasks/needReview', 'needReview'],
      ['/dashboard/tasks/edit/AUAMT-388', 'taskEdit'],
      ['/dashboard/tasks/edit/AUAMT-388/ticket/AMT-000001', 'taskEdit'],
      ['/dashboard/tasks/edit/AUAMT-388/individual/AMT-000001', 'taskEdit'],
    ])('%s -> %s', (pathname, expected) => {
      expect(resolve(pathname)).toBe(expected);
    });
  });

  describe('a drawer path resolves to the page it belongs to', () => {
    it.each([
      ['/dashboard/tasks/individual/AMT-000001', 'myTasksDrawer'],
      ['/dashboard/tasks/all/individual/AMT-000001', 'allTasksDrawer'],
      ['/dashboard/tasks/needReview/individual/AMT-000001', 'needReviewDrawer'],
    ])('%s -> %s', (pathname, expected) => {
      expect(resolve(pathname)).toBe(expected);
    });

    it('carries the ticket number through as a param, which is how the drawer finds it', () => {
      const matches = matchRoutes(
        TASK_ROUTES,
        '/dashboard/tasks/all/individual/AMT-000001',
      );
      expect(matches?.[matches.length - 1]?.params.ticketNumber).toBe(
        'AMT-000001',
      );
    });
  });

  it('does not let a drawer route swallow the task edit page', () => {
    // taskEdit is the only splat in this block; a ticket opened on the task edit page is handled
    // by a nested <Routes> inside TaskEditLayout, not by a route here.
    expect(
      resolve('/dashboard/tasks/edit/AUAMT-388/individual/AMT-000001'),
    ).toBe('taskEdit');
  });
});
