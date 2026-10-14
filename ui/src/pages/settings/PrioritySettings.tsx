import { useState } from 'react';
import {
  Button,
  Card,
  Chip,
  Grid,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';

import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import { PlusCircleOutlined } from '@ant-design/icons';

import {
  closestCenter,
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import { useQueryClient } from '@tanstack/react-query';

import { PriorityBucket } from '../../types/tickets/ticket.ts';
import TicketsService from '../../api/TicketsService.ts';
import { priorityBucketsKey } from '../../types/queryKeys.ts';
import { snowstormErrorHandler } from '../../types/ErrorHandler.ts';
import { useServiceStatus } from '../../hooks/api/useServiceStatus.tsx';
import { useAllPriorityBuckets } from '../../hooks/api/useInitializeTickets.tsx';
import ConfirmationModal from '../../themes/overrides/ConfirmationModal.tsx';
import Loading from '../../components/Loading.tsx';
import PriorityBucketSettingsModal from './components/priorityBuckets/PriorityBucketSettingsModal.tsx';
import {
  derivesNoDueDate,
  slaLabel,
} from '../../utils/helpers/tickets/priorityUtils.ts';

// A single drag-sortable priority. The drag listeners sit on the handle alone so the edit and
// delete buttons stay clickable.
function SortablePriorityRow({
  priorityBucket,
  position,
  disabled,
  onEdit,
  onDelete,
}: {
  priorityBucket: PriorityBucket;
  position: number;
  disabled: boolean;
  onEdit: (priorityBucket: PriorityBucket) => void;
  onDelete: (priorityBucket: PriorityBucket) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: priorityBucket.id, disabled });

  const noSla = derivesNoDueDate(priorityBucket);

  return (
    <Stack
      ref={setNodeRef}
      direction="row"
      alignItems="center"
      gap={1}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
      }}
      sx={{
        px: 1.5,
        py: 1,
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 1,
        bgcolor: 'background.paper',
      }}
      data-testid={`priority-settings-row-${priorityBucket.id}`}
    >
      <DragIndicatorIcon
        ref={setActivatorNodeRef}
        fontSize="small"
        {...attributes}
        {...listeners}
        sx={{
          color: 'text.disabled',
          cursor: disabled ? 'progress' : 'grab',
          touchAction: 'none',
        }}
        data-testid={`priority-settings-drag-${priorityBucket.id}`}
      />
      <Typography
        variant="caption"
        sx={{ color: 'text.secondary', minWidth: 20, userSelect: 'none' }}
      >
        {position}
      </Typography>
      <Typography
        variant="body2"
        sx={{ fontWeight: 500, minWidth: 120, userSelect: 'none' }}
      >
        {priorityBucket.name}
      </Typography>
      <Typography
        variant="body2"
        sx={{ color: 'text.secondary', flexGrow: 1, userSelect: 'none' }}
      >
        {priorityBucket.description}
      </Typography>
      <Chip
        size="small"
        label={slaLabel(priorityBucket)}
        variant={noSla ? 'outlined' : 'filled'}
        color={noSla ? 'default' : 'primary'}
        data-testid={`priority-settings-sla-${priorityBucket.id}`}
      />
      <Tooltip title="Edit">
        <IconButton
          size="small"
          data-testid={`priority-settings-row-edit-${priorityBucket.id}`}
          onClick={() => onEdit(priorityBucket)}
        >
          <EditIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Tooltip title="Delete">
        <IconButton
          size="small"
          data-testid={`priority-settings-row-delete-${priorityBucket.id}`}
          onClick={() => onDelete(priorityBucket)}
        >
          <DeleteIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}

export function PrioritySettings() {
  const { priorityBuckets, priorityBucketsIsLoading } = useAllPriorityBuckets();
  const { serviceStatus } = useServiceStatus();
  const queryClient = useQueryClient();

  const [open, setOpen] = useState<boolean>(false);
  const [deleteOpen, setDeleteOpen] = useState<boolean>(false);
  const [priorityBucket, setPriorityBucket] = useState<PriorityBucket>();
  const [reordering, setReordering] = useState<boolean>(false);

  // The order the user has dragged the list into, held only while that reorder is in flight so the
  // list moves under the pointer straight away. Null the rest of the time, so the server stays the
  // single source of truth and there is no local copy to drift — mirroring the query into state
  // would also re-run on every render, because the hook hands back a fresh array each time.
  const [dragOrder, setDragOrder] = useState<PriorityBucket[] | null>(null);
  const order = dragOrder ?? priorityBuckets;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: [priorityBucketsKey] });

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const ids = order.map(bucket => bucket.id);
    const oldIndex = ids.indexOf(active.id as number);
    const newIndex = ids.indexOf(over.id as number);
    if (oldIndex === -1 || newIndex === -1) return;

    const next = arrayMove(order, oldIndex, newIndex);
    setDragOrder(next);
    setReordering(true);

    TicketsService.reorderPriorityBuckets(next.map(bucket => bucket.id))
      // Awaited, so the dragged order is only dropped once the refetch has landed. Dropping it
      // as soon as the save returns would flash the old order back until the query caught up.
      .then(() => invalidate())
      .catch(err => {
        snowstormErrorHandler(
          err,
          'Failed to reorder priorities',
          serviceStatus,
        );
      })
      .finally(() => {
        // Either way, fall back to what the server says.
        setDragOrder(null);
        setReordering(false);
      });
  };

  const handleDeletePriorityBucket = () => {
    if (!priorityBucket?.id) {
      return;
    }
    TicketsService.deletePriorityBucket(priorityBucket.id)
      .then(() => {
        void invalidate();
      })
      .catch(err => {
        snowstormErrorHandler(
          err,
          `Failed to delete priority ${priorityBucket.name}`,
          serviceStatus,
        );
      })
      .finally(() => {
        setDeleteOpen(false);
      });
  };

  return (
    <>
      <Stack sx={{ width: '100%', padding: '0em 0em 1em 1em' }}>
        <Button
          data-testid="create-priority-button"
          variant="contained"
          color="success"
          startIcon={<PlusCircleOutlined />}
          sx={{ marginLeft: 'auto' }}
          onClick={() => {
            setPriorityBucket(undefined);
            setOpen(true);
          }}
        >
          Create Priority
        </Button>
      </Stack>
      <Grid container>
        <Grid item xs={12} lg={12}>
          <Card
            sx={{
              width: '100%',
              border: '2px solid rgb(240, 240, 240)',
              padding: '1.5em',
            }}
          >
            {open && (
              <PriorityBucketSettingsModal
                open={open}
                handleClose={() => setOpen(false)}
                priorityBucket={priorityBucket}
                bucketCount={order.length}
              />
            )}
            {deleteOpen && (
              <ConfirmationModal
                open={deleteOpen}
                content={`You are about to permanently remove the priority ${priorityBucket?.name}. This information cannot be recovered.`}
                handleClose={() => {
                  setDeleteOpen(false);
                }}
                title={`Confirm Delete Priority ${priorityBucket?.name}`}
                action={'Remove Priority'}
                handleAction={handleDeletePriorityBucket}
                reverseAction={'Cancel'}
              />
            )}

            <Typography variant="h5" sx={{ mb: 0.5 }}>
              Priorities
            </Typography>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ mb: 2, display: 'block' }}
            >
              Drag to set the order priorities appear in. A priority with a due
              date SLA gives a ticket a due date that many days after its
              requested date, but only when the ticket has no due date already.
              Tickets that already carry a priority are not changed.
            </Typography>

            {priorityBucketsIsLoading && <Loading />}

            {!priorityBucketsIsLoading && order.length === 0 && (
              <Typography variant="caption" color="text.secondary">
                No priorities configured.
              </Typography>
            )}

            <Stack gap={0.75}>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={order.map(bucket => bucket.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {order.map((bucket, index) => (
                    <SortablePriorityRow
                      key={bucket.id}
                      priorityBucket={bucket}
                      position={index + 1}
                      disabled={reordering}
                      onEdit={edited => {
                        setPriorityBucket(edited);
                        setOpen(true);
                      }}
                      onDelete={deleted => {
                        setPriorityBucket(deleted);
                        setDeleteOpen(true);
                      }}
                    />
                  ))}
                </SortableContext>
              </DndContext>
            </Stack>
          </Card>
        </Grid>
      </Grid>
    </>
  );
}
