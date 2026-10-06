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

import { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import useCanEditTask from './useCanEditTask';
import useTaskByKey from './useTaskByKey.tsx';
import useUserStore from '../stores/UserStore';
import { ClassificationStatus, Task, TaskStatus } from '../types/task.ts';

vi.mock('./useTaskByKey.tsx', () => ({ default: vi.fn() }));
const { fetchBranchDetails } = vi.hoisted(() => ({
  fetchBranchDetails: vi.fn(),
}));
vi.mock('../api/TasksService.ts', () => ({
  default: { fetchBranchDetails },
}));

const task = (overrides: Partial<Task> = {}) =>
  ({
    key: 'AUAMT-1',
    status: TaskStatus.InProgress,
    branchPath: 'MAIN/SNOMEDCT-AU/AUAMT/AUAMT-1',
    assignee: { username: 'owner' },
    latestClassificationJson: undefined,
    ...overrides,
  }) as unknown as Task;

const running = { status: ClassificationStatus.Running };
const completed = { status: ClassificationStatus.Completed };

function renderCanEditTask() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useCanEditTask(), { wrapper });
}

describe('useCanEditTask', () => {
  beforeEach(() => {
    fetchBranchDetails.mockResolvedValue({
      locked: false,
    } as never);
    useUserStore.setState({ login: 'owner' });
  });

  it('lets the owner edit a task in progress', async () => {
    vi.mocked(useTaskByKey).mockReturnValue(task());

    const { result } = renderCanEditTask();

    await waitFor(() => expect(result.current.canEdit).toBe(true));
    expect(result.current.lockDescription).toBe('');
  });

  it('locks a task owned by someone else', async () => {
    vi.mocked(useTaskByKey).mockReturnValue(
      task({ assignee: { username: 'someone-else' } } as Partial<Task>),
    );

    const { result } = renderCanEditTask();

    await waitFor(() =>
      expect(result.current.lockDescription).toBe('Must be Task owner'),
    );
    expect(result.current.canEdit).toBe(false);
  });

  it('locks a promoted task', async () => {
    vi.mocked(useTaskByKey).mockReturnValue(
      task({ status: TaskStatus.Promoted }),
    );

    const { result } = renderCanEditTask();

    await waitFor(() =>
      expect(result.current.lockDescription).toBe(
        'Task has been promoted. No further changes allowed.',
      ),
    );
    expect(result.current.canEdit).toBe(false);
  });

  it('locks a task whose branch is locked', async () => {
    fetchBranchDetails.mockResolvedValue({
      locked: true,
    } as never);
    vi.mocked(useTaskByKey).mockReturnValue(task());

    const { result } = renderCanEditTask();

    await waitFor(() =>
      expect(result.current.lockDescription).toBe('Branch is locked'),
    );
    expect(result.current.canEdit).toBe(false);
  });

  it('unlocks once a running classification completes', async () => {
    vi.mocked(useTaskByKey).mockReturnValue(
      task({ latestClassificationJson: running } as Partial<Task>),
    );
    const { result, rerender } = renderCanEditTask();
    await waitFor(() =>
      expect(result.current.lockDescription).toBe('Classification is running'),
    );

    vi.mocked(useTaskByKey).mockReturnValue(
      task({ latestClassificationJson: completed } as Partial<Task>),
    );
    rerender();

    await waitFor(() => expect(result.current.canEdit).toBe(true));
    expect(result.current.lockDescription).toBe('');
  });
});
