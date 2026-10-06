import { useEffect, useState } from 'react';
import useUserStore from '../stores/UserStore';
import useTaskByKey from './useTaskByKey.tsx';
import { ClassificationStatus, Task, TaskStatus } from '../types/task.ts';
import { useQuery } from '@tanstack/react-query';
import TasksServices from '../api/TasksService.ts';

export default function useCanEditTask() {
  const user = useUserStore();
  const task = useTaskByKey();
  const [canEdit, setCanEdit] = useState(false);
  const { isLocked, lockDescription } = useIsTaskLocked(task, user.login);
  useEffect(() => {
    setCanEdit(!isLocked);
  }, [user, task, isLocked]);

  return { canEdit, lockDescription };
}
function useIsTaskLocked(task: Task | null | undefined, login: string | null) {
  const shouldCall = () => {
    const call =
      task !== undefined &&
      task?.status !== undefined &&
      task?.status !== TaskStatus.Completed &&
      task?.status !== TaskStatus.Deleted &&
      task?.status !== TaskStatus.ReviewCompleted &&
      task.status !== TaskStatus.Promoted &&
      task.latestClassificationJson?.status !== ClassificationStatus.Running;

    return call;
  };

  const { data } = useQuery({
    queryKey: [`fetch-branch-${task ? task.branchPath : undefined}`],
    queryFn: () => {
      if (task && task.branchPath) {
        return TasksServices.fetchBranchDetails(task.branchPath);
      } else {
        return null;
      }
    },
    staleTime: 1000 * 2,
    enabled: shouldCall(),
  });

  // Worked out from the current task, login and branch on every render rather than set by effects:
  // the effects only ever moved towards locked (one was guarded by !isLocked, the other only set
  // true), so a task locked while its classification ran stayed locked after it finished.
  const lockDescription = describeLock(task, login, data?.locked === true);
  return { isLocked: lockDescription !== '', lockDescription };
}

function describeLock(
  task: Task | null | undefined,
  login: string | null,
  branchLocked: boolean,
): string {
  if (!task) return '';
  if (task.latestClassificationJson?.status === ClassificationStatus.Running) {
    return 'Classification is running';
  }
  if (task.status === TaskStatus.Promoted) {
    return 'Task has been promoted. No further changes allowed.';
  }
  if (login !== null && task.assignee?.username != login) {
    return 'Must be Task owner';
  }
  if (branchLocked) return 'Branch is locked';
  return '';
}
