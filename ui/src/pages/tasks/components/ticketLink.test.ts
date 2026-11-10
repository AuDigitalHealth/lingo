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
import { buildTicketLink } from './ticketLink';

describe('buildTicketLink', () => {
  describe('on a page that can show a ticket in place', () => {
    it.each([
      ['/dashboard/tasks', '/dashboard/tasks/individual/AMT-000001'],
      ['/dashboard/tasks/all', '/dashboard/tasks/all/individual/AMT-000001'],
      [
        '/dashboard/tasks/needReview',
        '/dashboard/tasks/needReview/individual/AMT-000001',
      ],
      [
        '/dashboard/tasks/edit/AUAMT-388',
        '/dashboard/tasks/edit/AUAMT-388/individual/AMT-000001',
      ],
    ])('keeps the author on %s', (pathname, expected) => {
      expect(buildTicketLink(pathname, 'AMT-000001', true)).toBe(expected);
    });

    it('never links to the backlog, which is the bug being fixed', () => {
      expect(
        buildTicketLink('/dashboard/tasks', 'AMT-000001', true),
      ).not.toContain('backlog');
    });

    it('replaces an open drawer rather than nesting another onto the path', () => {
      expect(
        buildTicketLink(
          '/dashboard/tasks/all/individual/AMT-000001',
          'AMT-000002',
          true,
        ),
      ).toBe('/dashboard/tasks/all/individual/AMT-000002');
    });

    it('leaves an /individual/ segment alone when it is not the last one', () => {
      // Only a trailing drawer segment is a drawer; one in the middle belongs to the page.
      expect(
        buildTicketLink(
          '/dashboard/tasks/individual/AMT-000001/something',
          'AMT-000002',
          true,
        ),
      ).toBe(
        '/dashboard/tasks/individual/AMT-000001/something/individual/AMT-000002',
      );
    });
  });

  describe('on a page that cannot', () => {
    it('falls back to the backlog, the only place those tickets can be shown', () => {
      // The ECL refset task lists sit under /dashboard/snodine and host no drawer route, so a
      // relative link would navigate to a path that matches nothing.
      expect(buildTicketLink('/dashboard/snodine', 'AMT-000001', false)).toBe(
        '/dashboard/tickets/backlog/individual/AMT-000001',
      );
    });

    it('ignores the current page entirely', () => {
      expect(buildTicketLink('/anywhere/at/all', 'AMT-000009', false)).toBe(
        '/dashboard/tickets/backlog/individual/AMT-000009',
      );
    });
  });
});
