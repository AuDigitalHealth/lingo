import { useQuery } from '@tanstack/react-query';
import RvfService from '../../api/RvfService.ts';
import { parseRvfFailures, parseRvfReport } from '../../pages/rvf/rvfParser.ts';

/** The build list. Opened deliberately, so it refetches on mount rather than polling. */
export function useRvfRuns(limit = 20) {
  const { isLoading, data, error } = useQuery({
    queryKey: ['rvf-runs', limit],
    queryFn: () => RvfService.getRuns(limit),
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
export function useRvfReport(runId?: string, storageLocation?: string) {
  const { isLoading, data, error } = useQuery({
    queryKey: ['rvf-report', runId, storageLocation],
    queryFn: async () => {
      const raw = await RvfService.getReport(
        runId as string,
        storageLocation as string,
      );
      return parseRvfReport(raw, runId as string, storageLocation);
    },
    enabled: !!runId && !!storageLocation,
    staleTime: 30 * 60 * 1000,
  });
  return { reportLoading: isLoading, report: data, error };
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
) {
  const { isLoading, data, error } = useQuery({
    queryKey: ['rvf-failures', runId, storageLocation, assertionId],
    queryFn: async () => {
      const raw = await RvfService.getFailures(
        runId as string,
        storageLocation as string,
        assertionId,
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
