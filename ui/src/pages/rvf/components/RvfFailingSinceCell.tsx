///
/// Copyright 2024 Australian Digital Health Agency ABN 84 425 496 912.
///
/// Licensed under the Apache License, Version 2.0 (the "License");
/// you may not use this file except in compliance with the License.
/// You may obtain a copy of the License at
///
///   http://www.apache.org/licenses/LICENSE-2.0
///
/// Unless required by applicable law or agreed to in writing, software
/// distributed under the License is distributed on an "AS IS" BASIS,
/// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
/// See the License for the specific language governing permissions and
/// limitations under the License.
///

import { Box, Chip, Stack, Tooltip, Typography } from '@mui/material';
import { RvfFailingSince } from '../../../types/rvf';
import { failingSinceLabel, historySlots } from '../rvfParser';
import useApplicationConfigStore from '../../../stores/ApplicationConfigStore';

/** How many runs the strip shows - the server is asked for the same number. */
const SLOTS = 10;

const slotTitle = (value: boolean | null | undefined, verb: string): string => {
  if (value === true) return verb;
  if (value === false) return 'passed';
  if (value === null) return 'could not be read';
  return 'no earlier run';
};

/**
 * The Failing since cell: NEW for an assertion failing for the first time, otherwise one box per
 * recent run - red failed, grey passed - with how long it has been failing underneath.
 *
 * The strip is drawn from what each run actually reported, not from the streak length, so a grey
 * box always means the assertion passed in that run. A run whose report could not be read is an
 * outline rather than grey, because it is not known to have passed.
 */
const RvfFailingSinceCell = ({
  kind,
  isNew,
  streak,
}: {
  /** Errors draw failed runs in red; warnings draw the runs that warned in amber. */
  kind: 'errors' | 'warnings';
  isNew: boolean;
  streak?: RvfFailingSince;
}) => {
  const zone = useApplicationConfigStore().applicationConfig?.timezone;
  const hit = kind === 'errors' ? 'error.main' : 'warning.main';
  const verb = kind === 'errors' ? 'failed' : 'warned';

  if (isNew) {
    return (
      <Stack direction="row" spacing={0.75} alignItems="center">
        <Chip
          size="small"
          color="primary"
          label="NEW"
          sx={{ height: 18, fontSize: '0.65rem', fontWeight: 700 }}
        />
        <Typography variant="caption" color="text.secondary">
          this run
        </Typography>
      </Stack>
    );
  }

  const label = failingSinceLabel(streak, zone);
  if (!streak || !label) return null;

  const slots = historySlots(streak.history, SLOTS);
  return (
    <Tooltip
      title={`First ${verb} in build ${streak.sinceRunId.slice(-5)}${
        streak.atLeast
          ? ', or earlier: the count stops at the oldest build read'
          : ''
      }`}
    >
      <Box>
        <Stack
          direction="row"
          spacing="2px"
          alignItems="flex-end"
          aria-label={`Last ${SLOTS} builds, oldest first: ${slots.map(value => slotTitle(value, verb)).join(', ')}`}
        >
          {slots.map((value, index) => {
            const newest = index === slots.length - 1;
            return (
              <Box
                key={index}
                sx={{
                  width: 7,
                  // The newest a touch taller, so the strip reads from the right.
                  height: newest ? 14 : 11,
                  borderRadius: '1px',
                  bgcolor:
                    value === true
                      ? hit
                      : value === false
                        ? 'grey.300'
                        : 'transparent',
                  border: value === null ? '1px dashed' : 'none',
                  borderColor: 'grey.400',
                  opacity: value === undefined ? 0 : 1,
                }}
              />
            );
          })}
        </Stack>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: 'block', mt: 0.25, whiteSpace: 'nowrap' }}
        >
          {label}
        </Typography>
      </Box>
    </Tooltip>
  );
};

export default RvfFailingSinceCell;
