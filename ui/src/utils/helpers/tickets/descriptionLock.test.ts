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
import { isDescriptionLockedForUser } from './descriptionLock';

const INTERNAL = ['snomio-sergio', 'snomio-author'];

describe('isDescriptionLockedForUser', () => {
  it('leaves a ticket a person created editable by anyone', () => {
    expect(isDescriptionLockedForUser('cgillespie', INTERNAL, 'sjose')).toBe(
      false,
    );
    expect(
      isDescriptionLockedForUser('cgillespie', INTERNAL, 'snomio-author'),
    ).toBe(false);
  });

  it('locks a ticket an internal account created against a person', () => {
    expect(
      isDescriptionLockedForUser('snomio-author', INTERNAL, 'cgillespie'),
    ).toBe(true);
  });

  it('lets the internal account that created a ticket edit it', () => {
    expect(
      isDescriptionLockedForUser('snomio-author', INTERNAL, 'snomio-author'),
    ).toBe(false);
  });

  it('locks a ticket one internal account created against another', () => {
    expect(
      isDescriptionLockedForUser('snomio-sergio', INTERNAL, 'snomio-author'),
    ).toBe(true);
  });

  it('locks an internal ticket while the current user is not yet known', () => {
    expect(
      isDescriptionLockedForUser('snomio-author', INTERNAL, undefined),
    ).toBe(true);
  });

  it('does not lock a ticket while the internal users are not yet known', () => {
    expect(
      isDescriptionLockedForUser('snomio-author', undefined, 'cgillespie'),
    ).toBe(false);
  });
});
