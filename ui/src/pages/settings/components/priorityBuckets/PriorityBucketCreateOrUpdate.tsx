import {
  DueDateRule,
  PriorityBucket,
  PriorityBucketDto,
  SlaOffsetUnit,
  SlaRounding,
} from '../../../../types/tickets/ticket.ts';
import { useEffect } from 'react';

import {
  Button,
  FormControlLabel,
  FormHelperText,
  Grid,
  MenuItem,
  Switch,
  TextField,
} from '@mui/material';
import { Stack } from '@mui/system';

import { Controller, useForm, useFormState, useWatch } from 'react-hook-form';
import TicketsService from '../../../../api/TicketsService.ts';
import { useServiceStatus } from '../../../../hooks/api/useServiceStatus.tsx';
import { snowstormErrorHandler } from '../../../../types/ErrorHandler.ts';
import { useQueryClient } from '@tanstack/react-query';
import { priorityBucketsKey } from '../../../../types/queryKeys.ts';
import { yupResolver } from '@hookform/resolvers/yup';

import * as yup from 'yup';
import { isDoubleByte } from '../../../../utils/helpers/validationUtils.ts';
import { derivesNoDueDate } from '../../../../utils/helpers/tickets/priorityUtils.ts';

interface PriorityBucketCreateOrUpdateProps {
  priorityBucket?: PriorityBucket;
  /** Used to place a new priority at the end of the existing order. */
  bucketCount: number;
  handleClose: () => void;
}

interface PriorityBucketForm {
  name: string;
  description: string;
  /** Opts the priority out of due date calculation, whatever the rule and offset below say. */
  noDueDate: boolean;
  dueDateRule: DueDateRule;
  /** Under the release rule, how many releases after the request's release it is due. */
  releasesAfter: string;
  /**
   * Held as a string so an untouched field is empty rather than NaN, which a whole-number check
   * cannot tell apart from "invalid".
   */
  slaOffset?: string;
  slaOffsetUnit: SlaOffsetUnit;
  slaRounding: SlaRounding;
}

const DUE_DATE_RULE_OPTIONS: { value: DueDateRule; label: string }[] = [
  { value: 'OFFSET', label: 'A fixed offset from the request date' },
  {
    value: 'RELEASE_END',
    label: 'The end of a release, counted from the one the request landed in',
  },
];

const UNIT_OPTIONS: { value: SlaOffsetUnit; label: string }[] = [
  { value: 'DAYS', label: 'days' },
  { value: 'WEEKS', label: 'weeks' },
  { value: 'MONTHS', label: 'months' },
];

const ROUNDING_OPTIONS: { value: SlaRounding; label: string }[] = [
  { value: 'NONE', label: 'on that exact date' },
  { value: 'END_OF_MONTH', label: 'at the end of that month' },
];

function toFormValues(priorityBucket?: PriorityBucket): PriorityBucketForm {
  if (!priorityBucket) {
    return {
      name: '',
      description: '',
      // A new priority sets no due date until someone chooses how it should.
      noDueDate: true,
      dueDateRule: 'OFFSET',
      releasesAfter: '0',
      slaOffset: '',
      slaOffsetUnit: 'DAYS',
      slaRounding: 'NONE',
    };
  }
  return {
    name: priorityBucket.name,
    description: priorityBucket.description ?? '',
    noDueDate: derivesNoDueDate(priorityBucket),
    dueDateRule: priorityBucket.dueDateRule ?? 'OFFSET',
    releasesAfter: String(priorityBucket.releasesAfter ?? 0),
    slaOffset:
      priorityBucket.slaOffset === undefined ||
      priorityBucket.slaOffset === null
        ? ''
        : String(priorityBucket.slaOffset),
    slaOffsetUnit: priorityBucket.slaOffsetUnit ?? 'DAYS',
    slaRounding: priorityBucket.slaRounding ?? 'NONE',
  };
}

function PriorityBucketCreateOrUpdate({
  priorityBucket,
  bucketCount,
  handleClose,
}: PriorityBucketCreateOrUpdateProps) {
  const { serviceStatus } = useServiceStatus();
  const queryClient = useQueryClient();

  const {
    register,
    control,
    reset,
    handleSubmit,
    formState: { errors },
  } = useForm<PriorityBucketForm>({
    resolver: yupResolver(schema),
    // Loaded up front rather than by a reset() in an effect: useWatch subscribes in an effect of
    // its own, declared later, so it misses that reset and keeps reporting the blank form's values.
    defaultValues: toFormValues(priorityBucket),
  });

  useEffect(() => {
    reset(toFormValues(priorityBucket));
  }, [priorityBucket, reset]);

  // The offset means different things under the two rules — the SLA itself, or the fallback for a
  // request that landed outside every release window — so the labels below follow the rule.
  const dueDateRule = useWatch({ control, name: 'dueDateRule' });
  const followsTheRelease = dueDateRule === 'RELEASE_END';
  const noDueDate = useWatch({ control, name: 'noDueDate' });

  const savePriorityBucket = (data: PriorityBucketForm) => {
    const trimmedOffset = data.slaOffset?.trim();
    const dto: PriorityBucketDto = {
      name: data.name.trim(),
      description: data.description.trim(),
      // The backend derives nothing for a fixed offset with no number, and that is the only
      // combination it reads as "no due date": the release rule would still use the calendar.
      dueDateRule: data.noDueDate ? 'OFFSET' : data.dueDateRule,
      releasesAfter: followsTheRelease ? Number(data.releasesAfter) : 0,
      slaOffset:
        data.noDueDate || !trimmedOffset ? null : Number(trimmedOffset),
      slaOffsetUnit: data.slaOffsetUnit,
      slaRounding: data.slaRounding,
    };

    const invalidate = () =>
      queryClient.invalidateQueries({ queryKey: [priorityBucketsKey] });

    if (priorityBucket?.id) {
      void TicketsService.updatePriorityBucket(priorityBucket.id, dto)
        .then(() => {
          void invalidate();
          handleClose();
        })
        .catch(err => {
          snowstormErrorHandler(
            err,
            'Failed to update priority',
            serviceStatus,
          );
        });
    } else {
      // New priorities go on the end; the list is then rearranged by dragging.
      void TicketsService.createPriorityBucket({
        ...dto,
        orderIndex: bucketCount + 1,
      })
        .then(() => {
          void invalidate();
          handleClose();
        })
        .catch(err => {
          snowstormErrorHandler(
            err,
            'Failed to create priority',
            serviceStatus,
          );
        });
    }
  };

  const { dirtyFields } = useFormState({ control });
  const isDirty = Object.keys(dirtyFields).length > 0;

  return (
    <form onSubmit={event => void handleSubmit(savePriorityBucket)(event)}>
      <Grid container>
        <Stack gap={1} sx={{ padding: '1em', width: '100%' }}>
          <Grid>
            <TextField
              sx={{ width: '100%' }}
              {...register('name')}
              fullWidth
              variant="outlined"
              margin="dense"
              InputLabelProps={{ shrink: true }}
              label={'Name*'}
              error={!!errors.name}
              helperText={errors.name && `${errors.name.message}`}
              inputProps={{
                maxLength: 100,
                'data-testid': 'priority-modal-name',
              }}
            />
          </Grid>

          <Grid>
            <TextField
              multiline={true}
              rows={3}
              inputProps={{ 'data-testid': 'priority-modal-description' }}
              {...register('description')}
              fullWidth
              variant="outlined"
              margin="dense"
              InputLabelProps={{ shrink: true }}
              label={'Description*'}
              error={!!errors.description}
              helperText={errors.description && `${errors.description.message}`}
            />
          </Grid>

          <Grid>
            <FormControlLabel
              control={
                <Controller
                  name="noDueDate"
                  control={control}
                  render={({ field }) => (
                    <Switch
                      checked={field.value}
                      onChange={(_event, checked) => field.onChange(checked)}
                      data-testid="priority-modal-no-due-date"
                    />
                  )}
                />
              }
              label="No due date"
            />
            <FormHelperText>
              {noDueDate
                ? 'Tickets given this priority are not given a due date automatically.'
                : 'A ticket given this priority is given a due date only when it has none already, so changing this does not move the due date of tickets that already have this priority.'}
            </FormHelperText>
          </Grid>

          {!noDueDate && (
            <>
              <Grid>
                <Controller
                  name="dueDateRule"
                  control={control}
                  render={({ field }) => (
                    <TextField
                      {...field}
                      select
                      fullWidth
                      variant="outlined"
                      margin="dense"
                      InputLabelProps={{ shrink: true }}
                      label={'Due date is'}
                      inputProps={{
                        'data-testid': 'priority-modal-due-date-rule',
                      }}
                    >
                      {DUE_DATE_RULE_OPTIONS.map(option => (
                        <MenuItem key={option.value} value={option.value}>
                          {option.label}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                />
              </Grid>

              {followsTheRelease && (
                <Grid>
                  <TextField
                    {...register('releasesAfter')}
                    variant="outlined"
                    margin="dense"
                    sx={{ width: '16em' }}
                    InputLabelProps={{ shrink: true }}
                    label={"Releases after the request's release"}
                    error={!!errors.releasesAfter}
                    helperText={
                      errors.releasesAfter && `${errors.releasesAfter.message}`
                    }
                    inputProps={{
                      inputMode: 'numeric',
                      'data-testid': 'priority-modal-releases-after',
                    }}
                  />
                  <FormHelperText>
                    0 means the ticket is due when the release its request date
                    falls inside ships. 1 means the release after that one, and
                    so on. The offset below is used only when the request date
                    falls outside every release, or when that release has not
                    been set up yet.
                  </FormHelperText>
                </Grid>
              )}

              <Grid>
                <Stack direction="row" gap={1} alignItems="flex-start">
                  <TextField
                    {...register('slaOffset')}
                    variant="outlined"
                    margin="dense"
                    sx={{ width: '9em' }}
                    InputLabelProps={{ shrink: true }}
                    label={followsTheRelease ? 'Otherwise, in' : 'Due in'}
                    error={!!errors.slaOffset}
                    helperText={
                      errors.slaOffset && `${errors.slaOffset.message}`
                    }
                    inputProps={{
                      inputMode: 'numeric',
                      'data-testid': 'priority-modal-sla-offset',
                    }}
                  />
                  <Controller
                    name="slaOffsetUnit"
                    control={control}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        select
                        variant="outlined"
                        margin="dense"
                        sx={{ width: '10em' }}
                        InputLabelProps={{ shrink: true }}
                        label={'Counted in'}
                        inputProps={{
                          'data-testid': 'priority-modal-sla-offset-unit',
                        }}
                      >
                        {UNIT_OPTIONS.map(option => (
                          <MenuItem key={option.value} value={option.value}>
                            {option.label}
                          </MenuItem>
                        ))}
                      </TextField>
                    )}
                  />
                  <Controller
                    name="slaRounding"
                    control={control}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        select
                        fullWidth
                        variant="outlined"
                        margin="dense"
                        InputLabelProps={{ shrink: true }}
                        label={'Falling due'}
                        inputProps={{
                          'data-testid': 'priority-modal-sla-rounding',
                        }}
                      >
                        {ROUNDING_OPTIONS.map(option => (
                          <MenuItem key={option.value} value={option.value}>
                            {option.label}
                          </MenuItem>
                        ))}
                      </TextField>
                    )}
                  />
                </Stack>
                <FormHelperText>
                  One month falling due at the end of that month is "the end of
                  next month"; zero months the same way is "the end of the month
                  the request arrived in".
                </FormHelperText>
              </Grid>
            </>
          )}
        </Stack>

        <Grid container justifyContent="flex-end">
          <Stack spacing={2} direction="row" justifyContent="end">
            <Button
              data-testid="priority-modal-save"
              variant="contained"
              type="submit"
              color="primary"
              disabled={!isDirty}
            >
              Save
            </Button>
            <Button
              variant="contained"
              type="button"
              color="error"
              onClick={handleClose}
            >
              Cancel
            </Button>
          </Stack>
        </Grid>
      </Grid>
    </form>
  );
}

export default PriorityBucketCreateOrUpdate;

const schema = yup
  .object()
  .shape({
    name: yup
      .string()
      .trim()
      .required('Name is a required field')
      .test(
        'unicode',
        'Unicode characters are not allowed',
        val => !isDoubleByte(val),
      ),
    description: yup
      .string()
      .trim()
      .required('Description is a required field'),
    noDueDate: yup.boolean().required(),
    dueDateRule: yup.string().oneOf(['OFFSET', 'RELEASE_END']).required(),
    releasesAfter: yup
      .string()
      .trim()
      .when(['noDueDate', 'dueDateRule'], {
        is: (noDueDate: boolean, dueDateRule: DueDateRule) =>
          !noDueDate && dueDateRule === 'RELEASE_END',
        then: count =>
          count
            .required('Enter a whole number')
            .matches(/^\d+$/, 'Enter a whole number'),
        otherwise: count => count.default('0'),
      })
      .required(),
    // Zero is a value, not a blank: zero months falling due at the end of that month is the
    // idiomatic way to say "the end of the month the request arrived in".
    slaOffset: yup
      .string()
      .trim()
      .when('noDueDate', {
        is: false,
        then: offset =>
          offset
            .required('Enter a whole number')
            .matches(/^\d+$/, 'Enter a whole number'),
      }),
    slaOffsetUnit: yup.string().oneOf(['DAYS', 'WEEKS', 'MONTHS']).required(),
    slaRounding: yup.string().oneOf(['NONE', 'END_OF_MONTH']).required(),
  })
  .required();
