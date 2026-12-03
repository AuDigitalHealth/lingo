-- Issue aehrc/ncts-tooling#140: remove task_association rows that no ticket links to.
--
-- Clearing a ticket's task in the backlog's bulk edit used to blank only ticket.task_association_id
-- and leave the task_association row behind, still pointing at the ticket through its ticket_id.
-- Those rows make the ticket impossible to delete or merge (the delete breaks the row's foreign
-- key), refuse a task being added back ("TaskAssociation already exists"), and break the unique
-- constraint on ticket_id when bulk edit assigns a task. The ticket already shows no task for them,
-- so deleting the rows changes nothing a user can see. The code no longer leaves them behind.

DELETE FROM task_association ta
 WHERE NOT EXISTS (SELECT 1 FROM ticket t WHERE t.task_association_id = ta.id);
