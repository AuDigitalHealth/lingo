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
import { conceptBrowserUrl } from './conceptBrowserUrl';

const base = 'https://uat-snowstorm.ihtsdotools.org';

/** The query the browser was given, so a test says which parameter it means. */
const paramsOf = (url: string) =>
  Object.fromEntries(new URL(url).searchParams.entries());

describe('conceptBrowserUrl', () => {
  it('sends a project branch as the edition, with no release', () => {
    // The first three segments are the edition, so an AUAMT project branch is the edition whole.
    const params = paramsOf(
      conceptBrowserUrl(base, 'MAIN/SNOMEDCT-AU/AUAMT', '609285001'),
    );

    expect(params.conceptId1).toBe('609285001');
    expect(params.edition).toBe('MAIN/SNOMEDCT-AU/AUAMT');
    expect(params.release).toBe('');
  });

  it('sends a task branch as its project, with the task as the release', () => {
    const params = paramsOf(
      conceptBrowserUrl(base, 'MAIN/SNOMEDCT-AU/AUAMT/AUAMT-388', '609285001'),
    );

    expect(params.edition).toBe('MAIN/SNOMEDCT-AU/AUAMT');
    expect(params.release).toBe('AUAMT-388');
  });

  it('copes with a branch shorter than three segments', () => {
    const params = paramsOf(conceptBrowserUrl(base, 'MAIN', '609285001'));

    expect(params.edition).toBe('MAIN');
    expect(params.release).toBe('');
  });

  it('opens on the full perspective so the concept is readable on arrival', () => {
    expect(paramsOf(conceptBrowserUrl(base, 'MAIN', '1')).perspective).toBe(
      'full',
    );
  });

  it('builds against whichever server the deployment uses', () => {
    const url = conceptBrowserUrl('https://snowstorm.example.org', 'MAIN', '1');

    expect(url.startsWith('https://snowstorm.example.org/browser/')).toBe(true);
  });
});
