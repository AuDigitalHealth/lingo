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

import { Fragment } from 'react';
import { Button } from 'primereact/button';
import { TicketDataTableFilters } from '../../../../types/tickets/table';
import { MAX_FILTER_GROUPS, countActiveFilters } from './helpers/filterGroups';

interface FilterGroupBarProps {
  groups: TicketDataTableFilters[];
  active: number;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}

/**
 * OR groups for the backlog's column filters. Until someone adds a group there is only
 * the "OR group" button, and the column filters work as they always have.
 */
export function FilterGroupBar({
  groups,
  active,
  onSelect,
  onAdd,
  onRemove,
}: FilterGroupBarProps) {
  const addButton = (
    <Button
      data-testid="backlog-add-or-group"
      type="button"
      icon="pi pi-plus"
      label="OR group"
      size="small"
      text
      disabled={groups.length >= MAX_FILTER_GROUPS}
      tooltip="Also show tickets that match a second set of column filters"
      tooltipOptions={{ position: 'bottom' }}
      onClick={onAdd}
    />
  );

  if (groups.length <= 1) {
    return (
      <div className="flex align-items-center gap-2 mt-2">{addButton}</div>
    );
  }

  return (
    <div
      data-testid="backlog-filter-groups"
      className="flex flex-wrap align-items-center gap-2 mt-2"
    >
      <span>Show tickets matching</span>
      {groups.map((group, index) => {
        const count = countActiveFilters(group);
        return (
          <Fragment key={index}>
            {index > 0 && <span className="font-bold">OR</span>}
            <span className="inline-flex align-items-center">
              <Button
                data-testid={`backlog-filter-group-${index + 1}`}
                type="button"
                size="small"
                outlined={index !== active}
                label={`Group ${index + 1} (${count} ${count === 1 ? 'filter' : 'filters'})`}
                aria-pressed={index === active}
                onClick={() => onSelect(index)}
              />
              <Button
                data-testid={`backlog-remove-filter-group-${index + 1}`}
                type="button"
                icon="pi pi-times"
                size="small"
                text
                rounded
                aria-label={`Remove group ${index + 1}`}
                onClick={() => onRemove(index)}
              />
            </span>
          </Fragment>
        );
      })}
      {addButton}
      <span className="text-sm" style={{ opacity: 0.7 }}>
        The column filters show the highlighted group.
      </span>
    </div>
  );
}
