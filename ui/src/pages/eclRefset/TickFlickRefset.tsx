import { useParams } from 'react-router-dom';
import {
  Box,
  CircularProgress,
  Link,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import { OpenInNew } from '@mui/icons-material';
import LoadingOverlay from './components/LoadingOverlay.tsx';
import { useConceptById } from '../../hooks/eclRefset/useConceptsById.tsx';
import RefsetConceptDetails from './components/RefsetConceptDetails.tsx';
import TickFlickMembersList from './components/TickFlickMembersList.tsx';
import TickFlickAdd from './components/TickFlickAdd.tsx';
import { useRefsetHasInactives } from '../../hooks/eclRefset/useRefsetHasInactives.tsx';
import ChangeHistoryIcon from '@mui/icons-material/ChangeHistory';
import CircleIcon from '@mui/icons-material/Circle';
import { useConceptsByEcl } from '../../hooks/eclRefset/useConceptsByEcl.tsx';
import { QUERY_REFERENCE_SET } from './utils/constants.tsx';
import TickFlickBulkChange from './components/TickFlickBulkChange.tsx';
import useBranch from '../../hooks/eclRefset/useBranch.tsx';
import useApplicationConfigStore from '../../stores/ApplicationConfigStore.ts';

function TickFlickRefset() {
  const { conceptId } = useParams();

  const branch = useBranch();
  const { applicationConfig } = useApplicationConfigStore();

  const { conceptData: concept, isConceptFetching } = useConceptById(
    branch,
    conceptId,
    true,
  );

  const { data: inactiveData } = useRefsetHasInactives(
    branch,
    concept ? [concept] : [],
    true,
  );
  const { data: queryRefsetData } = useConceptsByEcl(
    branch,
    `^ ${QUERY_REFERENCE_SET}`,
    {
      limit: 200,
    },
  );

  return (
    <Box sx={{ position: 'relative', pb: '2em' }}>
      {isConceptFetching ? <LoadingOverlay /> : null}

      {conceptId && concept ? (
        <Stack spacing={2}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="h4">
              {concept?.pt?.term ?? concept?.fsn?.term ?? conceptId}
            </Typography>
            {inactiveData.length && inactiveData[0] === 'loading' ? (
              <CircularProgress size="20px" />
            ) : inactiveData.length && inactiveData[0] ? (
              <Tooltip title="Refset contains inactive concepts">
                <ChangeHistoryIcon fontSize="medium" color="error" />
              </Tooltip>
            ) : null}
            {branch ? (
              <Tooltip title="Open in TS Browser" arrow>
                <Link
                  data-testid="ts-browser-link"
                  href={tsBrowserUrl(
                    applicationConfig.apApiBaseUrl,
                    branch,
                    conceptId,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={{ display: 'flex', alignItems: 'center' }}
                >
                  <OpenInNew fontSize="small" />
                </Link>
              </Tooltip>
            ) : null}
            {queryRefsetData?.items &&
            queryRefsetData.items.some(q => q.conceptId === conceptId) ? (
              <Tooltip title="Refset has a query specification">
                <CircleIcon fontSize="small" />
              </Tooltip>
            ) : null}
          </Stack>

          <RefsetConceptDetails concept={concept} />

          <Stack direction="row" justifyContent="space-between">
            <TickFlickBulkChange branch={branch} referenceSet={conceptId} />
            <TickFlickAdd branch={branch} referenceSet={conceptId} />
          </Stack>
          <TickFlickMembersList branch={branch} referenceSet={conceptId} />
        </Stack>
      ) : null}
    </Box>
  );
}

// Same browser link as the product screens build (see ProductRetireUpdate): the
// edition is the first three branch segments and the release the fourth.
function tsBrowserUrl(baseUrl: string, branch: string, conceptId: string) {
  const branchParts = branch.split('/');
  const edition = branchParts.slice(0, 3).join('/');
  const release = branchParts[3] || '';
  return `${baseUrl}/browser/?perspective=full&conceptId1=${conceptId}&edition=${edition}&release=${release}&languages=en`;
}

export default TickFlickRefset;
