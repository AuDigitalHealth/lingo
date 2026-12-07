import { useQueries, useQuery } from '@tanstack/react-query';
import RvfService from '../../api/RvfService.ts';
import { isRunSeries, RvfRun, RvfSource } from '../../types/rvf.ts';
import { parseRvfFailures, parseRvfReport } from '../../pages/rvf/rvfParser.ts';

/** The build list. Opened deliberately, so it refetches on mount rather than polling. */
/**
 * Which sources this deployment offers, in the order to present them.
 *
 * Configuration rather than content, so it is held for the session: a deployment does not gain a
 * validation server while someone is reading the page.
 */
export function useRvfSources() {
  const { isLoading, data, error } = useQuery({
    queryKey: ['rvf-sources'],
    queryFn: () => RvfService.getSources(),
    staleTime: Infinity,
  });
  return { sourcesLoading: isLoading, sources: data, error };
}

export function useRvfRuns(limit = 20, source?: RvfSource, enabled = true) {
  const { isLoading, data, error } = useQuery({
    // Keyed by source: each is a separate body of runs, and sharing a key would show one
    // source's builds under another's heading for as long as the cache held.
    queryKey: ['rvf-runs', limit, source],
    queryFn: () => RvfService.getRuns(limit, source),
    enabled,
    staleTime: 60 * 1000,
  });
  return { runsLoading: isLoading, runs: data, error };
}

/**
 * One run's report, parsed here rather than on the server.
 *
 * Kept for a while once fetched: a finished run's report does not change, and it is a large
 * document to pull twice.
 */
export function useRvfReport(
  runId?: string,
  storageLocation?: string,
  source?: RvfSource,
) {
  const { isLoading, data, error } = useQuery({
    queryKey: ['rvf-report', runId, storageLocation, source],
    queryFn: async () => {
      const raw = await RvfService.getReport(
        runId as string,
        storageLocation as string,
        source,
      );
      return parseRvfReport(raw, runId as string, storageLocation);
    },
    enabled: !!runId && !!storageLocation,
    staleTime: 30 * 60 * 1000,
  });
  return { reportLoading: isLoading, report: data, error };
}

/**
 * The newest run of each source, for the counts on the source tabs.
 *
 * Under the same key and limit as useRvfRuns(10, source), so the tab being shown shares the page's
 * own request and only the others cost one each.
 */
export function useRvfLatestRuns(
  sources?: RvfSource[],
): Partial<Record<RvfSource, RvfRun>> {
  const list = sources ?? [];
  const results = useQueries({
    queries: list.map(source => ({
      queryKey: ['rvf-runs', 10, source],
      queryFn: () => RvfService.getRuns(10, source),
      staleTime: 60 * 1000,
    })),
  });
  const latest: Partial<Record<RvfSource, RvfRun>> = {};
  list.forEach((source, index) => {
    const newest = results[index]?.data?.[0];
    if (newest) latest[source] = newest;
  });
  return latest;
}

/**
 * How long each assertion failing in a run has been failing.
 *
 * Kept a while: the answer for a finished run only changes if older history were to change, which
 * it does not. Only asked for a source whose runs form a series - not SI validation, which has one
 * run per project, nor custom runs, which are each against a package of their own.
 */
export function useRvfFailingSince(
  runId?: string,
  source?: RvfSource,
  kind: 'errors' | 'warnings' = 'errors',
) {
  const { data, isLoading } = useQuery({
    queryKey: ['rvf-failing-since', runId, source, kind],
    queryFn: () => RvfService.getFailingSince(runId as string, source, kind),
    enabled: !!runId && isRunSeries(source),
    staleTime: 30 * 60 * 1000,
  });
  // isLoading rather than isFetching: a refetch keeps the tags it has, so only the first answer
  // for a build is worth a placeholder.
  return { failingSince: data, failingSinceLoading: isLoading };
}

/**
 * Every failing row for one assertion, fetched only when asked for.
 *
 * `enabled` gates it so opening the page costs nothing; the rows are a separate call and most
 * assertions are never opened.
 */
export function useRvfFailures(
  runId?: string,
  storageLocation?: string,
  assertionId?: string,
  enabled = false,
  source?: RvfSource,
) {
  const { isLoading, data, error } = useQuery({
    queryKey: ['rvf-failures', runId, storageLocation, assertionId, source],
    queryFn: async () => {
      const raw = await RvfService.getFailures(
        runId as string,
        storageLocation as string,
        assertionId,
        source,
      );
      return parseRvfFailures(raw);
    },
    enabled: enabled && !!runId && !!storageLocation,
    staleTime: 30 * 60 * 1000,
  });
  return { failuresLoading: isLoading, failures: data, error };
}

/** Names for the affected concepts. Only asked for when the reader presses the button. */
export function useRvfConceptNames(conceptIds: string[], enabled = false) {
  const { isLoading, data } = useQuery({
    queryKey: ['rvf-concept-names', [...conceptIds].sort().join(',')],
    queryFn: () => RvfService.getConceptNames(conceptIds),
    enabled: enabled && conceptIds.length > 0,
    staleTime: 30 * 60 * 1000,
  });
  return { namesLoading: isLoading, names: data };
}

/**
 * The assertion corpus's group membership. One fetch for the whole page, held a long time: it is
 * the same answer for every run and changes only when a corpus is published.
 */
export function useRvfAssertionGroups() {
  const { data } = useQuery({
    queryKey: ['rvf-assertion-groups'],
    queryFn: () => RvfService.getAssertionGroups(),
    staleTime: 6 * 60 * 60 * 1000,
  });
  return { assertionGroups: data };
}
