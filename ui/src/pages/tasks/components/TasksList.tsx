/* eslint-disable */
import {
  DataGrid,
  GridCellParams,
  GridColDef,
  GridRenderCellParams,
  GridValueFormatterParams,
  getGridSingleSelectOperators,
} from '@mui/x-data-grid';

import {
  BranchState,
  Classification,
  Task,
  TaskStatus,
  UserDetails,
} from '../../../types/task.ts';
import { Card, Chip, Grid } from '@mui/material';
import { Link, useLocation } from 'react-router-dom';

import { ReactNode, useEffect, useMemo, useState } from 'react';
import statusToColor from '../../../utils/statusToColor.ts';
import { ValidationColor } from '../../../types/validationColor.ts';

import {
  isUserExists,
  mapToUserNameArray,
  mapToUserOptions,
  isUserExistsInList,
} from '../../../utils/helpers/userUtils.ts';
import CustomTaskAssigneeSelection from './CustomTaskAssigneeSelection.tsx';
import CustomTaskReviewerSelection from './CustomTaskReviewerSelection.tsx';
import { TableHeaders } from '../../../components/TableHeaders.tsx';
import TasksActionBar from './TasksActionBar.tsx';
import AuthoringPlatformLink from '../../../components/AuthoringPlatformLink.tsx';
import useApplicationConfigStore from '../../../stores/ApplicationConfigStore.ts';
import { useServiceStatus } from '../../../hooks/api/useServiceStatus.tsx';
import { unavailableTasksErrorHandler } from '../../../types/ErrorHandler.ts';
import { RebaseIcon } from '../../../components/icons/RebaseIcon.tsx';
import { getTaskAssociationsByTaskId } from '../../../hooks/useGetTaskAssociationsByTaskId.tsx';
import { useAllTaskAssociations } from '../../../hooks/api/useInitializeTickets.tsx';
import { useJiraUsers } from '../../../hooks/api/useInitializeJiraUsers.tsx';
import { useFieldBindings } from '../../../hooks/api/useInitializeConfig.tsx';
import { getAllKeyValueMapForTheKey } from '../../../utils/helpers/FieldBindingUtils.ts';
import { Project } from '../../../types/Project.ts';
import { buildTicketLink } from './ticketLink.ts';

interface TaskListProps {
  propTasks: Task[];
  heading: string;
  dense?: boolean;
  loading: boolean;
  naked?: boolean;
  showActionBar?: boolean;
  displayProject?: boolean;
  displayTickets?: boolean;
  /** Host page renders a TicketDrawer on an /individual/:ticketNumber sibling route. */
  openTicketInPlace?: boolean;
  isSnodineList?: boolean;
  taskCreateRedirectUrl: string;
  projectOptions?: Project[];
}

function ValidationBadge(formattedValue: {
  params: string | undefined;
  label: string | undefined;
}) {
  // have to look up how to do an enum with the message,
  // because obviously this is something you can do with ts
  // the message should be a set of values, will have to look through snomeds doc
  // pending and completed are total guesses
  if (formattedValue.params === undefined || formattedValue.params === '') {
    return <></>;
  }
  const type: ValidationColor = statusToColor(formattedValue.params);

  return (
    <>
      <Chip color={type} label={formattedValue.label} size="small" />
    </>
  );
}

function TasksList({
  loading,
  propTasks,
  heading,
  dense = false,
  naked = false,
  showActionBar = true,
  displayTickets = true,
  openTicketInPlace = false,
  isSnodineList = false,
  displayProject,
  taskCreateRedirectUrl,
  projectOptions,
}: TaskListProps) {
  const { jiraUsers } = useJiraUsers();
  const location = useLocation();
  const { taskAssociationsData } = useAllTaskAssociations();
  const { applicationConfig } = useApplicationConfigStore();
  const { fieldBindings } = useFieldBindings(applicationConfig.apDefaultBranch);
  const { serviceStatus } = useServiceStatus();
  const [paginationModel, setPaginationModel] = useState({
    page: 0,
    pageSize: 10,
  });

  const pageSizeOptions = useMemo(
    () =>
      naked
        ? []
        : [
            10,
            15,
            20,
            25,
            {
              value: 100,
              label: (propTasks?.length ?? 0) <= 100 ? 'All' : '100',
            },
          ],
    [naked, propTasks?.length],
  );

  // Memoised because the DataGrid rebuilds its slots whenever these object identities change, and
  // this list re-renders on every tasks refetch (useAllTasks polls on a 60s refetchInterval). The
  // toolbar hosts the quick filter, whose typed text lives in its own local state, so churning it
  // on each render is what let that text be dropped mid-search.
  const gridSlots = useMemo(
    () => (!naked ? { toolbar: TableHeaders } : {}),
    [naked],
  );
  const gridSlotProps = useMemo(
    () =>
      !naked
        ? {
            toolbar: {
              showQuickFilter: true,
              quickFilterProps: { debounceMs: 500 },
              tableName: heading,
            },
          }
        : {},
    [naked, heading],
  );

  const validationStatusMap = getAllKeyValueMapForTheKey(
    fieldBindings,
    'task.validation.status',
  );

  const branchStateMap = getAllKeyValueMapForTheKey(
    fieldBindings,
    'task.branch.state',
  );
  const classificationStatusMap = getAllKeyValueMapForTheKey(
    fieldBindings,
    'task.classification.status',
  );
  const feedbackStatusMap = getAllKeyValueMapForTheKey(
    fieldBindings,
    'task.feedback.status',
  );

  useEffect(() => {
    if (!serviceStatus?.authoringPlatform.running) {
      unavailableTasksErrorHandler();
    }
  }, []);

  const projectColumn = {
    field: 'projectKey',
    headerName: 'Project',
    width: 100,
  };

  const ticketsColumn = {
    field: 'labels',
    headerName: 'Tickets',
    width: 150,
    renderCell: (params: GridRenderCellParams<any, string>): ReactNode => {
      const associatedTickets = getTaskAssociationsByTaskId(
        params.row.key,
        taskAssociationsData,
      );
      return (
        <>
          {associatedTickets.map((associatedTicket, index) => (
            <Link
              to={buildTicketLink(
                location.pathname,
                associatedTicket.ticketNumber,
                openTicketInPlace,
              )}
              className={'task-details-link'}
              key={associatedTicket.ticketNumber}
            >
              {associatedTicket.ticketNumber}
              {index !== associatedTickets.length - 1 ? ', ' : ''}
            </Link>
          ))}
        </>
      );
    },
    valueGetter: (params: GridRenderCellParams<any, any>): string => {
      const associatedTickets = getTaskAssociationsByTaskId(
        params.row.key,
        taskAssociationsData,
      );
      let allTickets = '';
      associatedTickets.forEach((associatedTicket, index) => {
        allTickets += associatedTicket.ticketId;
        if (index !== associatedTickets.length - 1) allTickets += ',';
      });
      return allTickets;
    },
  };

  const taskIdColumn = {
    field: 'key',
    headerName: 'Task ID',
    minWidth: 90,
    // flex: 1,
    maxWidth: 90,
    valueGetter: (params: GridRenderCellParams<any, string>): string => {
      return params.row?.key || '';
    },
    type: 'string',
    sortComparator: (v1: string, v2: string, param1: any, param2: any) => {
      const key1 = v1 || '';
      const key2 = v2 || '';

      return key1.localeCompare(key2);
    },
    renderCell: (params: GridRenderCellParams<any, string>): ReactNode => {
      // Access the full row object for rendering
      const task = params.row as Task;

      if (isSnodineList) {
        return naked ? (
          <>{task?.key?.toString()}</>
        ) : (
          <Link
            to={`task/${task?.projectKey}/${task?.key}`}
            className={'task-details-link'}
          >
            {task?.key?.toString()}
          </Link>
        );
      }
      return (
        <AuthoringPlatformLink
          to={`/dashboard/tasks/edit/${task?.key}`}
          className={'task-details-link'}
        >
          {task?.key?.toString()}
        </AuthoringPlatformLink>
      );
    },
  };

  const columns: GridColDef[] = [
    ...(displayProject ? [projectColumn] : []),
    {
      field: 'summary',
      headerName: 'Name',
      minWidth: 150,
      flex: 1,
      maxWidth: 300,
      renderCell: (params: GridRenderCellParams<any, string>): ReactNode => (
        <div
          style={{
            whiteSpace: 'normal',
            wordWrap: 'break-word',
            lineHeight: '1.2',
            padding: '8px 0',
          }}
        >
          {params.value}
        </div>
      ),
    },
    taskIdColumn,
    {
      field: 'updated',
      headerName: 'Modified',
      minWidth: 100,
      // flex: 1,
      maxWidth: 100,
      valueFormatter: ({ value }: GridValueFormatterParams<string>) => {
        const date = new Date(value);
        return date.toLocaleDateString('en-AU');
      },
    },
    ...(displayTickets ? [ticketsColumn] : []),
    {
      field: 'branchState',
      headerName: 'Rebase',
      width: 120,
      align: 'center',
      headerAlign: 'center',
      valueOptions: Array.from(branchStateMap.entries()).map(
        ([key, value]) => ({
          value: key,
          label: value,
        }),
      ),
      type: 'singleSelect',
      renderCell: (params: GridRenderCellParams<any, string>): ReactNode => (
        <RebaseIcon branchState={params.value as BranchState} />
      ),
    },
    {
      field: 'latestClassificationJson',
      headerName: 'Classification',
      width: 120,
      align: 'center',
      headerAlign: 'center',
      valueOptions: Array.from(classificationStatusMap.entries()).map(
        ([key, value]) => ({
          value: key,
          label: value,
        }),
      ),
      type: 'singleSelect',
      renderCell: (params: GridRenderCellParams<any, string>): ReactNode => (
        <ValidationBadge
          params={params.value}
          label={classificationStatusMap.get(params.value)}
        />
      ),
      valueGetter: (
        params: GridRenderCellParams<any, Classification>,
      ): string => {
        return params?.value?.status as string;
      },
    },
    {
      field: 'latestValidationStatus',
      headerName: 'Validation',
      width: 120,
      align: 'center',
      headerAlign: 'center',
      valueOptions: Array.from(validationStatusMap.entries()).map(
        ([key, value]) => ({
          value: key,
          label: value,
        }),
      ),

      type: 'singleSelect',
      renderCell: (params: GridRenderCellParams<any, string>): ReactNode => (
        <ValidationBadge
          params={params.value}
          label={validationStatusMap.get(params.value)}
        />
      ),
    },

    {
      field: 'status',
      headerName: 'Status',
      align: 'center',
      headerAlign: 'center',
      valueOptions: Object.values(TaskStatus),
      type: 'singleSelect',
      renderCell: (
        params: GridRenderCellParams<any, TaskStatus | undefined>,
      ): ReactNode => (
        <ValidationBadge
          params={params.formattedValue}
          label={params.formattedValue}
        />
      ),
    },
    {
      field: 'feedbackMessagesStatus',
      headerName: 'Feedback',
      width: 120,
      align: 'center',
      headerAlign: 'center',
      valueOptions: Array.from(feedbackStatusMap.entries()).map(
        ([key, value]) => ({
          value: key, // Use the key for the actual value
          label: value, // Override with custom text for the dropdown
        }),
      ),
      type: 'singleSelect',
      renderCell: (params: GridRenderCellParams<any, string>): ReactNode => (
        <ValidationBadge
          params={params.value}
          label={feedbackStatusMap.get(params.value)}
        />
      ),
    },
    {
      field: 'assignee',
      headerName: 'Owner',
      width: 100,
      type: 'singleSelect',
      valueOptions: mapToUserOptions(jiraUsers),
      getApplyQuickFilterFn: (value: string) => {
        if (!value) {
          return null;
        }
        return (params: GridCellParams): boolean => {
          return isUserExists(params.value as string, jiraUsers, value);
        };
      },
      renderCell: (params: GridRenderCellParams<any, string>): ReactNode => (
        <CustomTaskAssigneeSelection
          user={params.value}
          userList={jiraUsers}
          id={(params.id as string) || ''}
        />
      ),
      valueGetter: (params: GridRenderCellParams<any, UserDetails>): string => {
        return params.value?.username as string;
      },
    },
    {
      field: 'reviewers',
      headerName: 'Reviewers',
      width: 200,
      type: 'singleSelect',
      filterable: true,
      sortable: true,
      valueOptions: mapToUserOptions(jiraUsers),
      sortComparator: (v1, v2, param1, param2) => {
        // commented because it is not super clear what the values are/should be here.
        const valueA = param1.value; // Array of strings
        const valueB = param2.value;
        const idA = param1.rowNode.id; // Fallback ID
        const idB = param2.rowNode.id;

        // Prioritize rows with empty value arrays
        if (valueA.length === 0 && valueB.length !== 0) {
          return -1;
        }
        if (valueA.length !== 0 && valueB.length === 0) {
          return 1;
        }

        // Compare based on elements within the value arrays
        const len = Math.min(valueA.length, valueB.length);
        for (let i = 0; i < len; i++) {
          if (valueA[i] < valueB[i]) {
            return -1;
          }
          if (valueA[i] > valueB[i]) {
            return 1;
          }
        }

        // Handle unequal lengths - shorter array comes first
        if (valueA.length < valueB.length) {
          return -1;
        }
        if (valueA.length > valueB.length) {
          return 1;
        }

        // Fallback to sorting by rowNode.id if value arrays are completely equal
        if (idA < idB) {
          return -1;
        }
        if (idA > idB) {
          return 1;
        }

        return 0;
      },
      disableColumnMenu: false,
      filterOperators: [
        {
          ...getGridSingleSelectOperators().find(op => op.value === 'is')!,
          getApplyFilterFn: (filterItem: any) => {
            if (!filterItem.value) {
              return null;
            }
            return (params: GridCellParams): boolean => {
              return isUserExistsInList(
                params.value as string[],
                filterItem.value,
                jiraUsers,
              );
            };
          },
        },
      ],
      // Keep your quick filter for the search bar
      getApplyQuickFilterFn: (value: string) => {
        if (!value) {
          return null;
        }
        return (params: GridCellParams): boolean => {
          return isUserExistsInList(params.value as string[], value, jiraUsers);
        };
      },
      renderCell: (params: GridRenderCellParams<any, string[]>): ReactNode => {
        return (
          <CustomTaskReviewerSelection
            user={params.value}
            userList={jiraUsers}
            id={params.id as string}
          />
        );
      },
      valueGetter: (
        params: GridRenderCellParams<any, UserDetails[]>,
      ): string[] => {
        return params?.value ? mapToUserNameArray(params?.value) : [];
      },
    },
  ];
  return (
    <>
      {showActionBar && projectOptions && (
        <TasksActionBar
          redirectUrl={taskCreateRedirectUrl}
          projectsOptions={projectOptions}
        />
      )}

      <Grid container>
        <Grid item xs={12} lg={12}>
          <Card sx={{ width: '100%', border: '2px solid rgb(240, 240, 240)' }}>
            <DataGrid
              loading={loading}
              sx={{
                fontWeight: 400,
                fontSize: 14,
                borderRadius: 0,
                border: 0,
                // height: '100%',
                color: '#003665',
                '& .MuiDataGrid-row': {
                  borderBottom: 1,
                  borderColor: 'rgb(240, 240, 240)',
                  minHeight: 'auto !important',
                  maxHeight: 'none !important',
                  paddingLeft: '24px',
                  paddingRight: '24px',
                },
                '& .MuiDataGrid-cell': {
                  whiteSpace: 'normal !important',
                  wordWrap: 'break-word',
                  lineHeight: '1.2',
                },
                '& .MuiDataGrid-columnHeaders': {
                  border: 0,
                  borderTop: 0,
                  borderBottom: 1,
                  borderColor: 'rgb(240, 240, 240)',
                  borderRadius: 0,
                  backgroundColor: 'rgb(250, 250, 250)',
                  paddingLeft: '24px',
                  paddingRight: '24px',
                  alignItems: 'center',
                },
                '& .MuiDataGrid-footerContainer': {
                  border: 0,
                  // If you want to keep the pagination controls consistently placed page-to-page
                  // marginTop: `${(pageSize - userDataList.length) * ROW_HEIGHT}px`
                },
                '& .MuiTablePagination-selectLabel': {
                  color: 'rgba(0, 54, 101, 0.6)',
                },
                '& .MuiSelect-select': {
                  color: '#003665',
                },
                '& .MuiTablePagination-displayedRows': {
                  color: '#003665',
                },
                // '& .MuiSvgIcon-root': {
                //   color: '#003665',
                // },
                '& .MuiDataGrid-virtualScroller': {
                  minHeight: '36px',
                },
              }}
              className={'task-list'}
              density={dense ? 'compact' : 'standard'}
              getRowId={(row: Task) => row.key}
              rows={propTasks}
              columns={columns}
              disableColumnSelector
              hideFooterSelectedRowCount
              disableDensitySelector
              slots={gridSlots}
              slotProps={gridSlotProps}
              paginationModel={!naked ? paginationModel : undefined}
              onPaginationModelChange={
                !naked
                  ? newModel =>
                      setPaginationModel(prev => ({
                        ...newModel,
                        page:
                          newModel.pageSize !== prev.pageSize
                            ? 0
                            : newModel.page,
                      }))
                  : undefined
              }
              initialState={{
                sorting: {
                  sortModel: [{ field: 'key', sort: 'desc' }],
                },
              }}
              pageSizeOptions={pageSizeOptions}
              disableColumnFilter={naked}
              disableColumnMenu={naked}
              disableRowSelectionOnClick={naked}
              hideFooter={naked}
            />
          </Card>
        </Grid>
      </Grid>
    </>
  );
}
export default TasksList;
