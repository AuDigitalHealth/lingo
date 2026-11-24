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

import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Divider,
  Grid,
  InputAdornment,
  LinearProgress,
  Stack,
  Tab,
  TablePagination,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  CancelOutlined,
  CheckCircleOutlined,
  ChevronRight,
  DataObject,
  Refresh,
  Search,
  TrendingDown,
  TrendingFlat,
  TrendingUp,
} from '@mui/icons-material';
import { useQueryClient } from '@tanstack/react-query';
import MainCard from '../../components/MainCard';
import {
  useRvfAssertionGroups,
  useRvfReport,
  useRvfRuns,
} from '../../hooks/api/useRvf';
import { compareFailures, groupsForAssertion } from './rvfParser';
import { useRvfDailyDiff } from '../../hooks/api/useRvfDailyDiff';
import { RvfAssertion, RvfRun } from '../../types/rvf';
import RvfFailureDrawer from './components/RvfFailureDrawer';

/**
 * The daily RVF build: which runs there have been, and what the chosen one found.
 *
 * <p>Only errors and warnings are listed. The passing assertions are the overwhelming majority -
 * 1,334 of 1,342 in a typical run - and nobody acts on them, so listing them would bury the few
 * that matter. The count is in the summary for anyone who wants it.
 */

/**
 * How a count moved against the previous run.
 *
 * <p>The comparison is what carries the meaning: eight failures says little on its own, where two
 * more than last night says something changed overnight. Absent when there is no earlier completed
 * run to compare against - a first run is not an improvement on nothing.
 */
const Change = ({ change }: { change?: number }) => {
  if (change === undefined) {
    return (
      <Typography variant="caption" color="text.secondary">
        no earlier run to compare
      </Typography>
    );
  }
  if (change === 0) {
    return (
      <Stack direction="row" spacing={0.5} alignItems="center">
        <TrendingFlat fontSize="inherit" color="disabled" />
        <Typography variant="caption" color="text.secondary">
          same as the previous run
        </Typography>
      </Stack>
    );
  }
  const worse = change > 0;
  return (
    <Stack direction="row" spacing={0.5} alignItems="center">
      {worse ? (
        <TrendingUp fontSize="inherit" color="error" />
      ) : (
        <TrendingDown fontSize="inherit" color="success" />
      )}
      <Typography
        variant="caption"
        color={worse ? 'error.main' : 'success.main'}
      >
        {worse ? '+' : ''}
        {change} since the previous run
      </Typography>
    </Stack>
  );
};

const SummaryCard = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => (
  <Box
    sx={{
      p: 2,
      height: '100%',
      borderRadius: 1,
      border: '1px solid',
      borderColor: 'divider',
      bgcolor: 'background.paper',
    }}
  >
    <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
      {label}
    </Typography>
    {children}
  </Box>
);

/** A run in the selector strip: when it ran, its build number, and how it went. */
const RunCard = ({
  run,
  label,
  selected,
  onSelect,
}: {
  run: RvfRun;
  label: string;
  selected: boolean;
  onSelect: () => void;
}) => (
  <Box
    onClick={onSelect}
    sx={{
      px: 2,
      py: 1.5,
      minWidth: 128,
      cursor: 'pointer',
      borderRadius: 1,
      border: '1px solid',
      borderColor: selected ? 'primary.main' : 'divider',
      bgcolor: selected ? 'primary.lighter' : 'background.paper',
      '&:hover': { borderColor: 'primary.main' },
    }}
  >
    <Typography variant="body2" color="text.secondary">
      {label}
    </Typography>
    <Typography
      variant="subtitle2"
      color="primary.main"
      sx={{ textDecoration: 'underline' }}
    >
      #{run.runId.slice(-5)}
    </Typography>
    {run.totalFailures !== undefined && run.totalFailures !== null ? (
      <Chip
        size="small"
        color={run.totalFailures > 0 ? 'error' : 'success'}
        label={`${run.totalFailures} failed`}
        sx={{ mt: 0.5, height: 20, fontSize: '0.7rem' }}
      />
    ) : (
      <Chip
        size="small"
        label={run.state ?? 'no result'}
        sx={{ mt: 0.5, height: 20, fontSize: '0.7rem' }}
      />
    )}
  </Box>
);

/** "Today 05:12", "Wed 05:10", "Fri 13 Nov" - near runs by weekday, older ones by date. */
const runLabel = (iso?: string): string => {
  if (!iso) return 'Unknown';
  const when = new Date(iso);
  const time = when.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
  const days = Math.floor((Date.now() - when.getTime()) / 86400000);
  if (days < 1) return `Today ${time}`;
  if (days < 6)
    return `${when.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
  return when.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
};

const RvfDailyBuild = () => {
  const queryClient = useQueryClient();
  const { runs, runsLoading } = useRvfRuns(10);
  const { assertionGroups } = useRvfAssertionGroups();

  const [selected, setSelected] = useState<RvfRun | undefined>();
  const [tab, setTab] = useState<'errors' | 'warnings'>('errors');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [opened, setOpened] = useState<RvfAssertion | undefined>();

  // Open the newest run so the page is useful without a click, and only until one is chosen, so a
  // refetch does not pull the reader off whatever they were reading.
  useEffect(() => {
    if (!selected && runs && runs.length > 0) setSelected(runs[0]);
  }, [runs, selected]);

  // Keyed to whichever run is selected, so an older build is compared with the one before it
  // rather than with today's.
  const diff = useRvfDailyDiff(selected?.runId);

  const { report, reportLoading } = useRvfReport(
    selected?.runId,
    selected?.storageLocation,
  );

  // The run before the selected one, so a failure that is new can be told from one that has been
  // standing for weeks. A second report is a large fetch, which is why it follows the selection
  // rather than being pulled for every run in the strip.
  const { report: previousReport } = useRvfReport(
    diff.previous?.runId,
    diff.previous?.storageLocation,
  );

  const { newlyFailing, fixed: fixedCount } = useMemo(
    () => compareFailures(report?.failures ?? [], previousReport?.failures),
    [report, previousReport],
  );

  const assertions = useMemo(() => {
    if (!report) return [];
    const all = tab === 'errors' ? report.failures : report.warnings;
    const term = search.trim().toLowerCase();
    if (!term) return all;
    return all.filter(
      a =>
        a.text?.toLowerCase().includes(term) ||
        groupsForAssertion(assertionGroups, a.uuid, report.groups).some(group =>
          group.toLowerCase().includes(term),
        ),
    );
  }, [report, tab, search, assertionGroups]);

  const shown = assertions.slice(
    page * rowsPerPage,
    page * rowsPerPage + rowsPerPage,
  );
  const passed = report
    ? report.counts.testsRun - report.counts.failures - report.counts.warnings
    : 0;

  return (
    <>
      <Stack spacing={2}>
        <Stack direction="row" spacing={1} justifyContent="flex-end">
          {selected?.storageLocation && (
            <Tooltip title="The validation server's own report for this build, exactly as it was returned. Everything on this page is read from it.">
              <Button
                variant="outlined"
                startIcon={<DataObject />}
                // Lingo's passthrough rather than the validation server itself, which needs its
                // own login. Named for what opens - a page of JSON - because the earlier
                // "Open in RVF" promised a report viewer and delivered a wall of text.
                href={`/api/rvf/runs/${selected.runId}/report?storageLocation=${encodeURIComponent(selected.storageLocation)}`}
                target="_blank"
                rel="noopener"
              >
                View raw report (JSON)
              </Button>
            </Tooltip>
          )}
          <Button
            variant="contained"
            color="success"
            startIcon={<Refresh />}
            onClick={() => {
              // Everything RVF, not just the run list. The reports are held for half an hour,
              // so invalidating the list alone refreshed the one thing that was nearly live and
              // left the counts and findings on screen exactly as they were.
              void queryClient.invalidateQueries({
                predicate: query =>
                  String(query.queryKey[0]).startsWith('rvf-'),
              });
            }}
          >
            Refresh
          </Button>
        </Stack>

        <MainCard>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="flex-start"
            sx={{ mb: 2 }}
          >
            <Box>
              <Typography variant="h3" color="primary.main">
                RVF Daily Build
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {selected?.testFileName?.replace(/_AU1000036.*$/, '') ??
                  'Daily build'}{' '}
                · Release Validation Framework
              </Typography>
            </Box>
            {selected && (
              <Box sx={{ textAlign: 'right' }}>
                <Typography variant="body2" color="text.secondary">
                  Ran {runLabel(selected.endTime)}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontFamily: 'monospace' }}
                >
                  {selected.storageLocation}
                </Typography>
              </Box>
            )}
          </Stack>

          {runsLoading && <LinearProgress sx={{ mb: 2 }} />}
          <Stack
            direction="row"
            spacing={1.5}
            sx={{ overflowX: 'auto', pb: 1, mb: 2 }}
          >
            {runs?.map(run => (
              <RunCard
                key={run.runId}
                run={run}
                label={runLabel(run.endTime)}
                selected={selected?.runId === run.runId}
                onSelect={() => {
                  setSelected(run);
                  setPage(0);
                }}
              />
            ))}
          </Stack>

          <Grid container spacing={2}>
            <Grid item xs={6} md={3}>
              <SummaryCard label="Status">
                <Stack direction="row" spacing={0.5} alignItems="center">
                  {/* No report is not a pass. Showing green because nothing loaded is the worst
                      thing this card can do - it says the build is fine on no evidence at all. */}
                  {!report ? (
                    <Typography variant="h4" color="text.secondary">
                      {reportLoading ? 'Loading…' : 'Unavailable'}
                    </Typography>
                  ) : report.counts.failures > 0 ? (
                    <>
                      <CancelOutlined color="error" fontSize="small" />
                      <Typography variant="h4" color="error.main">
                        Failed
                      </Typography>
                    </>
                  ) : (
                    <>
                      <CheckCircleOutlined color="success" fontSize="small" />
                      <Typography variant="h4" color="success.main">
                        Passed
                      </Typography>
                    </>
                  )}
                </Stack>
              </SummaryCard>
            </Grid>
            <Grid item xs={6} md={3}>
              <SummaryCard label="Errors">
                <Stack direction="row" spacing={1} alignItems="baseline">
                  <Typography variant="h3" color="error.main">
                    {report?.counts.failures ?? '—'}
                  </Typography>
                  {/* A total that has not moved can still hide a failure fixed and another
                      appearing, which is the thing worth knowing. */}
                  {newlyFailing.size > 0 && (
                    <Chip
                      size="small"
                      color="error"
                      label={`${newlyFailing.size} new`}
                      sx={{ height: 20 }}
                    />
                  )}
                  {fixedCount !== undefined && fixedCount > 0 && (
                    <Chip
                      size="small"
                      color="success"
                      variant="outlined"
                      label={`${fixedCount} fixed`}
                      sx={{ height: 20 }}
                    />
                  )}
                </Stack>
                {report && <Change change={diff.failuresChange} />}
              </SummaryCard>
            </Grid>
            <Grid item xs={6} md={3}>
              <SummaryCard label="Warnings">
                <Typography variant="h3" color="warning.main">
                  {report?.counts.warnings ?? '—'}
                </Typography>
                {report && <Change change={diff.warningsChange} />}
              </SummaryCard>
            </Grid>
            <Grid item xs={6} md={3}>
              <SummaryCard label="Passed">
                <Stack direction="row" spacing={0.5} alignItems="baseline">
                  <Typography variant="h3" color="success.main">
                    {report ? passed.toLocaleString() : '—'}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    / {report?.counts.testsRun.toLocaleString() ?? '—'}
                  </Typography>
                </Stack>
              </SummaryCard>
            </Grid>
          </Grid>
        </MainCard>

        <MainCard content={false}>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ px: 2, pt: 1 }}
          >
            <Tabs
              value={tab}
              onChange={(_, value) => {
                setTab(value);
                setPage(0);
              }}
            >
              <Tab
                value="errors"
                label={
                  <Stack direction="row" spacing={1} alignItems="center">
                    <span>Errors</span>
                    <Chip
                      size="small"
                      color="error"
                      label={report?.failures.length ?? 0}
                      sx={{ height: 20, minWidth: 24 }}
                    />
                  </Stack>
                }
              />
              <Tab
                value="warnings"
                label={
                  <Stack direction="row" spacing={1} alignItems="center">
                    <span>Warnings</span>
                    <Chip
                      size="small"
                      color="warning"
                      label={report?.warnings.length ?? 0}
                      sx={{ height: 20, minWidth: 24 }}
                    />
                  </Stack>
                }
              />
            </Tabs>
            <TextField
              size="small"
              variant="standard"
              placeholder="Search…"
              value={search}
              onChange={event => {
                setSearch(event.target.value);
                setPage(0);
              }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Search fontSize="small" />
                  </InputAdornment>
                ),
              }}
            />
          </Stack>
          <Divider />

          {reportLoading && <LinearProgress />}

          <Box sx={{ overflowX: 'auto' }}>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: '90px 1fr 280px 130px 40px',
                alignItems: 'center',
                px: 2,
                py: 1.5,
                bgcolor: 'grey.50',
                fontWeight: 600,
              }}
            >
              <Typography variant="subtitle2">Type</Typography>
              <Typography variant="subtitle2">Assertion</Typography>
              <Typography variant="subtitle2">Groups</Typography>
              <Typography variant="subtitle2">Failures</Typography>
              <span />
            </Box>

            {!reportLoading && shown.length === 0 && (
              <Box sx={{ p: 3 }}>
                <Typography variant="body2" color="text.secondary">
                  {!report
                    ? 'The report for this run could not be read.'
                    : tab === 'errors'
                      ? 'Nothing failed in this run.'
                      : 'No warnings in this run.'}
                </Typography>
              </Box>
            )}

            {shown.map((assertion, index) => (
              <Box key={assertion.uuid ?? index}>
                <Divider />
                <Box
                  onClick={() => setOpened(assertion)}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: '90px 1fr 280px 130px 40px',
                    alignItems: 'center',
                    gap: 1,
                    px: 2,
                    py: 1.5,
                    cursor: 'pointer',
                    '&:hover': { bgcolor: 'grey.50' },
                  }}
                >
                  <Chip
                    size="small"
                    label={assertion.type ?? '—'}
                    sx={{ justifySelf: 'start' }}
                  />
                  <Stack
                    direction="row"
                    spacing={1}
                    alignItems="baseline"
                    sx={{ minWidth: 0 }}
                  >
                    <Typography variant="body2" sx={{ flexGrow: 1 }}>
                      {assertion.text ?? 'Untitled assertion'}
                    </Typography>
                    {assertion.uuid && newlyFailing.has(assertion.uuid) && (
                      <Chip
                        size="small"
                        color="error"
                        label="New"
                        sx={{ height: 20, flexShrink: 0 }}
                      />
                    )}
                  </Stack>
                  <Stack
                    direction="row"
                    spacing={0.5}
                    flexWrap="wrap"
                    useFlexGap
                  >
                    {(() => {
                      const groups = groupsForAssertion(
                        assertionGroups,
                        assertion.uuid,
                        report?.groups ?? [],
                      );
                      // An assertion the corpus does not place in any group the run used is
                      // labelled as such rather than showing one chip fewer than its neighbours.
                      // Sorted so the same group lands in the same place on every row, which is
                      // what makes a column of them scannable.
                      return groups.length > 0
                        ? [...groups].sort((a, b) => a.localeCompare(b))
                        : ['Unlabelled'];
                    })().map(group => (
                      <Chip
                        key={group}
                        size="small"
                        variant="outlined"
                        label={group}
                        sx={{ height: 22, fontSize: '0.7rem' }}
                      />
                    ))}
                  </Stack>
                  <Chip
                    size="small"
                    color={
                      assertion.neverCompleted
                        ? 'default'
                        : tab === 'errors'
                          ? 'error'
                          : 'warning'
                    }
                    label={
                      assertion.neverCompleted
                        ? 'did not complete'
                        : `${assertion.failureCount} ${
                            assertion.failureCount === 1
                              ? 'instance'
                              : 'instances'
                          }`
                    }
                    sx={{ justifySelf: 'start' }}
                  />
                  <ChevronRight fontSize="small" color="action" />
                </Box>
              </Box>
            ))}
          </Box>

          {assertions.length > 0 && (
            <TablePagination
              component="div"
              count={assertions.length}
              page={page}
              onPageChange={(_, value) => setPage(value)}
              rowsPerPage={rowsPerPage}
              onRowsPerPageChange={event => {
                setRowsPerPage(parseInt(event.target.value, 10));
                setPage(0);
              }}
              rowsPerPageOptions={[10, 25, 50]}
            />
          )}
        </MainCard>
      </Stack>

      {opened && selected && (
        <RvfFailureDrawer
          assertion={opened}
          severity={tab === 'errors' ? 'error' : 'warning'}
          runId={selected.runId}
          buildNumber={selected.runId.slice(-5)}
          storageLocation={selected.storageLocation}
          groups={groupsForAssertion(
            assertionGroups,
            opened.uuid,
            report?.groups ?? [],
          )}
          onClose={() => setOpened(undefined)}
        />
      )}
    </>
  );
};

export default RvfDailyBuild;
