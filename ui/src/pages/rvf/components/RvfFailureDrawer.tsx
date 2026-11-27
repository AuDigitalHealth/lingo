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
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Drawer,
  IconButton,
  Link,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Check,
  Close,
  ContentCopy,
  Download,
  Link as LinkIcon,
  OpenInNew,
} from '@mui/icons-material';
import { useRvfConceptNames, useRvfFailures } from '../../../hooks/api/useRvf';
import RvfService from '../../../api/RvfService';
import { affectedConceptsText, conceptIdOf } from '../rvfParser';
import useApplicationConfigStore from '../../../stores/ApplicationConfigStore';
import { conceptBrowserUrl } from '../../../utils/helpers/conceptBrowserUrl';
import { RvfAssertion, RvfSource } from '../../../types/rvf';

/**
 * What one assertion failed on.
 *
 * <p>A drawer rather than a dialog so the list behind stays in view - a reader works down several
 * failures in turn, and losing their place each time is worse than a smaller reading area.
 *
 * <p>Naming the concepts is behind a button on purpose. RVF records a name on its Drools and MRCM
 * rows only, never in the failure archive, so for a SQL assertion - which is most of them - the
 * names have to be looked up, and that is a second call for rows a reader may not need named.
 *
 * <p>The names come from the authoring branch rather than from the validated build, which is a
 * compromise worth knowing about: ncts-indexer-server reads the build's own RF2 for exactly this,
 * on the grounds that a concept added since the build comes back blank and one renamed since shows
 * its current name - misleading precisely where an assertion is about the name itself. Lingo has no
 * copy of the build to read, so the footer says what the names are and are not.
 */
const RvfFailureDrawer = ({
  assertion,
  severity,
  runId,
  buildNumber,
  storageLocation,
  source,
  groups,
  onClose,
}: {
  assertion: RvfAssertion;
  /** Resolved from the assertion corpus; a report does not carry them. */
  groups: string[];
  severity: 'error' | 'warning';
  runId: string;
  buildNumber: string;
  storageLocation?: string;
  /** Which server the run lives on; without it the backend assumes the daily build. */
  source?: RvfSource;
  onClose: () => void;
}) => {
  // Named as soon as the drawer opens. The names are the point of the list - an identifier on its
  // own tells nobody which concept is in trouble - and waiting for a button made every reader
  // press it every time.
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const { applicationConfig } = useApplicationConfigStore();

  const { failures, failuresLoading } = useRvfFailures(
    runId,
    storageLocation,
    assertion.uuid,
    true,
    source,
  );

  // The archive where it could be read, otherwise the sample the report carried - better than an
  // empty drawer for a Drools or MRCM assertion, which has nothing archived.
  const base = failures && failures.length > 0 ? failures : assertion.instances;
  const total = assertion.failureCount;

  // Only the ids RVF left unnamed need looking up; Drools and MRCM rows already carry a name.
  // conceptIdOf also reads a componentId that is itself a concept, which is most of what a refset
  // assertion reports and would otherwise be skipped.
  const unnamedIds = Array.from(
    new Set(
      base
        .filter(row => !row.conceptFsn)
        .map(conceptIdOf)
        .filter((id): id is string => !!id),
    ),
  );
  const { names, namesLoading } = useRvfConceptNames(unnamedIds, true);

  const rows = names
    ? base.map(row => {
        if (row.conceptFsn) return row;
        const id = conceptIdOf(row);
        return id && names[id]
          ? { ...row, conceptId: id, conceptFsn: names[id] }
          : row;
      })
    : base;
  const named = rows.some(row => row.conceptFsn);

  return (
    <Drawer
      anchor="right"
      open
      onClose={onClose}
      PaperProps={{ sx: { width: { xs: '100%', md: '58%' } } }}
    >
      <Box sx={{ p: 3, pb: 2 }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
          <Chip
            size="small"
            color={severity}
            label={severity === 'error' ? 'Error' : 'Warning'}
          />
          {assertion.type && (
            <Chip size="small" variant="outlined" label={assertion.type} />
          )}
          {groups.map(group => (
            <Chip key={group} size="small" variant="outlined" label={group} />
          ))}
          <Box sx={{ flexGrow: 1 }} />
          <IconButton size="small" onClick={onClose} aria-label="close">
            <Close fontSize="small" />
          </IconButton>
        </Stack>

        <Typography variant="h4" color="primary.main" sx={{ mb: 0.5 }}>
          {assertion.text ?? 'Untitled assertion'}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ fontFamily: 'monospace' }}
        >
          {assertion.uuid} · build #{buildNumber}
        </Typography>
      </Box>

      <Box sx={{ px: 3, py: 2, bgcolor: 'grey.50' }}>
        <Typography variant="body2" sx={{ mb: 1.5 }}>
          {rows.length < total
            ? `Showing first ${rows.length} of ${total} failing rows from the run's failure archive`
            : `${rows.length} failing ${rows.length === 1 ? 'row' : 'rows'}`}
        </Typography>
        <Stack direction="row" spacing={1}>
          <Tooltip
            title={
              linkCopied
                ? 'Copied'
                : 'Copy a link that opens this finding, in this build'
            }
          >
            <Button
              variant="outlined"
              startIcon={linkCopied ? <Check /> : <LinkIcon />}
              onClick={() => {
                // The address as it stands, which the page has already put this assertion into.
                // Built from window.location rather than assembled here so the two cannot drift.
                void navigator.clipboard
                  .writeText(window.location.href)
                  .then(() => {
                    setLinkCopied(true);
                    setTimeout(() => setLinkCopied(false), 2000);
                  });
              }}
            >
              {linkCopied ? 'Copied' : 'Copy link'}
            </Button>
          </Tooltip>
          <Button
            variant="outlined"
            startIcon={copied ? <Check /> : <ContentCopy />}
            disabled={rows.length === 0}
            onClick={() => {
              // One concept per line, name then identifier, which is what goes into a ticket or
              // a spreadsheet without further tidying.
              void navigator.clipboard
                .writeText(affectedConceptsText(rows))
                .then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                });
            }}
          >
            {copied ? 'Copied' : `Copy ${rows.length} concepts`}
          </Button>
          {storageLocation && (
            <Button
              variant="contained"
              color="success"
              startIcon={<Download />}
              component={Link}
              // A plain link so the browser downloads it and shows its own progress - the export
              // is generated by the validation server and carries every row, not just these.
              href={RvfService.failuresCsvUrl(
                runId,
                storageLocation,
                assertion.uuid,
                source,
              )}
              download
            >
              Download CSV (all {total})
            </Button>
          )}
        </Stack>
      </Box>
      <Divider />

      <Box sx={{ flexGrow: 1, overflowY: 'auto' }}>
        {(failuresLoading || namesLoading) && (
          <Stack direction="row" spacing={1} alignItems="center" sx={{ p: 3 }}>
            <CircularProgress size={18} />
            <Typography variant="body2" color="text.secondary">
              {namesLoading
                ? 'Naming the affected concepts.'
                : 'Loading the failing rows.'}
            </Typography>
          </Stack>
        )}

        {!failuresLoading && !namesLoading && (
          <>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: '180px 1fr 1fr',
                gap: 2,
                px: 3,
                py: 1.5,
              }}
            >
              <Typography variant="subtitle2">Component ID</Typography>
              <Typography variant="subtitle2">Affected concept</Typography>
              <Typography variant="subtitle2">Detail</Typography>
            </Box>
            <Divider />
            {rows.map((row, index) => (
              <Box key={`${row.componentId ?? index}`}>
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: '180px 1fr 1fr',
                    gap: 2,
                    px: 3,
                    py: 1.25,
                  }}
                >
                  <Typography
                    variant="body2"
                    sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}
                  >
                    {row.componentId ?? '—'}
                  </Typography>
                  <Box>
                    {(() => {
                      // Linked whether or not it has been named: going from an offending row to
                      // the concept in the browser is the point, and a bare identifier is still
                      // enough to get there.
                      const id = conceptIdOf(row);
                      if (!id) {
                        return (
                          <Typography variant="body2" color="text.secondary">
                            —
                          </Typography>
                        );
                      }
                      return (
                        <Link
                          href={conceptBrowserUrl(
                            applicationConfig.apApiBaseUrl,
                            applicationConfig.apDefaultBranch,
                            id,
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          underline="hover"
                          sx={{
                            display: 'inline-flex',
                            alignItems: 'baseline',
                            gap: 0.5,
                          }}
                        >
                          <Box>
                            <Typography variant="body2">
                              {row.conceptFsn ?? id}
                            </Typography>
                            {row.conceptFsn && (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ fontFamily: 'monospace' }}
                              >
                                {id}
                              </Typography>
                            )}
                          </Box>
                          <OpenInNew sx={{ fontSize: 12, flexShrink: 0 }} />
                        </Link>
                      );
                    })()}
                  </Box>
                  <Typography variant="body2" color="text.secondary">
                    {row.detail ?? '—'}
                  </Typography>
                </Box>
                <Divider />
              </Box>
            ))}
          </>
        )}
      </Box>

      <Box sx={{ p: 2, borderTop: '1px solid', borderColor: 'divider' }}>
        <Typography variant="caption" color="text.secondary">
          Concepts link to the {applicationConfig.apDefaultBranch} branch in the
          terminology browser.{' '}
          {named
            ? 'Names are looked up on the authoring branch, not in the validated build. A concept added since the build will be blank, and one renamed since will show its current name rather than the one the assertion rejected - check against the build before acting on a name alone.'
            : 'These rows are not about concepts - they report descriptions, relationships or refset members - so there is nothing to name.'}
        </Typography>
      </Box>
    </Drawer>
  );
};

export default RvfFailureDrawer;
