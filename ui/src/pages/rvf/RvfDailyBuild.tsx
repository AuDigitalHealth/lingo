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

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  TableSortLabel,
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
  Check,
  Link,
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
  useRvfFailingSince,
  useRvfReport,
  useRvfRuns,
  useRvfSources,
} from '../../hooks/api/useRvf';
import {
  compareFailures,
  failingSinceLabel,
  groupsForAssertion,
  sortFindings,
  SortKey,
} from './rvfParser';
import { useRvfDailyDiff } from '../../hooks/api/useRvfDailyDiff';
import { RvfAssertion, RvfRun, RvfSource } from '../../types/rvf';
import RvfFailureDrawer from './components/RvfFailureDrawer';
import RvfAssertionsDialog from './components/RvfAssertionsDialog';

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
  onClick,
  children,
}: {
  label: string;
  /** Present on the cards that have somewhere to go; the card then behaves as a button. */
  onClick?: () => void;
  children: React.ReactNode;
}) => (
  <Box
    onClick={onClick}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    onKeyDown={
      onClick
        ? event => {
            // A div given a button's role has to answer the keyboard like one.
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              onClick();
            }
          }
        : undefined
    }
    sx={{
      p: 2,
      height: '100%',
      borderRadius: 1,
      border: '1px solid',
      borderColor: 'divider',
      bgcolor: 'background.paper',
      ...(onClick && {
        cursor: 'pointer',
        '&:hover': { borderColor: 'primary.main' },
        '&:focus-visible': {
          outline: '2px solid',
          outlineColor: 'primary.main',
        },
      }),
    }}
  >
    <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
      {label}
    </Typography>
    {children}
  </Box>
);

/**
 * How each source names itself on the page.
 *
 * <p>Held here rather than on the server because it is presentation: the server says which
 * sources exist, and this says what to call them. `server` names where the runs came from, which
 * matters once a page can show two different validation servers in the same session - the run
 * numbers look alike and nothing else on screen would say which server answered.
 */
const SOURCES: Record<
  RvfSource,
  { label: string; cadence: string; server: string }
> = {
  DAILY_BUILD: {
    label: 'Daily build',
    cadence: 'Nightly',
    server: 'AU RVF server',
  },
  PRODUCTION_BUILD: {
    label: 'Production build',
    cadence: 'Release packages',
    server: 'AU RVF server',
  },
  SI_VALIDATION: {
    label: 'SI validation',
    cadence: 'On request',
    server: 'SNOMED International RVF server',
  },
};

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
  const [searchParams, setSearchParams] = useSearchParams();
  const { sources, sourcesLoading } = useRvfSources();

  // Which build is open lives in the URL, so a link to one opens that one. Both halves are
  // needed: the validation server will not return a report without its storage location.
  const urlRunId = searchParams.get('runId') ?? undefined;
  const urlStorageLocation = searchParams.get('storageLocation') ?? undefined;

  // The source is in the URL too, so a link carries which body of runs it meant as well as which
  // build. Narrowed to what this deployment offers: a link from a deployment that has a daily
  // build, opened on one that does not, falls back to the first source rather than an empty tab.
  const urlSource = searchParams.get('source')?.toUpperCase() as
    | RvfSource
    | undefined;

  // One finding, by its assertion UUID - stable across runs, which is what makes the link worth
  // sending. Which tab it belongs to is not in the URL: it is read off whichever list holds it,
  // so a link cannot name a finding and the wrong tab.
  const urlAssertion = searchParams.get('assertion') ?? undefined;
  const source: RvfSource | undefined =
    urlSource && sources?.includes(urlSource) ? urlSource : sources?.[0];

  const { runs, runsLoading } = useRvfRuns(10, source, !!source);
  const { assertionGroups } = useRvfAssertionGroups();

  const [selected, setSelected] = useState<RvfRun | undefined>();
  const [tab, setTab] = useState<'errors' | 'warnings'>('errors');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [opened, setOpened] = useState<RvfAssertion | undefined>();
  // Which half of the comparison is open, if either. One piece of state rather than two
  // booleans, because the two lists are mutually exclusive.
  const [changeOpen, setChangeOpen] = useState<'new' | 'fixed' | undefined>();
  const [linkCopied, setLinkCopied] = useState(false);
  // Undefined is the default order - newly failing first - which is not any one column, so it
  // cannot be expressed as a column plus a direction.
  const [sort, setSort] = useState<
    { by: SortKey; dir: 'asc' | 'desc' } | undefined
  >(undefined);

  const sortBy = (key: SortKey) => {
    setPage(0);
    setSort(current => {
      if (current?.by !== key) return { by: key, dir: 'asc' };
      // asc -> desc -> back to new-first, so the default is reachable without a reload.
      return current.dir === 'asc' ? { by: key, dir: 'desc' } : undefined;
    });
  };
  // The findings table sits below the fold on most screens, so switching the tab alone would
  // look like nothing happened.
  const findingsRef = useRef<HTMLDivElement>(null);

  /**
   * Opens one finding, and puts it in the address so the drawer can be linked to.
   *
   * <p>Written here rather than in the effect that keeps the rest of the URL current, because
   * only a deliberate action should add or remove it - an effect cannot tell "no drawer is open"
   * from "the report has not arrived yet", and treated them alike it wiped the link.
   */
  const openFinding = (assertion: RvfAssertion) => {
    setOpened(assertion);
    if (assertion.uuid) {
      setSearchParams(
        current => {
          const next = new URLSearchParams(current);
          next.set('assertion', assertion.uuid as string);
          return next;
        },
        { replace: true },
      );
    }
  };

  const closeFinding = () => {
    setOpened(undefined);
    setSearchParams(
      current => {
        const next = new URLSearchParams(current);
        next.delete('assertion');
        return next;
      },
      { replace: true },
    );
  };

  const chooseSource = (next: RvfSource) => {
    if (next === source) return;
    // The open build belongs to the source being left, so it is cleared rather than carried
    // across: its run id means nothing in the next source's list, and leaving it set would hold
    // the page on a build the strip no longer shows.
    setSelected(undefined);
    setPage(0);
    setSearch('');
    setTab('errors');
    setSearchParams({ source: next }, { replace: true });
  };

  const showFindings = (which: 'errors' | 'warnings') => {
    setTab(which);
    setPage(0);
    findingsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /**
   * The build the link named, resolved against the run list.
   *
   * Matched on the full run id or on the build number the page displays, which is its last five
   * digits - that is what a reader sees on the card and in the drawer, so it is what they put in
   * a link by hand. Resolving against the list also supplies the storage location, so a link
   * carrying only a build is enough; the explicit one is still honoured, and is what lets a link
   * to a build older than the ten listed open at all.
   */
  const fromUrl = useMemo(() => {
    if (!urlRunId) return undefined;
    const match = runs?.find(
      run => run.runId === urlRunId || run.runId.endsWith(urlRunId),
    );
    if (match) return match;
    // Not while the list is still loading: a build number on its own is not a run id, so a stub
    // made from one now would ask for a report that does not exist and hold the page on it.
    // The list is not asked for until the source is known, and is not loading before then.
    if (!source || runsLoading) return undefined;
    return urlStorageLocation
      ? { runId: urlRunId, storageLocation: urlStorageLocation }
      : undefined;
  }, [runs, runsLoading, source, urlRunId, urlStorageLocation]);

  // Open whatever the link named, else the newest, and only while nothing is chosen, so a refetch
  // does not pull the reader off what they were reading.
  useEffect(() => {
    if (selected) return;
    if (urlRunId) {
      // Wait for the run list before giving up on the link: resolving a build number needs it,
      // and falling back to the newest in the meantime would open the wrong build and then be
      // stuck there, because this effect does nothing once something is selected.
      if (fromUrl) setSelected(fromUrl);
      else if (runs && runs.length > 0) setSelected(runs[0]);
      return;
    }
    if (runs && runs.length > 0) setSelected(runs[0]);
  }, [runs, selected, urlRunId, fromUrl]);

  // Upgrade the stub above once the run list has loaded, so the strip highlights it and the
  // header can show its state and package name.
  useEffect(() => {
    if (!selected || selected.endTime || !runs) return;
    const full = runs.find(
      run => run.runId === selected.runId || run.runId.endsWith(selected.runId),
    );
    if (full) setSelected(full);
  }, [runs, selected]);

  // Keep the URL on the open build and the source showing it, so copying the address bar shares
  // what is on screen. The source matters as much as the build: the same page can be showing a
  // daily build, a production package or SNOMED International's validation, and a link naming
  // only a run id would open it under whichever source the reader happened to be on.
  useEffect(() => {
    if (!selected?.storageLocation || !source) return;
    if (
      selected.runId === urlRunId &&
      selected.storageLocation === urlStorageLocation &&
      source === urlSource
    ) {
      return;
    }
    setSearchParams(
      {
        source,
        runId: selected.runId,
        storageLocation: selected.storageLocation,
        // Carried through untouched. This effect must not decide whether a finding is open:
        // it runs as soon as a build is chosen, which is before the report it would be found in
        // has loaded, so deriving the parameter from the open drawer stripped it from every
        // shared link a moment after the page opened. Opening and closing a finding set it.
        ...(urlAssertion ? { assertion: urlAssertion } : {}),
      },
      // Replace rather than push: choosing a build is filtering one page, and pushing would make
      // Back walk every build the reader glanced at instead of leaving the page.
      { replace: true },
    );
  }, [
    selected,
    source,
    urlRunId,
    urlStorageLocation,
    urlSource,
    urlAssertion,
    setSearchParams,
  ]);

  // Keyed to whichever run is selected, so an older build is compared with the one before it
  // rather than with today's.
  const diff = useRvfDailyDiff(selected?.runId, source ?? 'DAILY_BUILD');

  const { report, reportLoading } = useRvfReport(
    selected?.runId,
    selected?.storageLocation,
    source,
  );

  // The run before the selected one, so a failure that is new can be told from one that has been
  // standing for weeks. A second report is a large fetch, which is why it follows the selection
  // rather than being pulled for every run in the strip.
  const { report: previousReport } = useRvfReport(
    diff.previous?.runId,
    diff.previous?.storageLocation,
    source,
  );

  // How long each failure has been standing. Asked for apart from the report so the findings draw
  // at once and the tags fill in when the server has counted back through earlier builds.
  const { failingSince } = useRvfFailingSince(selected?.runId, source);

  // Open the finding a link named, once the report it lives in has arrived. Only while nothing
  // is open, so a refetch cannot reopen a drawer the reader has closed.
  useEffect(() => {
    if (!report || opened || !urlAssertion) return;

    const asError = report.failures.find(f => f.uuid === urlAssertion);
    const asWarning = report.warnings.find(f => f.uuid === urlAssertion);
    const found = asError ?? asWarning;
    if (!found) return;

    setTab(asError ? 'errors' : 'warnings');
    setOpened(found);
  }, [report, opened, urlAssertion]);

  const { newlyFailing, fixed } = useMemo(
    // No comparison until the selected report is here: compared as an empty run, every failure of
    // the previous one would show as fixed while it loads, or for good if it never does.
    () =>
      report
        ? compareFailures(report.failures, previousReport?.failures)
        : { newlyFailing: new Set<string>(), fixed: undefined },
    [report, previousReport],
  );

  // The newly failing ones, as assertions rather than as a set of ids: the list shows their text,
  // type and counts, and the set carries none of that.
  const newFailures = useMemo(
    () =>
      (report?.failures ?? []).filter(
        failure => failure.uuid !== undefined && newlyFailing.has(failure.uuid),
      ),
    [report, newlyFailing],
  );

  const assertions = useMemo(() => {
    if (!report) return [];
    const all = tab === 'errors' ? report.failures : report.warnings;
    const term = search.trim().toLowerCase();
    const groupsOf = (a: RvfAssertion) =>
      groupsForAssertion(assertionGroups, a.uuid, report.groups);

    const matching = !term
      ? all
      : all.filter(
          a =>
            a.text?.toLowerCase().includes(term) ||
            groupsOf(a).some(group => group.toLowerCase().includes(term)),
        );

    return sortFindings(matching, sort, newlyFailing, groupsOf);
  }, [report, tab, search, assertionGroups, sort, newlyFailing]);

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
        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          flexWrap="wrap"
          useFlexGap
        >
          <Typography variant="h3" color="primary.main" sx={{ mr: 1 }}>
            RVF Validation
          </Typography>
          {/* One per source this deployment offers. Absent entirely where there is only one,
              because a single choice is not a choice and the heading below already names it. */}
          {(sources?.length ?? 0) > 1 &&
            sources?.map(each => (
              <Button
                key={each}
                size="small"
                variant={each === source ? 'contained' : 'outlined'}
                onClick={() => chooseSource(each)}
                sx={{ borderRadius: 5 }}
              >
                {SOURCES[each].label}
              </Button>
            ))}
          <Box sx={{ flexGrow: 1 }} />
          {selected?.storageLocation && (
            <Tooltip
              title={
                linkCopied
                  ? 'Copied'
                  : 'Copy a link that opens this build, not whichever is newest when it is opened'
              }
            >
              <Button
                variant="outlined"
                startIcon={linkCopied ? <Check /> : <Link />}
                onClick={() => {
                  // The whole address including the query, which is what carries the build.
                  void navigator.clipboard
                    .writeText(window.location.href)
                    .then(() => {
                      setLinkCopied(true);
                      setTimeout(() => setLinkCopied(false), 2000);
                    });
                }}
              >
                {linkCopied ? 'Copied' : 'Copy link'}
              </Button>
            </Tooltip>
          )}
          {selected?.storageLocation && (
            <Tooltip title="The validation server's own report for this build, exactly as it was returned. Everything on this page is read from it.">
              <Button
                variant="outlined"
                startIcon={<DataObject />}
                // Lingo's passthrough rather than the validation server itself, which needs its
                // own login. Named for what opens - a page of JSON - because the earlier
                // "Open in RVF" promised a report viewer and delivered a wall of text.
                href={`/api/rvf/runs/${selected.runId}/report?storageLocation=${encodeURIComponent(selected.storageLocation)}${source ? `&source=${source}` : ''}`}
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
                {source ? SOURCES[source].label : 'Release validation'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {selected?.testFileName?.replace(/_AU1000036.*$/, '') ??
                  (source ? SOURCES[source].label : '')}{' '}
                · Release Validation Framework
              </Typography>
              {source && (
                // Which server answered. Two of the three sources come from one server and the
                // third from another, and the run numbers look alike, so nothing else on the
                // page would say which was read.
                <Typography variant="caption" color="text.secondary">
                  {SOURCES[source].cadence} · {SOURCES[source].server}
                </Typography>
              )}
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
                  // The open finding belongs to the build being left. Its assertion may well
                  // fail in this one too, but the drawer would be showing the other build's
                  // rows, so it is closed and dropped from the address rather than carried.
                  if (opened) closeFinding();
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
              <SummaryCard
                label="Errors"
                onClick={() => showFindings('errors')}
              >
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
                      clickable
                      onClick={event => {
                        // Not the card's jump to the table: the table holds every failure, and
                        // what is wanted here is the few that were not there last night.
                        event.stopPropagation();
                        setChangeOpen('new');
                      }}
                      sx={{ height: 20 }}
                    />
                  )}
                  {fixed !== undefined && fixed.length > 0 && (
                    <Chip
                      size="small"
                      color="success"
                      variant="outlined"
                      label={`${fixed.length} fixed`}
                      clickable
                      onClick={event => {
                        // Not the card's jump to the errors table: these assertions are not in
                        // it, which is the whole point of their being fixed.
                        event.stopPropagation();
                        setChangeOpen('fixed');
                      }}
                      sx={{ height: 20 }}
                    />
                  )}
                </Stack>
                {report && <Change change={diff.failuresChange} />}
              </SummaryCard>
            </Grid>
            <Grid item xs={6} md={3}>
              <SummaryCard
                label="Warnings"
                onClick={() => showFindings('warnings')}
              >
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

        <Box ref={findingsRef} sx={{ scrollMarginTop: 16 }}>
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
                {(
                  [
                    ['type', 'Type'],
                    ['assertion', 'Assertion'],
                    ['groups', 'Groups'],
                    ['failures', 'Failures'],
                  ] as [SortKey, string][]
                ).map(([key, label]) => (
                  <Tooltip
                    key={key}
                    title={
                      sort?.by === key && sort.dir === 'desc'
                        ? 'Click to go back to newest failures first'
                        : `Sort by ${label.toLowerCase()}`
                    }
                  >
                    <TableSortLabel
                      active={sort?.by === key}
                      direction={sort?.by === key ? sort.dir : 'asc'}
                      onClick={() => sortBy(key)}
                    >
                      <Typography variant="subtitle2">{label}</Typography>
                    </TableSortLabel>
                  </Tooltip>
                ))}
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
                    onClick={() => openFinding(assertion)}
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
                      {(() => {
                        // Only on the Errors tab: the history is of failures, and a warning's
                        // UUID would find nothing in it.
                        if (tab !== 'errors' || !assertion.uuid) return null;
                        const streak = failingSince?.[assertion.uuid];
                        const label = failingSinceLabel(streak);
                        if (!streak || !label) return null;
                        return (
                          <Tooltip
                            title={`First failed in build ${streak.sinceRunId.slice(-5)}${streak.atLeast ? ', or earlier: the count stops at the oldest build read' : ''}`}
                          >
                            <Chip
                              size="small"
                              variant="outlined"
                              color="error"
                              label={label}
                              sx={{ height: 20, flexShrink: 0 }}
                            />
                          </Tooltip>
                        );
                      })()}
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
        </Box>
      </Stack>

      {changeOpen === 'fixed' && fixed && fixed.length > 0 && (
        <RvfAssertionsDialog
          assertions={fixed}
          title="fixed since the previous run"
          caption="Failing in the previous run, no longer failing in this one. Counts are that run's."
          tone="success"
          countSuffix="cleared"
          previousBuildNumber={diff.previous?.runId.slice(-5)}
          groupsOf={assertion =>
            groupsForAssertion(
              assertionGroups,
              assertion.uuid,
              // The groups the *previous* run used: these assertions did not run in this one.
              previousReport?.groups ?? report?.groups ?? [],
            )
          }
          onClose={() => setChangeOpen(undefined)}
        />
      )}

      {changeOpen === 'new' && newFailures.length > 0 && (
        <RvfAssertionsDialog
          assertions={newFailures}
          title="newly failing"
          caption="Not failing in the previous run, failing in this one."
          tone="error"
          previousBuildNumber={diff.previous?.runId.slice(-5)}
          groupsOf={assertion =>
            groupsForAssertion(
              assertionGroups,
              assertion.uuid,
              report?.groups ?? [],
            )
          }
          // Unlike the fixed ones, these are still failing, so each has rows to look at. The
          // dialog closes on the way so the reader is not left with two layers open.
          onOpen={assertion => {
            setChangeOpen(undefined);
            setTab('errors');
            openFinding(assertion);
          }}
          onClose={() => setChangeOpen(undefined)}
        />
      )}

      {opened && selected && (
        <RvfFailureDrawer
          assertion={opened}
          severity={tab === 'errors' ? 'error' : 'warning'}
          runId={selected.runId}
          buildNumber={selected.runId.slice(-5)}
          storageLocation={selected.storageLocation}
          source={source}
          groups={groupsForAssertion(
            assertionGroups,
            opened.uuid,
            report?.groups ?? [],
          )}
          onClose={closeFinding}
        />
      )}
    </>
  );
};

export default RvfDailyBuild;
