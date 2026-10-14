import { Button, Chip, Divider, Stack, Typography } from '@mui/material';
import { Dispatch, SetStateAction } from 'react';
import { Ticket } from '../../../../types/tickets/ticket';

interface MergeTicketsBarProps {
  tickets: Ticket[] | null;
  setSelectedTickets: Dispatch<SetStateAction<Ticket[] | null>>;
  onPreview: () => void;
  onExit: () => void;
}

const REQUIRED_SELECTION = 2;

/**
 * The strip shown under the backlog header while merge mode is on.
 *
 * The selected tickets are shown as chips rather than only as a count, because the grid's selection
 * is page-scoped: a ticket picked on page one keeps its place in the selection but has no visible
 * checkbox on page three. Without the chips, "2 of 2 selected" next to a single ticked row reads
 * like a bug, and there is no way to deselect the off-page one.
 */
export default function MergeTicketsBar({
  tickets,
  setSelectedTickets,
  onPreview,
  onExit,
}: MergeTicketsBarProps) {
  const selected = tickets ?? [];
  const ready = selected.length === REQUIRED_SELECTION;

  const deselect = (id: number) => {
    setSelectedTickets(current =>
      (current ?? []).filter(ticket => ticket.id !== id),
    );
  };

  return (
    <>
      <Divider />
      <Stack
        direction="row"
        sx={{ padding: '1em 0', alignItems: 'center', flexWrap: 'wrap' }}
        gap={2}
      >
        <Typography variant="body2" data-testid="backlog-merge-count">
          {ready
            ? `${selected.length} of ${REQUIRED_SELECTION} selected`
            : `Select two tickets to merge — ${selected.length} of ${REQUIRED_SELECTION} selected`}
        </Typography>

        <Stack direction="row" gap={1} flexWrap="wrap" sx={{ flexGrow: 1 }}>
          {selected.map(ticket => (
            <Chip
              key={ticket.id}
              size="small"
              label={ticket.ticketNumber}
              onDelete={() => deselect(ticket.id)}
              data-testid="backlog-merge-selected-ticket"
            />
          ))}
        </Stack>

        <Stack direction="row" gap={1}>
          <Button
            size="small"
            variant="text"
            onClick={onExit}
            data-testid="backlog-merge-cancel"
          >
            Cancel
          </Button>
          <Button
            size="small"
            variant="contained"
            disabled={!ready}
            onClick={onPreview}
            data-testid="backlog-merge-open"
          >
            Preview Merge
          </Button>
        </Stack>
      </Stack>
    </>
  );
}
