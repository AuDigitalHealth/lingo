import useTaskByKey from '../../hooks/useTaskByKey.tsx';
import TaskEditCard, { TaskEdit } from './components/TaskEditCard.tsx';
import TasksList from './components/TasksList.tsx';
import TaskTicket from './components/TaskTicket.tsx';
import TicketDrawer from '../tickets/components/grid/TicketDrawer.tsx';
import { Stack } from '@mui/system';
import { InfoCircleOutlined } from '@ant-design/icons';
import IconButton from '../../components/@extended/IconButton.tsx';
import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';

function TaskEditLayout() {
  const task = useTaskByKey();
  const [menuOpen, setMenuOpen] = useState(true);

  const handleMenuToggle = () => {
    setMenuOpen(!menuOpen);
  };

  return (
    <Stack
      sx={{
        minHeight: 'calc(100vh - 110px)',
        position: 'relative',
        width: '100%',
      }}
    >
      <Stack
        spacing={2}
        alignItems={'center'}
        width={'100%'}
        maxHeight={'calc(100vh - 110px)'}
      >
        <TasksList
          loading={false}
          propTasks={task ? [task] : []}
          heading="Task Details"
          dense={true}
          naked={true}
          showActionBar={false}
          taskCreateRedirectUrl="/dashboard/tasks/edit"
          openTicketInPlace
        />
        <Stack
          sx={{
            width: '100%',
            height: 'calc(100vh - 110px)',
            overflow: 'scroll',
          }}
          direction={'row'}
          spacing={3}
        >
          {/* info menu */}
          <Routes>
            <Route
              path="ticket/:ticketNumber/*"
              element={<TaskTicket menuOpen={menuOpen} />}
            />

            <Route path="*" element={<TaskEdit menuOpen={menuOpen} />} />
          </Routes>
        </Stack>
      </Stack>

      {/*
        A ticket opened from the Task Details table above renders as a drawer over this page
        (#2070). Separate from the Routes above so the task edit view stays mounted underneath -
        that block still matches "*" and keeps rendering TaskEdit.
      */}
      <Routes>
        <Route path="individual/:ticketNumber" element={<TicketDrawer />} />
        <Route path="*" element={<></>} />
      </Routes>

      {/* The buttons that will always float to the bottom right */}
      <Stack
        direction="column"
        sx={{ position: 'absolute', bottom: '0', right: '0' }}
        gap={1}
      >
        <IconButton
          variant={menuOpen ? 'contained' : 'outlined'}
          color="primary"
          aria-label="toggle-menu"
          onClick={handleMenuToggle}
        >
          <InfoCircleOutlined />
        </IconButton>
      </Stack>
    </Stack>
  );
}

export default TaskEditLayout;
