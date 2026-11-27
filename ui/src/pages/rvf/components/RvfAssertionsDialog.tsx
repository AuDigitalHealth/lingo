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

import {
  Box,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import { CheckCircleOutlined, Close, ErrorOutline } from '@mui/icons-material';
import { RvfAssertion } from '../../../types/rvf';

/**
 * What changed between this run and the one before it, as a short list.
 *
 * <p>Serves both halves of the comparison, which are the same shape and differ only in what the
 * figures mean. For the fixed ones the counts are the *previous* run's - a fixed assertion
 * contributes nothing to this one, so the number is what went away, not what remains. For the new
 * ones they are this run's, and still failing.
 *
 * <p>A dialog rather than the drawer the findings use, because both lists are short and terminal.
 * The new ones are the exception: they are still in the table below, so a row can be opened, and
 * `onOpen` is what makes that possible. The fixed ones have nothing to drill into and are passed
 * no handler.
 */
const RvfAssertionsDialog = ({
  assertions,
  title,
  caption,
  tone,
  countSuffix,
  previousBuildNumber,
  groupsOf,
  onOpen,
  onClose,
}: {
  assertions: RvfAssertion[];
  title: string;
  caption: string;
  /** Colours the heading icon and the per-row count. */
  tone: 'success' | 'error';
  /** "cleared" for what has gone, nothing for what is still failing. */
  countSuffix?: string;
  /** Named so the reader knows which run the figures came from. */
  previousBuildNumber?: string;
  groupsOf: (assertion: RvfAssertion) => string[];
  /** Absent where the assertion no longer exists in this run, which is the fixed case. */
  onOpen?: (assertion: RvfAssertion) => void;
  onClose: () => void;
}) => (
  <Dialog open onClose={onClose} maxWidth="md" fullWidth>
    <DialogTitle sx={{ pr: 6 }}>
      <Stack direction="row" spacing={1} alignItems="center">
        {tone === 'success' ? (
          <CheckCircleOutlined color="success" />
        ) : (
          <ErrorOutline color="error" />
        )}
        <Typography variant="h4" component="span">
          {assertions.length} {title}
        </Typography>
      </Stack>
      <Typography variant="caption" color="text.secondary">
        {previousBuildNumber
          ? `${caption} Compared with build #${previousBuildNumber}.`
          : caption}
      </Typography>
      <IconButton
        size="small"
        onClick={onClose}
        aria-label="close"
        sx={{ position: 'absolute', right: 12, top: 12 }}
      >
        <Close fontSize="small" />
      </IconButton>
    </DialogTitle>
    <Divider />
    <DialogContent sx={{ p: 0 }}>
      {assertions.map((assertion, index) => (
        <Box key={assertion.uuid ?? index}>
          <Box
            onClick={onOpen ? () => onOpen(assertion) : undefined}
            sx={{
              px: 3,
              py: 1.75,
              ...(onOpen && {
                cursor: 'pointer',
                '&:hover': { bgcolor: 'action.hover' },
              }),
            }}
          >
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              sx={{ mb: 0.5 }}
            >
              {assertion.type && (
                <Chip size="small" variant="outlined" label={assertion.type} />
              )}
              {groupsOf(assertion).map(group => (
                <Chip
                  key={group}
                  size="small"
                  variant="outlined"
                  label={group}
                />
              ))}
              <Box sx={{ flexGrow: 1 }} />
              {assertion.failureCount > 0 && (
                <Chip
                  size="small"
                  color={tone}
                  variant="outlined"
                  label={`${assertion.failureCount.toLocaleString()} ${
                    assertion.failureCount === 1 ? 'instance' : 'instances'
                  }${countSuffix ? ` ${countSuffix}` : ''}`}
                />
              )}
            </Stack>
            <Typography variant="body2">
              {assertion.text ?? 'Untitled assertion'}
            </Typography>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ fontFamily: 'monospace' }}
            >
              {assertion.uuid}
            </Typography>
          </Box>
          <Divider />
        </Box>
      ))}
    </DialogContent>
  </Dialog>
);

export default RvfAssertionsDialog;
