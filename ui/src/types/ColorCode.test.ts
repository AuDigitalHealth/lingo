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
import { ColorCode, getDisplayColorLabel } from './ColorCode';

describe('getDisplayColorLabel', () => {
  it('names a stored colour', () => {
    expect(getDisplayColorLabel(ColorCode.Green)).toBe('Green');
  });

  it('shows a missing colour as default', () => {
    expect(getDisplayColorLabel(null)).toBe('default');
    expect(getDisplayColorLabel(undefined)).toBe('default');
  });

  it('maps the old database colour names', () => {
    expect(getDisplayColorLabel('success' as ColorCode)).toBe('Green');
    expect(getDisplayColorLabel('warning' as ColorCode)).toBe('Yellow');
  });

  it('gives an empty name, not undefined, for an unknown colour', () => {
    expect(getDisplayColorLabel('#123456' as ColorCode)).toBe('');
  });
});
