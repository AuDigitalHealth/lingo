import { useRef, useState } from 'react';
import {
  TicketFilter,
  UiSearchConfiguration,
} from '../../../../types/tickets/ticket';
import { TicketsBacklogView } from './TicketsBacklogView';
import { LazyTicketTableState } from '../../../../types/tickets/table';
import {
  generateOrderConditions,
  restoreSearch,
} from './GenerateFilterConditions';
import { withFilterGroupsRestored } from './helpers/filterGroups';
import useTicketStore from '../../../../stores/TicketStore';
import {
  DataTableFilterEvent,
  DataTablePageEvent,
  DataTableSortEvent,
} from 'primereact/datatable';
import { useLocalTicketsLazyState } from './useLocalTickets';
import { Stack, Typography } from '@mui/material';
import useAllBacklogFields from '../../../../hooks/api/tickets/useAllBacklogFields';

interface UserDefinedTicketTableProps {
  uiSearchConfiguration: UiSearchConfiguration;
}

const shortendFields = ['priorityBucket', 'title', 'schedule', 'state'];

export function UserDefinedTicketTable({
  uiSearchConfiguration,
}: UserDefinedTicketTableProps) {
  const ticketStore = useTicketStore();
  const {
    availableStates,
    labels,
    externalRequestors,
    priorityBuckets,
    schedules,
    iterations,
    allTasks,
    jiraUsers,
  } = useAllBacklogFields();

  const generateFiltersFirstLoad = (
    ticketFilter: TicketFilter,
  ): { lazyState: LazyTicketTableState; quickSearch: string } => {
    const chosenFilter = ticketFilter;

    const restored = restoreSearch(
      chosenFilter.filter,
      priorityBuckets,
      iterations,
      availableStates,
      labels,
      externalRequestors,
      allTasks,
      jiraUsers,
      schedules,
    );

    const { sortField, sortOrder } = generateOrderConditions(
      chosenFilter.filter.orderCondition,
    );

    return {
      lazyState: withFilterGroupsRestored(
        {
          first: 0,
          rows: 20,
          page: 0,
          filters: restored.filterGroups[0],
          sortField: sortField,
          sortOrder: sortOrder,
        },
        restored.filterGroups,
      ),
      quickSearch: restored.quickSearch,
    };
  };

  const [firstLoad] = useState(() =>
    generateFiltersFirstLoad(uiSearchConfiguration.filter),
  );
  const [lazyState, setlazyState] = useState<LazyTicketTableState>(
    firstLoad.lazyState,
  );
  // A saved filter's quick search text has no box on this table, but still narrows it.
  const quickSearch = firstLoad.quickSearch;
  const { totalRecords, localTickets, loading } = useLocalTicketsLazyState({
    lazyState,
    quickSearch,
  });

  const onSortChange = (event: DataTableSortEvent) => {
    setlazyState({
      ...lazyState,
      sortField: event.sortField,
      sortOrder: event.sortOrder,
    });
  };

  const handleFilterChange = (event: DataTableFilterEvent | undefined) => {
    if (event === undefined) return;
    setlazyState({ ...lazyState, filters: event.filters });
  };

  const onPaginationChange = (event: DataTablePageEvent) => {
    setlazyState({
      ...lazyState,
      page: event.page ? event.page : 0,
      first: event.first,
      rows: event.rows,
    });
  };

  const containerRef = useRef<HTMLDivElement>(null);
  return (
    <Stack ref={containerRef} sx={{ flexDirection: 'column' }}>
      <Typography variant={'h3'} textAlign={'center'}>
        {uiSearchConfiguration.filter.name}
      </Typography>
      <TicketsBacklogView
        fields={shortendFields}
        totalRecords={totalRecords}
        lazyState={lazyState}
        loading={loading}
        onSortChange={onSortChange}
        ticketStore={ticketStore}
        debouncedGlobalFilterValue=""
        setGlobalFilterValue={() => {
          return;
        }}
        handleFilterChange={handleFilterChange}
        tickets={localTickets}
        onPaginationChange={onPaginationChange}
        createdCalenderAsRange={false}
        setCreatedCalenderAsRange={() => {
          return;
        }}
        selectable={false}
        selectedTickets={null}
      />
    </Stack>
  );
}
