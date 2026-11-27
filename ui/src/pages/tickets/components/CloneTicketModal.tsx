import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { LoadingButton } from '@mui/lab';
import { useState } from 'react';
import BaseModal from '../../../components/modal/BaseModal';
import BaseModalBody from '../../../components/modal/BaseModalBody';
import BaseModalFooter from '../../../components/modal/BaseModalFooter';
import BaseModalHeader from '../../../components/modal/BaseModalHeader';
import { Ticket } from '../../../types/tickets/ticket';
import { useCloneTicket } from '../../../hooks/api/tickets/useCloneTicket';

/** Must match TicketCloneService.CLONED_TITLE_PREFIX on the server. */
export const CLONED_TITLE_PREFIX = 'Cloned - ';

/** ticket.title is varchar(255); must match TicketCloneService.TITLE_MAX_LENGTH. */
export const TITLE_MAX_LENGTH = 255;

interface CloneTicketModalProps {
  open: boolean;
  ticket: Ticket;
  handleClose: () => void;
  onCloned: (clone: Ticket) => void;
}

/**
 * Confirms cloning a ticket (issue #2083) and lets the author choose whether its attachments and
 * comments are copied too. Everything else on the ticket is always copied.
 */
export default function CloneTicketModal({
  open,
  ticket,
  handleClose,
  onCloned,
}: CloneTicketModalProps) {
  const [copyAttachments, setCopyAttachments] = useState(false);
  const [copyComments, setCopyComments] = useState(false);
  const defaultTitle = `${CLONED_TITLE_PREFIX}${ticket.title}`;
  // Only when the default title does not fit does the author get to edit it.
  const titleTooLong = defaultTitle.length > TITLE_MAX_LENGTH;
  const [title, setTitle] = useState(defaultTitle);
  const trimmedTitle = title.trim();
  const titleInvalid =
    titleTooLong &&
    (trimmedTitle === '' || trimmedTitle.length > TITLE_MAX_LENGTH);
  const cloneMutation = useCloneTicket();

  const attachments = ticket.attachments ?? [];
  const comments = ticket.comments ?? [];

  const handleClone = () => {
    cloneMutation.mutate(
      {
        source: ticket,
        request: {
          copyAttachments,
          copyComments,
          ...(titleTooLong ? { title: trimmedTitle } : {}),
        },
      },
      { onSuccess: clone => onCloned(clone) },
    );
  };

  return (
    <BaseModal
      id="ticket-clone-modal"
      open={open}
      handleClose={cloneMutation.isPending ? undefined : handleClose}
      sx={{ width: '600px', maxWidth: '95vw' }}
    >
      <BaseModalHeader title="Clone Ticket" />
      <BaseModalBody
        sx={{
          display: 'block',
          maxHeight: '70vh',
          maxWidth: 'unset',
          overflowY: 'auto',
          padding: '1em',
        }}
      >
        <Stack gap={2}>
          {titleTooLong ? (
            <>
              <Typography variant="body2">
                This creates a new ticket with the same details as{' '}
                {ticket.ticketNumber}, and links the two tickets.
              </Typography>
              <Alert severity="warning" data-testid="ticket-clone-title-alert">
                Adding &ldquo;{CLONED_TITLE_PREFIX.trim()}&rdquo; makes this
                title longer than {TITLE_MAX_LENGTH} characters, the most a
                ticket title can have. Shorten the new ticket&rsquo;s title
                below.
              </Alert>
              <TextField
                data-testid="ticket-clone-title"
                label="New ticket title"
                value={title}
                // A title is one line; the box only wraps so a long one can be read.
                onChange={e =>
                  setTitle(e.target.value.replace(/[\r\n]+/g, ' '))
                }
                error={titleInvalid}
                helperText={`${trimmedTitle.length} / ${TITLE_MAX_LENGTH} characters`}
                multiline
                fullWidth
                size="small"
              />
            </>
          ) : (
            <Typography variant="body2">
              This creates a new ticket called <strong>{defaultTitle}</strong>{' '}
              with the same details as {ticket.ticketNumber}, and links the two
              tickets.
            </Typography>
          )}
          <Typography variant="body2" color="text.secondary">
            Products and the task association are not copied.
          </Typography>

          <Box>
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={copyAttachments}
                  disabled={attachments.length === 0}
                  onChange={e => setCopyAttachments(e.target.checked)}
                  data-testid="ticket-clone-copy-attachments"
                />
              }
              label={`Copy attachments (${attachments.length})`}
            />
            {copyAttachments && (
              <Stack sx={{ paddingLeft: 4 }}>
                {attachments.map(attachment => (
                  <Typography key={attachment.id} variant="caption">
                    {attachment.filename}
                  </Typography>
                ))}
              </Stack>
            )}
          </Box>

          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={copyComments}
                disabled={comments.length === 0}
                onChange={e => setCopyComments(e.target.checked)}
                data-testid="ticket-clone-copy-comments"
              />
            }
            label={`Copy comments (${comments.length})`}
          />

          {cloneMutation.isError && (
            <Alert severity="error" data-testid="ticket-clone-error-alert">
              <AlertTitle>The ticket was not cloned</AlertTitle>
              Nothing was created. See the error message for the reason.
            </Alert>
          )}
        </Stack>
      </BaseModalBody>
      <BaseModalFooter
        startChildren={<div />}
        endChildren={
          <Stack direction="row" gap={1}>
            <Button
              color="error"
              variant="text"
              disabled={cloneMutation.isPending}
              onClick={handleClose}
              data-testid="ticket-clone-cancel"
            >
              Cancel
            </Button>
            <LoadingButton
              variant="contained"
              loading={cloneMutation.isPending}
              disabled={titleInvalid}
              onClick={handleClone}
              data-testid="ticket-clone-confirm"
            >
              Clone Ticket
            </LoadingButton>
          </Stack>
        }
      />
    </BaseModal>
  );
}
