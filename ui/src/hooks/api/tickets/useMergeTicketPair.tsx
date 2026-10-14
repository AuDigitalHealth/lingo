import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { enqueueSnackbar } from 'notistack';
import { useMemo } from 'react';
import TicketsService from '../../../api/TicketsService';
import { Ticket, TicketMergeRequest } from '../../../types/tickets/ticket';
import useTicketStore from '../../../stores/TicketStore';
import {
  getTicketBulkProductActionsByTicketIdOptions,
  getTicketByTicketNumberOptions,
  getTicketProductsByTicketIdOptions,
} from './useTicketById';

interface TicketMergePair {
  ticketA?: Ticket;
  ticketB?: Ticket;
  isLoading: boolean;
  isError: boolean;
}

/**
 * Fetches both tickets in full for the merge preview.
 *
 * The backlog rows are TicketBacklogDto-shaped and carry no comments, attachments, additional
 * fields or products, so the preview cannot be built from the selection. This deliberately uses the
 * exported query options rather than useTicketByTicketNumber, which mutates its result in place and
 * pushes it into the Zustand store - a preview should not have store side effects.
 *
 * Products and bulk actions are fetched for both tickets, not just the one currently marked for
 * deletion, so flipping the direction re-evaluates the blockers without another round trip.
 */
export function useTicketMergePair(
  ticketNumberA: string | undefined,
  ticketNumberB: string | undefined,
): TicketMergePair {
  const ticketQueries = useQueries({
    queries: [
      {
        ...getTicketByTicketNumberOptions(ticketNumberA),
        enabled: !!ticketNumberA,
      },
      {
        ...getTicketByTicketNumberOptions(ticketNumberB),
        enabled: !!ticketNumberB,
      },
    ],
  });

  const [ticketAResult, ticketBResult] = ticketQueries;
  const rawA = ticketAResult.data;
  const rawB = ticketBResult.data;

  const productQueries = useQueries({
    queries: [
      {
        ...getTicketProductsByTicketIdOptions(rawA?.id.toString()),
        enabled: rawA?.id !== undefined,
      },
      {
        ...getTicketProductsByTicketIdOptions(rawB?.id.toString()),
        enabled: rawB?.id !== undefined,
      },
      {
        ...getTicketBulkProductActionsByTicketIdOptions(rawA?.id.toString()),
        enabled: rawA?.id !== undefined,
      },
      {
        ...getTicketBulkProductActionsByTicketIdOptions(rawB?.id.toString()),
        enabled: rawB?.id !== undefined,
      },
    ],
  });

  const [productsA, productsB, bulkActionsA, bulkActionsB] = productQueries;

  const ticketA = useMemo(
    () =>
      rawA === undefined
        ? undefined
        : {
            ...rawA,
            products: productsA.data ?? [],
            bulkProductActions: bulkActionsA.data ?? [],
          },
    [rawA, productsA.data, bulkActionsA.data],
  );

  const ticketB = useMemo(
    () =>
      rawB === undefined
        ? undefined
        : {
            ...rawB,
            products: productsB.data ?? [],
            bulkProductActions: bulkActionsB.data ?? [],
          },
    [rawB, productsB.data, bulkActionsB.data],
  );

  return {
    ticketA,
    ticketB,
    isLoading:
      ticketQueries.some(query => query.isLoading) ||
      productQueries.some(query => query.isLoading),
    isError: ticketQueries.some(query => query.isError),
  };
}

interface MergeTicketPairArgs {
  retained: Ticket;
  discarded: Ticket;
  request: TicketMergeRequest;
}

/**
 * Merges one ticket into another.
 *
 * Named mergeTicketPair because TicketStore already owns `mergeTickets`, which means something
 * unrelated - folding updated tickets into store state.
 *
 * There is no onError snackbar on purpose: the axios interceptor already raises one for any
 * backend ProblemDetail, so a second would double-toast. The modal shows the failure inline
 * instead, which persists while the user reads a list of blocking products.
 */
export function useMergeTicketPair() {
  const queryClient = useQueryClient();
  const { deleteTicket } = useTicketStore();

  return useMutation({
    mutationFn: ({ request }: MergeTicketPairArgs) =>
      TicketsService.mergeTicketPair(request),
    onSuccess: (_merged, { retained, discarded }) => {
      deleteTicket(discarded.id);

      void queryClient.invalidateQueries({
        queryKey: ['ticket', retained.ticketNumber],
      });
      void queryClient.invalidateQueries({
        queryKey: ['ticketDto', retained.ticketNumber],
      });
      // The history key is a template string, not an array - invalidating it in any other shape
      // silently does nothing, and a merge always writes history.
      void queryClient.invalidateQueries({
        queryKey: [`ticket-history-${retained.ticketNumber}`],
      });

      // Removed rather than invalidated: the discarded ticket no longer exists, so a refetch
      // would 404.
      queryClient.removeQueries({
        queryKey: ['ticket', discarded.ticketNumber],
      });
      queryClient.removeQueries({
        queryKey: ['ticket-products', discarded.id.toString()],
      });
      queryClient.removeQueries({
        queryKey: ['ticket-bulk-product-actions', discarded.id.toString()],
      });
      queryClient.removeQueries({
        queryKey: ['ticket-association', discarded.id],
      });

      enqueueSnackbar(
        `Merged ${discarded.ticketNumber} into ${retained.ticketNumber}`,
        { variant: 'success', autoHideDuration: 5000 },
      );
    },
  });
}
