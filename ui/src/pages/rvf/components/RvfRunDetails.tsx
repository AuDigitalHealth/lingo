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

import { useState } from 'react';
import { Box, Chip, IconButton, Tooltip, Typography } from '@mui/material';
import { Check, ContentCopy } from '@mui/icons-material';
import { RvfRun } from '../../../types/rvf';

/**
 * One labelled value, in full and copyable.
 *
 * <p>Shown whole rather than shortened: these are what a reader pastes into a message, a ticket
 * or the validation server itself, and a shortened one is no use in any of them.
 */
const Detail = ({ label, value }: { label: string; value?: string }) => {
  const [copied, setCopied] = useState(false);
  // Absent outside a secure context - a site served over plain http - where there is no clipboard
  // to write to, so the button is not offered rather than offered and silently doing nothing.
  const canCopy = !!value && !!navigator.clipboard;
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
        <Typography
          variant="body2"
          sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}
          data-testid={`rvf-run-${label.toLowerCase().replace(/\s+/g, '-')}`}
        >
          {value ?? '—'}
        </Typography>
        {canCopy && (
          <Tooltip title={copied ? 'Copied' : `Copy ${label.toLowerCase()}`}>
            <IconButton
              size="small"
              aria-label={`Copy ${label.toLowerCase()}`}
              onClick={() => {
                navigator.clipboard
                  .writeText(value)
                  .then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  })
                  // Refused, as a browser may without permission: leave the button as it was
                  // rather than claim a copy that did not happen.
                  .catch(() => setCopied(false));
              }}
              sx={{ ml: 0.5 }}
            >
              {copied ? (
                <Check fontSize="inherit" color="success" />
              ) : (
                <ContentCopy fontSize="inherit" />
              )}
            </IconButton>
          </Tooltip>
        )}
      </Box>
    </>
  );
};

/**
 * What identifies the open build: its run ID, the package it validated, where the validation
 * server keeps its report, and the channel its submitter gave it.
 *
 * <p>The run ID and storage location together are what the validation server needs to find a
 * report, so both are given whole, labelled, and one click from the clipboard.
 */
const RvfRunDetails = ({ run }: { run: RvfRun }) => (
  <Box
    sx={{
      display: 'grid',
      gridTemplateColumns: 'max-content minmax(0, 1fr)',
      columnGap: 2,
      rowGap: 0.25,
      alignItems: 'center',
      p: 1.5,
      mb: 2,
      borderRadius: 1,
      border: '1px solid',
      borderColor: 'divider',
      bgcolor: 'grey.50',
    }}
  >
    <Detail label="Run ID" value={run.runId} />
    <Detail label="Package" value={run.testFileName} />
    <Detail label="Storage location" value={run.storageLocation} />
    {run.runChannel && (
      <>
        <Typography variant="body2" color="text.secondary">
          Run channel
        </Typography>
        <Box>
          <Chip
            size="small"
            label={run.runChannel}
            data-testid="rvf-run-channel"
            sx={{ height: 22 }}
          />
        </Box>
      </>
    )}
  </Box>
);

export default RvfRunDetails;
