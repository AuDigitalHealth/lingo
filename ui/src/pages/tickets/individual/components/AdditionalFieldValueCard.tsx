import { Card, CardActionArea, Divider, Typography } from '@mui/material';
import { AdditionalFieldValue } from '../../../../types/tickets/ticket';
import { formatAdditionalFieldValue } from '../../../../utils/helpers/tickets/additionalFieldUtils';

interface AdditionalFieldValueCardProps {
  value: AdditionalFieldValue;
  /** Outlines the card. Used by the merge preview to show which side the user picked. */
  selected?: boolean;
  onClick?: () => void;
  testId?: string;
}

/**
 * One additional field value as a titled card.
 *
 * Extracted from TicketFields so the ticket view and the merge preview render field values
 * identically. The title is the type's `displayName` - its user-facing label - rather than
 * `description`, matching how the export dialog and the field editor already label these.
 */
export default function AdditionalFieldValueCard({
  value,
  selected,
  onClick,
  testId,
}: AdditionalFieldValueCardProps) {
  return (
    <Card
      data-testid={testId}
      sx={{
        padding: '5px',
        border: selected ? '2px solid' : '2px solid transparent',
        borderColor: selected ? 'primary.main' : 'transparent',
      }}
    >
      <CardActionArea onClick={onClick} disabled={onClick === undefined}>
        <Typography variant="caption" fontWeight="bold">
          {value.additionalFieldType.displayName}
        </Typography>
        <Divider />
        <Typography variant="body1" sx={{ paddingTop: '5px' }}>
          {formatAdditionalFieldValue(value)}
        </Typography>
      </CardActionArea>
    </Card>
  );
}
