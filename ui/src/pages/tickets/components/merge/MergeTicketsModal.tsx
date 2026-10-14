import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  Grid,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { LoadingButton } from '@mui/lab';
import { useEffect, useMemo, useState } from 'react';
import BaseModal from '../../../../components/modal/BaseModal';
import BaseModalBody from '../../../../components/modal/BaseModalBody';
import BaseModalFooter from '../../../../components/modal/BaseModalFooter';
import BaseModalHeader from '../../../../components/modal/BaseModalHeader';
import WarningModal from '../../../../themes/overrides/WarningModal';
import {
  Ticket,
  TicketMergeFieldSource,
} from '../../../../types/tickets/ticket';
import {
  removeHtmlTags,
  truncateString,
} from '../../../../utils/helpers/stringUtils';
import {
  useMergeTicketPair,
  useTicketMergePair,
} from '../../../../hooks/api/tickets/useMergeTicketPair';
import AdditionalFieldValueCard from '../../individual/components/AdditionalFieldValueCard';
import MergeAdditionalFieldChoice from './MergeAdditionalFieldChoice';
import {
  additionalFieldConflicts,
  buildMergeRequest,
  canRetain,
  computeAdditionalFieldMerge,
  defaultMergeDirection,
  describeMergeBlockers,
  directionFor,
  findMergeBlockers,
  previewMergedExternalRequestors,
  previewMergedLabels,
  ticketsAreAssociated,
} from './helpers/ticketMerge';

interface MergeTicketsModalProps {
  open: boolean;
  /**
   * Ticket numbers rather than the selected rows: the backlog rows carry none of the content the
   * preview needs, so taking numbers makes the full re-fetch unavoidable by construction.
   */
  ticketNumbers: [string, string];
  handleClose: () => void;
  onMerged: (discardedTicketNumber: string) => void;
}

const COMMENTS_SHOWN_BY_DEFAULT = 5;

export default function MergeTicketsModal({
  open,
  ticketNumbers,
  handleClose,
  onMerged,
}: MergeTicketsModalProps) {
  const { ticketA, ticketB, isLoading, isError } = useTicketMergePair(
    ticketNumbers[0],
    ticketNumbers[1],
  );

  const [retainedId, setRetainedId] = useState<number | undefined>(undefined);
  const [transferAttachments, setTransferAttachments] = useState(true);
  const [choices, setChoices] = useState<
    Record<string, TicketMergeFieldSource>
  >({});
  const [showAllComments, setShowAllComments] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const mergeMutation = useMergeTicketPair();

  // Seeded once both tickets load, and only while unset, so a background refetch cannot stomp a
  // direction the user chose.
  useEffect(() => {
    if (ticketA && ticketB && retainedId === undefined) {
      setRetainedId(defaultMergeDirection(ticketA, ticketB).retained.id);
    }
  }, [ticketA, ticketB, retainedId]);

  const direction = useMemo(() => {
    if (!ticketA || !ticketB || retainedId === undefined) {
      return undefined;
    }
    return directionFor(ticketA, ticketB, retainedId);
  }, [ticketA, ticketB, retainedId]);

  const retained = direction?.retained;
  const discarded = direction?.discarded;

  const entries = useMemo(
    () => computeAdditionalFieldMerge(retained, discarded),
    [retained, discarded],
  );
  const conflicts = useMemo(() => additionalFieldConflicts(entries), [entries]);
  const carriedAcross = useMemo(
    () => entries.filter(entry => entry.outcome === 'CARRIED_ACROSS'),
    [entries],
  );
  const blockers = useMemo(() => findMergeBlockers(discarded), [discarded]);
  const mergedLabels = useMemo(
    () => previewMergedLabels(retained, discarded),
    [retained, discarded],
  );
  const mergedRequestors = useMemo(
    () => previewMergedExternalRequestors(retained, discarded),
    [retained, discarded],
  );
  const alreadyAssociated = useMemo(
    () => ticketsAreAssociated(retained, discarded),
    [retained, discarded],
  );

  // "Default to the retained ticket's value" means something different after a flip, so a direction
  // change clears every choice rather than silently re-pointing them at the other ticket.
  useEffect(() => {
    setChoices({});
  }, [retainedId]);

  const comments = discarded?.comments ?? [];
  const attachments = discarded?.attachments ?? [];
  const visibleComments = showAllComments
    ? comments
    : comments.slice(0, COMMENTS_SHOWN_BY_DEFAULT);

  const blocked = blockers.length > 0 || !canRetain(retained);
  const canMerge =
    !isLoading && !isError && direction !== undefined && !blocked;

  const handleMerge = () => {
    if (!retained || !discarded) {
      return;
    }
    mergeMutation.mutate(
      {
        retained,
        discarded,
        request: buildMergeRequest({
          retained,
          discarded,
          entries,
          choices,
          transferAttachments,
        }),
      },
      {
        onSuccess: () => {
          setConfirmOpen(false);
          onMerged(discarded.ticketNumber);
        },
        onError: () => {
          setConfirmOpen(false);
        },
      },
    );
  };

  const directionCard = (ticket: Ticket, keeping: boolean) => (
    <Grid item xs={12} md={6}>
      <Box
        sx={{
          border: '2px solid',
          borderColor: keeping ? 'success.main' : 'error.main',
          borderRadius: 1,
          padding: '0.75em',
          height: '100%',
        }}
      >
        <Typography variant="caption" fontWeight="bold">
          {keeping ? 'Keeping' : 'Deleting'}
        </Typography>
        <Typography variant="subtitle2">{ticket.ticketNumber}</Typography>
        <Typography variant="body2">{ticket.title}</Typography>
        <Typography variant="caption" color="text.secondary">
          Created {new Date(Date.parse(ticket.created)).toLocaleDateString()}
          {ticket.state?.label ? ` · ${ticket.state.label}` : ''}
        </Typography>
      </Box>
    </Grid>
  );

  return (
    <>
      <BaseModal
        id="ticket-merge-modal"
        open={open}
        handleClose={mergeMutation.isPending ? undefined : handleClose}
        sx={{ width: '960px', maxWidth: '95vw' }}
      >
        <BaseModalHeader title="Merge Tickets" />
        <BaseModalBody
          sx={{
            display: 'block',
            maxHeight: '70vh',
            maxWidth: 'unset',
            overflowY: 'auto',
            padding: '1em',
          }}
        >
          {isLoading && (
            <Stack alignItems="center" sx={{ padding: '2em' }}>
              <CircularProgress size={28} />
            </Stack>
          )}

          {isError && (
            <Alert severity="error">
              Could not load one of these tickets. Close this dialog and try
              again.
            </Alert>
          )}

          {!isLoading && !isError && retained && discarded && (
            <Stack direction="column" gap={2} data-testid="ticket-merge-modal">
              <Stack direction="column" gap={1}>
                <Typography variant="caption" fontWeight="bold">
                  Which ticket should be kept?
                </Typography>
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={retainedId}
                  onChange={(_event, value: number | null) => {
                    if (value !== null) {
                      setRetainedId(value);
                    }
                  }}
                >
                  {[ticketA, ticketB].map(
                    candidate =>
                      candidate && (
                        <ToggleButton
                          key={candidate.id}
                          value={candidate.id}
                          disabled={!canRetain(candidate)}
                          data-testid={`ticket-merge-retain-${candidate.ticketNumber}`}
                        >
                          Keep {candidate.ticketNumber}
                        </ToggleButton>
                      ),
                  )}
                </ToggleButtonGroup>
                {(!canRetain(ticketA) || !canRetain(ticketB)) && (
                  <Typography variant="caption" color="text.secondary">
                    A closed ticket can be merged away, but cannot be the ticket
                    that is kept.
                  </Typography>
                )}
              </Stack>

              <Grid container spacing={2}>
                {directionCard(retained, true)}
                {directionCard(discarded, false)}
              </Grid>

              {blockers.length > 0 && (
                <Alert
                  severity="error"
                  data-testid="ticket-merge-blocked-alert"
                >
                  <AlertTitle>This merge is blocked</AlertTitle>
                  {describeMergeBlockers(blockers, discarded.ticketNumber)}
                </Alert>
              )}

              {alreadyAssociated && (
                <Alert severity="warning">
                  These tickets are linked to each other. The link will be
                  removed along with {discarded.ticketNumber}.
                </Alert>
              )}

              {mergeMutation.isError && (
                <Alert severity="error" data-testid="ticket-merge-error-alert">
                  <AlertTitle>The merge did not complete</AlertTitle>
                  Nothing was changed. See the error message for what is in the
                  way.
                </Alert>
              )}

              <Divider />

              <Stack
                direction="column"
                gap={1}
                data-testid="ticket-merge-comments"
              >
                <Typography variant="subtitle2" fontWeight="bold">
                  Comments ({comments.length}
                  {discarded.description ? ' + description' : ''})
                </Typography>
                {comments.length === 0 && !discarded.description && (
                  <Typography variant="caption" color="text.secondary">
                    Nothing to transfer.
                  </Typography>
                )}
                {/* One plain-text line each, deliberately: rendering a rich-text editor per
                    comment would spin up dozens of them inside the dialog. */}
                {visibleComments.map(comment => (
                  <Typography key={comment.id} variant="caption">
                    {comment.createdBy} &middot;{' '}
                    {truncateString(removeHtmlTags(comment.text), 120)}
                  </Typography>
                ))}
                {comments.length > COMMENTS_SHOWN_BY_DEFAULT &&
                  !showAllComments && (
                    <Button
                      size="small"
                      onClick={() => setShowAllComments(true)}
                      sx={{ alignSelf: 'flex-start' }}
                    >
                      Show all ({comments.length})
                    </Button>
                  )}
                {discarded.description && (
                  <Typography variant="caption" fontStyle="italic">
                    Description (added as a comment):{' '}
                    {truncateString(removeHtmlTags(discarded.description), 120)}
                  </Typography>
                )}
              </Stack>

              <Divider />

              <Stack
                direction="column"
                gap={1}
                data-testid="ticket-merge-attachments"
              >
                <Typography variant="subtitle2" fontWeight="bold">
                  Attachments ({attachments.length})
                </Typography>
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={transferAttachments}
                      onChange={event =>
                        setTransferAttachments(event.target.checked)
                      }
                      data-testid="ticket-merge-transfer-attachments"
                    />
                  }
                  label={
                    <Typography variant="caption">
                      Transfer attachments to {retained.ticketNumber}
                    </Typography>
                  }
                />
                {!transferAttachments && attachments.length > 0 && (
                  <Typography variant="caption" color="error">
                    {attachments.length} attachment(s) will be deleted with{' '}
                    {discarded.ticketNumber}.
                  </Typography>
                )}
                {attachments.map(attachment => (
                  <Typography key={attachment.id} variant="caption">
                    {attachment.filename}
                  </Typography>
                ))}
              </Stack>

              <Divider />

              <Stack direction="column" gap={1}>
                <Typography variant="subtitle2" fontWeight="bold">
                  Labels
                </Typography>
                <Stack direction="row" gap={1} flexWrap="wrap">
                  {mergedLabels.map(label => (
                    <Chip
                      key={label.value.id}
                      size="small"
                      label={
                        label.isNew
                          ? `${label.value.name} (new)`
                          : label.value.name
                      }
                      variant={label.isNew ? 'filled' : 'outlined'}
                    />
                  ))}
                  {mergedLabels.length === 0 && (
                    <Typography variant="caption" color="text.secondary">
                      None.
                    </Typography>
                  )}
                </Stack>
              </Stack>

              <Stack direction="column" gap={1}>
                <Typography variant="subtitle2" fontWeight="bold">
                  Requesters
                </Typography>
                <Stack direction="row" gap={1} flexWrap="wrap">
                  {mergedRequestors.map(requestor => (
                    <Chip
                      key={requestor.value.externalRequestorId}
                      size="small"
                      label={`${requestor.value.name}${
                        requestor.value.dateRequested
                          ? ` · ${requestor.value.dateRequested}`
                          : ''
                      }${requestor.isNew ? ' (new)' : ''}`}
                      variant={requestor.isNew ? 'filled' : 'outlined'}
                    />
                  ))}
                  {mergedRequestors.length === 0 && (
                    <Typography variant="caption" color="text.secondary">
                      None.
                    </Typography>
                  )}
                </Stack>
              </Stack>

              <Divider />

              <Stack direction="column" gap={1}>
                <Typography variant="subtitle2" fontWeight="bold">
                  Additional fields
                </Typography>

                {conflicts.length > 0 && (
                  <>
                    <Typography variant="caption" color="text.secondary">
                      Both tickets hold a value for these. Choose which to keep.
                    </Typography>
                    {conflicts.map(entry => (
                      <MergeAdditionalFieldChoice
                        key={entry.typeName}
                        entry={entry}
                        retainedTicketNumber={retained.ticketNumber}
                        discardedTicketNumber={discarded.ticketNumber}
                        value={choices[entry.typeName] ?? 'RETAINED'}
                        onChange={source =>
                          setChoices(current => ({
                            ...current,
                            [entry.typeName]: source,
                          }))
                        }
                      />
                    ))}
                  </>
                )}

                {carriedAcross.length > 0 && (
                  <>
                    <Typography variant="caption" color="text.secondary">
                      Carried across from {discarded.ticketNumber}:
                    </Typography>
                    <Stack direction="row" gap={1} flexWrap="wrap">
                      {carriedAcross.map(
                        entry =>
                          entry.discardedValue && (
                            <AdditionalFieldValueCard
                              key={entry.typeName}
                              value={entry.discardedValue}
                              testId={`ticket-merge-field-carried-${entry.typeName}`}
                            />
                          ),
                      )}
                    </Stack>
                  </>
                )}

                {conflicts.length === 0 && carriedAcross.length === 0 && (
                  <Typography variant="caption" color="text.secondary">
                    Nothing to transfer.
                  </Typography>
                )}
              </Stack>
            </Stack>
          )}
        </BaseModalBody>

        <BaseModalFooter
          startChildren={
            discarded ? (
              <Typography variant="caption" color="error">
                {discarded.ticketNumber} will be deleted. This cannot be undone.
              </Typography>
            ) : (
              <div />
            )
          }
          endChildren={
            <Stack direction="row" gap={1}>
              <Button
                color="error"
                variant="text"
                disabled={mergeMutation.isPending}
                onClick={handleClose}
                data-testid="ticket-merge-cancel"
              >
                Cancel
              </Button>
              <LoadingButton
                variant="contained"
                loading={mergeMutation.isPending}
                disabled={!canMerge}
                onClick={() => setConfirmOpen(true)}
                data-testid="ticket-merge-confirm"
              >
                Merge tickets
              </LoadingButton>
            </Stack>
          }
        />
      </BaseModal>

      <WarningModal
        open={confirmOpen}
        handleClose={
          mergeMutation.isPending ? undefined : () => setConfirmOpen(false)
        }
        content={
          discarded && retained
            ? `Merge ${discarded.ticketNumber} into ${retained.ticketNumber}? ${discarded.ticketNumber} will be deleted. This action cannot be undone.`
            : ''
        }
        handleAction={handleMerge}
        disabled={mergeMutation.isPending}
        action="Merge Tickets"
        reverseAction="Return To Screen"
      />
    </>
  );
}
