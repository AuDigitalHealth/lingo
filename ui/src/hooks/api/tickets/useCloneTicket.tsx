import { useMutation, useQueryClient } from '@tanstack/react-query';
import { enqueueSnackbar } from 'notistack';
import TicketsService from '../../../api/TicketsService';
import { Ticket, TicketCloneRequest } from '../../../types/tickets/ticket';
import useTicketStore from '../../../stores/TicketStore';

interface CloneTicketArgs {
  source: Ticket;
  request: TicketCloneRequest;
}

/**
 * Clones a ticket (issue #2083). Failures are not toasted here: the axios interceptor already shows
 * the backend's problem detail, and the dialog shows its own inline alert.
 */
export function useCloneTicket() {
  const queryClient = useQueryClient();
  const { mergeTicket } = useTicketStore();

  return useMutation({
    mutationFn: ({ source, request }: CloneTicketArgs) =>
      TicketsService.cloneTicket(source.id, request),
    onSuccess: (clone, { source }) => {
      // The backlog lives in the store, not react-query, so the clone is added there directly.
      mergeTicket(clone);

      // The original gains an association to its clone.
      void queryClient.invalidateQueries({
        queryKey: ['ticket-association', source.id],
      });

      enqueueSnackbar(
        `Cloned ${source.ticketNumber} as ${clone.ticketNumber}`,
        { variant: 'success', autoHideDuration: 5000 },
      );
    },
  });
}
