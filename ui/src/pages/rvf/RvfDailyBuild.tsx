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
  ButtonGroup,
  Chip,
  Divider,
  Grid,
  InputAdornment,
  LinearProgress,
  Skeleton,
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
  useRvfLatestRuns,
  useRvfReport,
  useRvfRuns,
  useRvfSources,
} from '../../hooks/api/useRvf';
import {
  compareFailures,
  groupsForAssertion,
  runLabel,
  sinceRank,
  sortFindings,
  SortKey,
} from './rvfParser';
import { useRvfDailyDiff } from '../../hooks/api/useRvfDailyDiff';
import { RvfAssertion, RvfRun, RvfSource } from '../../types/rvf';
import RvfFailureDrawer from './components/RvfFailureDrawer';
import RvfFailingSinceCell from './components/RvfFailingSinceCell';
import RvfRunDetails from './components/RvfRunDetails';
import useApplicationConfigStore from '../../stores/ApplicationConfigStore';

/**
 * The findings table's columns, shared by the header and every row so they line up: type,
 * assertion, failing since, groups, failures, the open chevron. The assertion takes what is left
 * and wraps within it; minmax(0, ...) lets it shrink below its longest word's width.
 */
const FINDINGS_COLUMNS = '90px minmax(0, 1fr) 180px 220px 130px 40px';

/** "45 s", "23 min", "1 h 5 min" - how long a validation run took. */
const durationLabel = (seconds: number): string => {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest > 0 ? ` ${rest} min` : ''}`;
};

/** Rows shaped like the findings table's, held in its place while the build is being read. */
const FindingsSkeleton = () => (
  <>
    {[0, 1, 2, 3].map(row => (
      <Box key={row}>
        <Divider />
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: FINDINGS_COLUMNS,
            alignItems: 'center',
            gap: 1,
            px: 2,
            py: 1.5,
          }}
        >
          <Skeleton variant="rounded" width={40} height={22} />
          <Skeleton variant="text" width="80%" />
          <Box>
            <Skeleton variant="rounded" width={92} height={12} />
            <Skeleton variant="text" width={120} sx={{ fontSize: '0.7rem' }} />
          </Box>
          <Skeleton variant="rounded" width={70} height={22} />
          <Skeleton variant="rounded" width={100} height={22} />
          <span />
        </Box>
      </Box>
    ))}
  </>
);

/**
 * The count on a source's tab: its newest run's failures, or its warnings where nothing failed,
 * or nothing at all for a clean run - a zero badge would draw the eye to the one tab that does
 * not need it.
 */
const sourceBadge = (
  run?: RvfRun,
): { count: number; title: string; color: string } | undefined => {
  if (!run) return undefined;
  const failures = run.totalFailures ?? 0;
  if (failures > 0) {
    return {
      count: failures,
      title: `${failures} failed`,
      color: 'error.main',
    };
  }
  const warnings = run.totalWarnings ?? 0;
  if (warnings > 0) {
    return {
      count: warnings,
      title: `${warnings} ${warnings === 1 ? 'warning' : 'warnings'}`,
      color: 'warning.dark',
    };
  }
  return undefined;
};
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
const Change = ({
  change,
  compared = true,
}: {
  change?: number;
  /** False where runs are not a series, so there is nothing to compare by design. */
  compared?: boolean;
}) => {
  if (change === undefined) {
    return (
      <Typography variant="caption" color="text.secondary">
        {compared
          ? 'no earlier run to compare'
          : 'not compared: each run validates its own package'}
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
  CUSTOM_BUILD: {
    label: 'Custom build',
    cadence: 'Run on request',
    server: 'AU RVF server',
  },
  SI_VALIDATION: {
    label: 'SI validation',
    cadence: 'On request',
    server: 'SNOMED International RVF server',
  },
};

/**
 * The project an SI validation run belongs to, which the server sends where a run's groups would
 * be. Undefined for every other run.
 */
const projectOf = (run?: RvfRun): string | undefined =>
  run?.kind === 'PROJECT' ? run.groups : undefined;

/**
 * A run in the selector strip: when it ran, its run ID, and how it went. An SI validation
 * run is also labelled with its project, since several projects' runs sit side by side.
 */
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
      minWidth: 168,
      cursor: 'pointer',
      borderRadius: 1,
      border: '1px solid',
      borderColor: selected ? 'primary.main' : 'divider',
      bgcolor: selected ? 'primary.lighter' : 'background.paper',
      '&:hover': { borderColor: 'primary.main' },
    }}
  >
    {projectOf(run) && (
      <Typography variant="subtitle2" fontWeight={700}>
        {projectOf(run)}
      </Typography>
    )}
    <Typography variant="body2" color="text.secondary">
      {label}
    </Typography>
    {/* Whole, not its last few digits: the run ID is what the validation server and every link
        know a run by, and a shortened one cannot be searched for or pasted anywhere. */}
    <Typography
      variant="caption"
      color="primary.main"
      sx={{ display: 'block', fontFamily: 'monospace', fontWeight: 600 }}
    >
      Run {run.runId}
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

const RvfDailyBuild = () => {
  const queryClient = useQueryClient();
  const zone = useApplicationConfigStore().applicationConfig?.timezone;
  const [searchParams, setSearchParams] = useSearchParams();
  const { sources, sourcesLoading } = useRvfSources();
  const latestRuns = useRvfLatestRuns(sources);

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
  const { report: previousReport, reportLoading: previousReportLoading } =
    useRvfReport(diff.previous?.runId, diff.previous?.storageLocation, source);

  // How long each failure has been standing. Asked for apart from the report so the findings draw
  // at once and the tags fill in when the server has counted back through earlier builds.
  const { failingSince, failingSinceLoading } = useRvfFailingSince(
    selected?.runId,
    source,
  );
  // The warnings tab's own history. Asked for alongside the errors', not when the tab is opened:
  // it comes from the same cached report reads on the server so costs next to nothing, and
  // waiting for the tab would bring back the late-arriving column the page is built to avoid.
  const {
    failingSince: warningSince,
    failingSinceLoading: warningSinceLoading,
  } = useRvfFailingSince(selected?.runId, source, 'warnings');

  // The build is drawn once everything about it is in - its report, the one before it that the
  // new and fixed counts come from, and both histories - rather than piece by piece. Parts
  // arriving at different moments read as the page changing under the reader. A part that fails
  // stops being loading, so a broken one cannot hold the rest back for good.
  const buildLoading =
    !!selected &&
    (reportLoading ||
      previousReportLoading ||
      failingSinceLoading ||
      warningSinceLoading);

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

  // The same for warnings, for the NEW mark on the warnings tab. Only the new set is wanted: the
  // Errors card's new and fixed counts are about failures.
  const newlyWarning = useMemo(
    () =>
      report
        ? compareFailures(report.warnings, previousReport?.warnings)
            .newlyFailing
        : new Set<string>(),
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

    // Each tab against its own new set and history: the warnings tab ordered by which failures
    // are new put its own new warnings anywhere.
    const isNew = tab === 'errors' ? newlyFailing : newlyWarning;
    const history = tab === 'errors' ? failingSince : warningSince;
    const sinceOf = (a: RvfAssertion) =>
      a.uuid === undefined
        ? undefined
        : sinceRank(isNew.has(a.uuid), history?.[a.uuid]);

    return sortFindings(matching, sort, isNew, groupsOf, sinceOf);
  }, [
    report,
    tab,
    search,
    assertionGroups,
    sort,
    newlyFailing,
    newlyWarning,
    failingSince,
    warningSince,
  ]);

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
          {/* Joined, with each newest run's count on it, so which source needs looking at shows
              without opening each in turn. */}
          {(sources?.length ?? 0) > 1 && (
            <ButtonGroup variant="outlined">
              {sources?.map(each => {
                const badge = sourceBadge(latestRuns[each]);
                return (
                  <Button
                    key={each}
                    variant={each === source ? 'contained' : 'outlined'}
                    onClick={() => chooseSource(each)}
                    sx={{ textTransform: 'none', fontWeight: 600, px: 2 }}
                  >
                    {SOURCES[each].label}
                    {badge && (
                      <Tooltip title={badge.title}>
                        <Box
                          component="span"
                          sx={{
                            ml: 1,
                            minWidth: 20,
                            height: 20,
                            px: 0.75,
                            borderRadius: 10,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            color: 'common.white',
                            bgcolor: badge.color,
                          }}
                        >
                          {badge.count}
                        </Box>
                      </Tooltip>
                    )}
                  </Button>
                );
              })}
            </ButtonGroup>
          )}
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
                {projectOf(selected) && ` · ${projectOf(selected)}`}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Release Validation Framework
              </Typography>
              {source && (
                // Which server answered. Three of the four sources come from one server and the
                // fourth from another, and the run numbers look alike, so nothing else on the
                // page would say which was read.
                <Typography variant="caption" color="text.secondary">
                  {SOURCES[source].cadence} · {SOURCES[source].server}
                </Typography>
              )}
            </Box>
            {selected && (
              <Box sx={{ textAlign: 'right' }}>
                <Typography variant="body2" color="text.secondary">
                  Ran {runLabel(selected.endTime, zone)}
                  {/* How long it took comes from the report, so it waits with the rest of the
                      build rather than appearing on its own a moment later. */}
                  {!buildLoading &&
                    report?.timeTakenSeconds !== undefined &&
                    ` · ${durationLabel(report.timeTakenSeconds)}`}
                </Typography>
              </Box>
            )}
          </Stack>

          {/* The run ID, package and storage location of the open build, whole and copyable, where
              before they were a shortened build number, a trimmed package name and an unlabelled
              line of text. */}
          {/* Keyed by run, so a Copied tick on one run is not carried onto the next one opened. */}
          {selected && <RvfRunDetails key={selected.runId} run={selected} />}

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
                label={runLabel(run.endTime, zone)}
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

          {buildLoading ? (
            <Grid container spacing={2}>
              {['Status', 'Errors', 'Warnings', 'Passed'].map(label => (
                <Grid item xs={6} md={3} key={label}>
                  <SummaryCard label={label}>
                    <Skeleton
                      variant="text"
                      width="60%"
                      sx={{ fontSize: '2rem' }}
                    />
                  </SummaryCard>
                </Grid>
              ))}
            </Grid>
          ) : (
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
                  {report && (
                    <Change
                      change={diff.failuresChange}
                      compared={source !== 'CUSTOM_BUILD'}
                    />
                  )}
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
                  {report && (
                    <Change
                      change={diff.warningsChange}
                      compared={source !== 'CUSTOM_BUILD'}
                    />
                  )}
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
          )}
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
                        label={
                          buildLoading ? '…' : (report?.failures.length ?? 0)
                        }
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
                        label={
                          buildLoading ? '…' : (report?.warnings.length ?? 0)
                        }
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

            {buildLoading && <LinearProgress />}

            <Box sx={{ overflowX: 'auto' }}>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: FINDINGS_COLUMNS,
                  alignItems: 'center',
                  gap: 1,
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
                    [
                      'since',
                      tab === 'warnings' ? 'Warning since' : 'Failing since',
                    ],
                    ['groups', 'Groups'],
                    ['failures', 'Failures'],
                  ] as [SortKey, string][]
                ).map(([key, label]) => (
                  <Tooltip
                    key={key}
                    title={
                      sort?.by === key && sort.dir === 'desc'
                        ? 'Click to go back to newest first'
                        : key === 'since'
                          ? 'Sort with the most recent first'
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

              {!buildLoading && shown.length === 0 && (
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

              {buildLoading && <FindingsSkeleton />}
              {!buildLoading &&
                shown.map((assertion, index) => (
                  <Box key={assertion.uuid ?? index}>
                    <Divider />
                    <Box
                      onClick={() => openFinding(assertion)}
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: FINDINGS_COLUMNS,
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
                      {/* Wraps rather than running on: the long Drools and SQL assertion texts are
                        the ones most worth reading in full. */}
                      <Typography variant="body2" sx={{ minWidth: 0, pr: 2 }}>
                        {assertion.text ?? 'Untitled assertion'}
                      </Typography>
                      <Box>
                        {/* Each tab against its own history: a warning's UUID would find nothing in
                          the failures', and the reverse. Rows are only drawn once the whole build
                          is in, so there is no loading state to show here. */}
                        {assertion.uuid &&
                          (tab === 'errors' ? (
                            <RvfFailingSinceCell
                              kind="errors"
                              isNew={newlyFailing.has(assertion.uuid)}
                              streak={failingSince?.[assertion.uuid]}
                            />
                          ) : (
                            <RvfFailingSinceCell
                              kind="warnings"
                              isNew={newlyWarning.has(assertion.uuid)}
                              streak={warningSince?.[assertion.uuid]}
                            />
                          ))}
                      </Box>
                      <Stack spacing={0.5} alignItems="flex-start">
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
          previousRunId={diff.previous?.runId}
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
          previousRunId={diff.previous?.runId}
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
