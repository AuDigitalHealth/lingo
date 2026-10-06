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
import { detectDelimiter } from './commonUtils';

describe('detectDelimiter', () => {
  it.each([
    ['comma', '111,222,333', ','],
    ['tab', '111\t222\t333', '\t'],
    ['newline', '111\n222\n333', '\n'],
    // Pasted from Windows or Excel.
    ['Windows line ending', '111\r\n222\r\n333', '\n'],
  ])('finds a %s', (_, input, expected) => {
    expect(detectDelimiter(input)).toBe(expected);
  });

  it('ignores a trailing newline after a comma list', () => {
    expect(detectDelimiter('111,222,333\n')).toBe(',');
  });

  it('treats a single value as comma separated', () => {
    expect(detectDelimiter('111')).toBe(',');
  });

  it('rejects a mix of delimiters', () => {
    expect(detectDelimiter('111,222\n333')).toBeNull();
  });
});
