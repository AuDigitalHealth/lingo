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

import { ReactNode } from 'react';
import { Button } from 'primereact/button';
import { MultiSelect, MultiSelectChangeEvent } from 'primereact/multiselect';
import { SelectButton, SelectButtonChangeEvent } from 'primereact/selectbutton';
import { CollectionFilterValue } from '../../../../types/tickets/table';
import {
  emptyCollectionFilter,
  normaliseCollectionFilter,
} from './helpers/collectionFilter';

interface Option {
  id: number;
  name: string;
}

/** The id the backlog gives the Unassigned option - "has none of these at all". */
const UNASSIGNED_ID = -1;

const HAS_MODE_OPTIONS = [
  { label: 'Any', value: 'any' },
  { label: 'All', value: 'all' },
];

interface CollectionFilterElementProps<T extends Option> {
  value: CollectionFilterValue<T> | null;
  onChange: (value: CollectionFilterValue<T> | null) => void;
  options: T[];
  itemTemplate: (option: T) => ReactNode;
  /** Prefix for the test ids; the "Has" picker keeps the id it had before "Has none of". */
  testId: string;
}

/**
 * The filter menu for a field a ticket can hold several of, such as labels: the values
 * a ticket must have, and the values it must not.
 */
export function CollectionFilterElement<T extends Option>({
  value,
  onChange,
  options,
  itemTemplate,
  testId,
}: CollectionFilterElementProps<T>) {
  const filter = value ?? emptyCollectionFilter<T>();

  const update = (changes: Partial<CollectionFilterValue<T>>) =>
    onChange(normaliseCollectionFilter({ ...filter, ...changes }));

  const isPicked = (list: T[], option: T) =>
    list.some(picked => picked.id === option.id);

  // A ticket cannot have no labels and also every one of some labels.
  const hasOptionDisabled = (option: T) => {
    if (filter.hasMode !== 'all' || filter.has.length === 0) return false;
    const unassignedPicked = filter.has.some(v => v.id === UNASSIGNED_ID);
    return option.id === UNASSIGNED_ID ? !unassignedPicked : unassignedPicked;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <div className="font-bold">Has</div>
      <SelectButton
        data-testid={`${testId}-has-mode`}
        value={filter.hasMode}
        options={HAS_MODE_OPTIONS}
        allowEmpty={false}
        onChange={(e: SelectButtonChangeEvent) =>
          update({ hasMode: e.value as 'any' | 'all' })
        }
      />
      <MultiSelect
        filter
        data-testid={`${testId}-input`}
        value={filter.has}
        options={options.filter(option => !isPicked(filter.hasNone, option))}
        optionDisabled={hasOptionDisabled}
        itemTemplate={itemTemplate}
        onChange={(e: MultiSelectChangeEvent) =>
          update({ has: e.value as T[] })
        }
        display="chip"
        optionLabel="name"
        placeholder="Any"
        className="p-column-filter w-full max-w-20rem"
      />

      <div className="font-bold mt-2">Has none of</div>
      <MultiSelect
        filter
        data-testid={`${testId}-none-input`}
        value={filter.hasNone}
        options={options.filter(option => !isPicked(filter.has, option))}
        itemTemplate={itemTemplate}
        onChange={(e: MultiSelectChangeEvent) =>
          update({ hasNone: e.value as T[] })
        }
        display="chip"
        optionLabel="name"
        placeholder="None"
        className="p-column-filter w-full max-w-20rem"
      />

      {filter.legacyMissingSome && filter.legacyMissingSome.length > 0 && (
        <div
          data-testid={`${testId}-legacy`}
          className="mt-2 max-w-20rem"
          style={{ fontSize: '0.875rem' }}
        >
          This saved filter also shows tickets missing at least one of:{' '}
          {filter.legacyMissingSome.map(v => v.name).join(', ')}. This rule
          can&apos;t be edited.
          <Button
            type="button"
            label="Remove"
            size="small"
            text
            onClick={() => update({ legacyMissingSome: undefined })}
          />
        </div>
      )}
    </div>
  );
}
