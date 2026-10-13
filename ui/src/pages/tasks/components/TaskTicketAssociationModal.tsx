import { useEffect, useState } from 'react';
import BaseModal from '../../../components/modal/BaseModal';
import BaseModalBody from '../../../components/modal/BaseModalBody';
import BaseModalHeader from '../../../components/modal/BaseModalHeader';
import { Ticket } from '../../../types/tickets/ticket';
import TicketAutocomplete from './TicketAutocomplete';
import BaseModalFooter from '../../../components/modal/BaseModalFooter';
import { Button } from '@mui/material';
import { Add } from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { Task } from '../../../types/task';
import { useUpdateTaskAssociation } from '../../../hooks/api/tickets/useUpdateTicket';
import CreateTicketModal from '../../tickets/components/CreateTicketModal';

interface TaskTicketAssociationModal {
  open: boolean;
  handleClose: () => void;
  task: Task | null | undefined;
}
export default function TaskTicketAssociationModal({
  open,
  handleClose,
  task,
}: TaskTicketAssociationModal) {
  const updateTaskAssociationMutation = useUpdateTaskAssociation();
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const { enqueueSnackbar } = useSnackbar();

  const handleTicketCreated = async (newTicket: Ticket) => {
    if (!task) return;
    try {
      await updateTaskAssociationMutation.mutateAsync({
        ticketId: newTicket.id,
        ticketNumber: newTicket.ticketNumber,
        taskKey: task.key,
      });
      enqueueSnackbar(
        `Created ticket ${newTicket.ticketNumber} and linked it to ${task.key}`,
        { variant: 'success' },
      );
    } catch (error) {
      enqueueSnackbar(
        `Created ticket ${newTicket.ticketNumber}, but could not link it to ${task.key}: ${String(error)}`,
        { variant: 'error' },
      );
    }
  };

  const handleSelectedTicketChange = (ticket: Ticket | null) => {
    setSelectedTicket(ticket);
  };

  const handleSubmit = () => {
    if (selectedTicket && task) {
      updateTaskAssociationMutation.mutate({
        ticketId: selectedTicket.id,
        ticketNumber: selectedTicket.ticketNumber,
        taskKey: task.key,
      });
    }
  };

  useEffect(() => {
    if (updateTaskAssociationMutation.data) {
      handleClose();
    }
    // eslint-disable-next-line
  }, [updateTaskAssociationMutation.data]);
  return (
    <BaseModal open={open} handleClose={handleClose}>
      <CreateTicketModal
        open={createModalOpen}
        handleClose={() => setCreateModalOpen(false)}
        title="Create New Ticket"
        onCreated={handleTicketCreated}
      />
      <BaseModalHeader title="Add Ticket Association" />
      <BaseModalBody>
        <TicketAutocomplete
          disabledTooltipTitle="Ticket already has a task association"
          isOptionDisabled={(option: Ticket) => option.taskAssociation !== null}
          handleChange={handleSelectedTicketChange}
        />
      </BaseModalBody>
      <BaseModalFooter
        startChildren={
          <Button
            data-testid="create-task-ticket-btn"
            color="primary"
            size="small"
            variant="outlined"
            startIcon={<Add />}
            onClick={() => setCreateModalOpen(true)}
            disabled={!task}
          >
            Create New Ticket
          </Button>
        }
        endChildren={
          <Button
            color="primary"
            size="small"
            variant="contained"
            onClick={handleSubmit}
            disabled={!selectedTicket}
            data-testid={'add-ticket-association-btn'}
          >
            Add Association
          </Button>
        }
      />
    </BaseModal>
  );
}
