import {
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from '@mui/material';
import { TicketMergeFieldSource } from '../../../../types/tickets/ticket';
import AdditionalFieldValueCard from '../../individual/components/AdditionalFieldValueCard';
import { AdditionalFieldMergeEntry } from './helpers/ticketMerge';

interface MergeAdditionalFieldChoiceProps {
  entry: AdditionalFieldMergeEntry;
  retainedTicketNumber: string;
  discardedTicketNumber: string;
  value: TicketMergeFieldSource;
  onChange: (source: TicketMergeFieldSource) => void;
}

/**
 * One additional field type both tickets hold a differing value for, shown side by side.
 *
 * Fully controlled - the modal owns every choice, so flipping the merge direction can reset them
 * all in one place.
 */
export default function MergeAdditionalFieldChoice({
  entry,
  retainedTicketNumber,
  discardedTicketNumber,
  value,
  onChange,
}: MergeAdditionalFieldChoiceProps) {
  return (
    <Stack
      direction="column"
      gap={1}
      data-testid={`ticket-merge-field-choice-${entry.typeName}`}
      sx={{ paddingBottom: '1em' }}
    >
      <Typography variant="subtitle2" fontWeight="bold">
        {entry.displayName}
      </Typography>
      <RadioGroup
        row
        value={value}
        onChange={event =>
          onChange(event.target.value as TicketMergeFieldSource)
        }
      >
        <Stack direction="row" gap={3} flexWrap="wrap">
          <Stack direction="column">
            <FormControlLabel
              value="RETAINED"
              control={
                <Radio
                  size="small"
                  data-testid={`ticket-merge-field-choice-${entry.typeName}-retained`}
                />
              }
              label={
                <Typography variant="caption">
                  Keep {retainedTicketNumber}
                </Typography>
              }
            />
            {entry.retainedValue && (
              <AdditionalFieldValueCard
                value={entry.retainedValue}
                selected={value === 'RETAINED'}
                onClick={() => onChange('RETAINED')}
              />
            )}
          </Stack>

          <Stack direction="column">
            <FormControlLabel
              value="DISCARDED"
              control={
                <Radio
                  size="small"
                  data-testid={`ticket-merge-field-choice-${entry.typeName}-discarded`}
                />
              }
              label={
                <Typography variant="caption">
                  Take {discardedTicketNumber}
                </Typography>
              }
            />
            {entry.discardedValue && (
              <AdditionalFieldValueCard
                value={entry.discardedValue}
                selected={value === 'DISCARDED'}
                onClick={() => onChange('DISCARDED')}
              />
            )}
          </Stack>
        </Stack>
      </RadioGroup>
    </Stack>
  );
}
