import BaseModal from '../../../../components/modal/BaseModal.tsx';
import BaseModalBody from '../../../../components/modal/BaseModalBody.tsx';
import BaseModalHeader from '../../../../components/modal/BaseModalHeader.tsx';

import { PriorityBucket } from '../../../../types/tickets/ticket.ts';
import PriorityBucketCreateOrUpdate from './PriorityBucketCreateOrUpdate.tsx';

interface PriorityBucketSettingsModalProps {
  open: boolean;
  handleClose: () => void;
  priorityBucket?: PriorityBucket;
  bucketCount: number;
}
export default function PriorityBucketSettingsModal({
  open,
  handleClose,
  priorityBucket,
  bucketCount,
}: PriorityBucketSettingsModalProps) {
  return (
    <BaseModal open={open} handleClose={handleClose} sx={{ minWidth: '400px' }}>
      <BaseModalHeader
        title={
          priorityBucket
            ? `Update Priority ${priorityBucket.name}`
            : 'Create New Priority'
        }
      />
      <BaseModalBody>
        <PriorityBucketCreateOrUpdate
          priorityBucket={priorityBucket}
          bucketCount={bucketCount}
          handleClose={handleClose}
        />
      </BaseModalBody>
    </BaseModal>
  );
}
