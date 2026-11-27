import { ClipboardEvent, KeyboardEvent, useRef, useState } from 'react';
import BaseModal from '../../../components/modal/BaseModal';
import BaseModalBody from '../../../components/modal/BaseModalBody';
import BaseModalHeader from '../../../components/modal/BaseModalHeader';
import { Ticket, TicketDtoMinimal } from '../../../types/tickets/ticket';
import BaseModalFooter from '../../../components/modal/BaseModalFooter';
import {
  Alert,
  Button,
  IconButton,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { Add, Close } from '@mui/icons-material';
import TicketsService from '../../../api/TicketsService';
import { useSnackbar } from 'notistack';
import Loading from '../../../components/Loading';
import { Stack } from '@mui/system';
import { useNavigate } from 'react-router-dom';
import useTicketStore from '../../../stores/TicketStore';
import { splitPastedTitles, titlesToCreate } from './createTicketTitles';

interface CreateTicketModalProps {
  open: boolean;
  handleClose: () => void;
  title: string;
  // When set, the new ticket is handed back here instead of opening it.
  onCreated?: (ticket: Ticket) => Promise<void> | void;
  // Lets the author add more title rows and create several tickets at once (#2082).
  allowMultiple?: boolean;
}

interface TitleRow {
  key: number;
  title: string;
}

export default function CreateTicketModal({
  open,
  handleClose,
  title,
  onCreated,
  allowMultiple = false,
}: CreateTicketModalProps) {
  const nextKey = useRef(1);
  const [rows, setRows] = useState<TitleRow[]>([{ key: 0, title: '' }]);
  // The row to focus when it mounts: the one just added.
  const [focusKey, setFocusKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<string>();
  const [partialFailure, setPartialFailure] = useState<Ticket[]>();
  const { mergeTicket } = useTicketStore();

  const navigate = useNavigate();

  const { enqueueSnackbar } = useSnackbar();

  const titles = titlesToCreate(rows.map(row => row.title));

  const newRow = (title = ''): TitleRow => ({
    key: nextKey.current++,
    title,
  });

  const reset = () => {
    const first = newRow();
    setRows([first]);
    setFocusKey(first.key);
    setPartialFailure(undefined);
    setProgress(undefined);
  };

  const closeAndReset = () => {
    reset();
    handleClose();
  };

  const setRowTitle = (key: number, value: string) => {
    setRows(prev =>
      prev.map(row => (row.key === key ? { ...row, title: value } : row)),
    );
  };

  // Inserts rows after the given one and focuses the last of them.
  const insertAfter = (key: number, added: TitleRow[]) => {
    setRows(prev => {
      const index = prev.findIndex(row => row.key === key);
      return [...prev.slice(0, index + 1), ...added, ...prev.slice(index + 1)];
    });
    setFocusKey(added[added.length - 1].key);
  };

  const addRow = () => {
    const added = newRow();
    setRows(prev => [...prev, added]);
    setFocusKey(added.key);
  };

  const removeRow = (key: number) => {
    setRows(prev => prev.filter(row => row.key !== key));
  };

  const handleKeyDown = (event: KeyboardEvent, row: TitleRow) => {
    if (!allowMultiple || event.key !== 'Enter') return;
    event.preventDefault();
    insertAfter(row.key, [newRow()]);
  };

  // A pasted list becomes one row per line, so it is not squashed into one title.
  const handlePaste = (event: ClipboardEvent, row: TitleRow) => {
    if (!allowMultiple) return;
    const lines = splitPastedTitles(event.clipboardData.getData('text'));
    if (lines === undefined) return;
    event.preventDefault();
    if (lines.length === 0) return;
    if (row.title.trim() === '') {
      const [first, ...rest] = lines;
      setRowTitle(row.key, first);
      if (rest.length > 0)
        insertAfter(
          row.key,
          rest.map(t => newRow(t)),
        );
    } else {
      insertAfter(
        row.key,
        lines.map(t => newRow(t)),
      );
    }
  };

  const handleSubmit = async () => {
    const pending = rows.filter(row => row.title.trim() !== '');
    if (pending.length === 0) return;

    setLoading(true);
    setPartialFailure(undefined);
    const created: Ticket[] = [];
    try {
      // One at a time, so ticket numbers follow the order of the rows.
      for (const row of pending) {
        if (pending.length > 1) {
          setProgress(
            `Creating ticket ${created.length + 1} of ${pending.length}`,
          );
        }
        const dto: TicketDtoMinimal = { title: row.title.trim() };
        const ticket = await TicketsService.createTicket(dto);
        mergeTicket(ticket);
        created.push(ticket);
        // A created title leaves the form, so a retry after a failure does not create it twice.
        setRows(prev => prev.filter(r => r.key !== row.key));
      }
    } catch (error) {
      enqueueSnackbar(`Error creating ticket: ${String(error)}`, {
        variant: 'error',
      });
      if (created.length > 0) setPartialFailure(created);
      setRows(prev => (prev.length > 0 ? prev : [newRow()]));
      setProgress(undefined);
      setLoading(false);
      return;
    }

    setLoading(false);
    if (created.length === 1) {
      const [ticket] = created;
      if (onCreated) {
        await onCreated(ticket);
      } else {
        navigate(`individual/${ticket.ticketNumber}`);
      }
    } else {
      enqueueSnackbar(
        `Created ${created.length} tickets: ${created
          .map(ticket => ticket.ticketNumber)
          .join(', ')}`,
        { variant: 'success', autoHideDuration: 8000 },
      );
    }
    closeAndReset();
  };

  return (
    <BaseModal
      id="create-ticket-modal"
      open={open}
      handleClose={!loading ? closeAndReset : () => null}
      sx={{ minWidth: '400px', width: allowMultiple ? '500px' : undefined }}
    >
      <BaseModalHeader title={title} />
      <BaseModalBody sx={{ maxHeight: '60vh', overflowY: 'auto' }}>
        {loading ? (
          <Loading message={progress} />
        ) : (
          <Stack gap={1} sx={{ padding: '1em', width: '100%' }}>
            {partialFailure && (
              <Alert severity="warning" data-testid="create-ticket-partial">
                Created{' '}
                {partialFailure.map(ticket => ticket.ticketNumber).join(', ')}.
                The titles still listed were not created. Select Create to try
                them again.
              </Alert>
            )}
            {rows.map((row, index) => (
              <Stack
                key={row.key}
                direction="row"
                alignItems="flex-end"
                gap={1}
              >
                <TextField
                  data-testid={
                    index === 0
                      ? 'create-ticket-title'
                      : `create-ticket-title-${index}`
                  }
                  sx={{ width: '100%' }}
                  label="Title"
                  type="text"
                  value={row.title}
                  autoFocus={row.key === focusKey}
                  onChange={e => setRowTitle(row.key, e.target.value)}
                  onKeyDown={e => handleKeyDown(e, row)}
                  onPaste={e => handlePaste(e, row)}
                  variant="standard"
                />
                {allowMultiple && rows.length > 1 && (
                  <Tooltip title="Remove this title">
                    <IconButton
                      size="small"
                      aria-label="Remove this title"
                      data-testid={`create-ticket-remove-title-${index}`}
                      onClick={() => removeRow(row.key)}
                    >
                      <Close fontSize="small" />
                    </IconButton>
                  </Tooltip>
                )}
              </Stack>
            ))}
            {allowMultiple && (
              <Stack direction="row" alignItems="center" gap={1}>
                <Button
                  data-testid="create-ticket-add-title"
                  size="small"
                  startIcon={<Add />}
                  onClick={addRow}
                >
                  Add title
                </Button>
                <Typography variant="caption" color="text.secondary">
                  Or press Enter, or paste a list with one title per line.
                </Typography>
              </Stack>
            )}
          </Stack>
        )}
      </BaseModalBody>
      <BaseModalFooter
        startChildren={<></>}
        endChildren={
          <Button
            data-testid="create-ticket-submit"
            color="primary"
            size="small"
            variant="contained"
            onClick={() => void handleSubmit()}
            disabled={loading || titles.length === 0}
          >
            {titles.length > 1
              ? `Create ${titles.length} Tickets`
              : 'Create Ticket'}
          </Button>
        }
      />
    </BaseModal>
  );
}
