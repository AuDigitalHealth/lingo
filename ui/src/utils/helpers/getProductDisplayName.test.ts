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
import { getProductDisplayName } from './conceptUtils';
import { ProductSummary } from '../../types/concept';

const subject = (preferredTerm: string, newConcept = false) => ({
  preferredTerm,
  newConcept,
});

const model = (
  subjects: ReturnType<typeof subject>[],
  newCtppTerm?: string,
): ProductSummary =>
  ({
    subjects,
    nodes: newCtppTerm
      ? [
          {
            label: 'CTPP',
            newConcept: true,
            newConceptDetails: { preferredTerm: newCtppTerm },
          },
        ]
      : [],
  }) as unknown as ProductSummary;

describe('getProductDisplayName', () => {
  it('names an existing product by its last subject', () => {
    expect(
      getProductDisplayName(model([subject('First'), subject('Last')])),
    ).toBe('Last');
  });

  it('names a new product by its new CTPP', () => {
    expect(
      getProductDisplayName(model([subject('Draft', true)], 'Amoxil 500 mg')),
    ).toBe('Amoxil 500 mg');
  });

  it('falls back to the last subject when a new product has no new CTPP', () => {
    expect(
      getProductDisplayName(model([subject('First'), subject('Last', true)])),
    ).toBe('Last');
  });

  it('does not change the product model it is given', () => {
    const productModel = model([subject('First'), subject('Last')]);

    getProductDisplayName(productModel);
    getProductDisplayName(productModel);

    expect(productModel.subjects.map(s => s.preferredTerm)).toEqual([
      'First',
      'Last',
    ]);
  });
});
