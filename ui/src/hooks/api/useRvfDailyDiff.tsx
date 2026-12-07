import { useMemo } from 'react';
import { useRvfRuns } from './useRvf';
import { isRunSeries, RvfSource } from '../../types/rvf';
import { RvfRun } from '../../types/rvf';

/**
 * How one daily build compares with the run before it.
 *
 * <p>The comparison is the useful part: eight failures means little on its own, where two more
 * than the run before means something changed. Every build has a predecessor, so this answers for
 * whichever one is being looked at rather than only the newest.
 *
 * <p>Only completed runs take part. One that failed or is still going carries no counts, and
 * skipping past it keeps the comparison like against like - the run before is the last one that
 * actually produced a result, not merely the one that started before it.
 */
export interface RvfDailyDiff {
  /** The run being compared, which is the newest when none was asked for. */
  current?: RvfRun;
  /** The completed run before it, if there is one. */
  previous?: RvfRun;
  /** Positive is worse. Absent when there is no earlier completed run. */
  failuresChange?: number;
  warningsChange?: number;
}

const completed = (run: RvfRun) =>
  run.state?.toUpperCase() === 'COMPLETE' &&
  run.totalFailures !== undefined &&
  run.totalFailures !== null;

const change = (now?: number | null, before?: number | null) =>
  now === undefined || now === null || before === undefined || before === null
    ? undefined
    : now - before;

export function useRvfDailyDiff(
  runId?: string,
  source: RvfSource = 'DAILY_BUILD',
): RvfDailyDiff {
  const { runs } = useRvfRuns(10, source);

  return useMemo(() => {
    // The server has already narrowed the list to this source, so no filtering by kind is wanted
    // here - doing it again would drop every production run, which carries kind RELEASE, and
    // leave that tab with nothing to compare. A project validation still stands alone: the
    // Authoring Platform gives the current one and no history to put it against.
    const finished = (runs ?? []).filter(completed);

    const index = runId ? finished.findIndex(run => run.runId === runId) : 0;
    if (index < 0) return {};

    const current = finished[index];
    // Only a series has a run before this one worth comparing with. SI validation lists one run
    // per project side by side, and custom runs are each against a package of their own, so the
    // run next to this one validated something else.
    const previous = isRunSeries(source) ? finished[index + 1] : undefined;
    if (!current) return {};

    return {
      current,
      previous,
      failuresChange: change(current.totalFailures, previous?.totalFailures),
      warningsChange: change(current.totalWarnings, previous?.totalWarnings),
    };
  }, [runs, runId, source]);
}
