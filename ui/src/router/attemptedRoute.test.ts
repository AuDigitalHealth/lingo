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

import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_ROUTE,
  postLoginRoute,
  rememberAttemptedRoute,
} from './attemptedRoute';

describe('attemptedRoute', () => {
  beforeEach(() => sessionStorage.clear());

  it('sends a user with no recorded page to the default route', () => {
    expect(postLoginRoute()).toBe(DEFAULT_ROUTE);
  });

  it('sends the user to the last page recorded', () => {
    rememberAttemptedRoute('/dashboard/tickets/backlog');
    rememberAttemptedRoute('/dashboard/settings/label');

    expect(postLoginRoute()).toBe('/dashboard/settings/label');
  });

  it('keeps the query string, which for some pages is the page', () => {
    // A Release Validation link names the build to open. Dropping the query sent every shared
    // link to that page's default build, because this is what the cold-load bounce replays.
    const link =
      '/dashboard/release-validation?runId=1794273699622&storageLocation=ncts-20261130-17317-rvf17341';
    rememberAttemptedRoute(link);

    expect(postLoginRoute()).toBe(link);
  });

  it('still works for a path with no query', () => {
    rememberAttemptedRoute('/dashboard/tickets/backlog');

    expect(postLoginRoute()).toBe('/dashboard/tickets/backlog');
  });
});
