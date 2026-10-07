# Snodine / Refset regression: manual steps

These steps match `RefsetRegressionSpec.cy.ts`. They use **Pulse regularity
reference set** (`933703601000036108`), a small AU Tick and Flick refset. Its
members are:

- Pulse regular
- Pulse irregular
- Pulse irregularly irregular
- Pulse regularly irregular

## Before you start

1. **Set up a task and ticket** as described in "Before you start" in
   [Authoring.md](Authoring.md). You must be the task's assignee, or the Add and
   Retire buttons are disabled.
2. **Open the task in Snodine.** Go to **Snodine** in the menu and select the
   task's id. Snomio prepares the task branch.

How to open the refset (each scenario starts here):

1. **Select the Tick and Flick tab.**
2. **Search** for `Pulse regularity reference set` in the list's search box.
3. **Select the refset's concept id** (`933703601000036108`). The refset page
   opens with its members listed.

## Add a new concept using Tick and Flick

Concept: **Bigeminal pulse** (`195103000`), a pulse rhythm finding that is not a
member.

1. **Open the refset.**
2. **Select Add.** The **Add Members** window opens.
3. **Selected concept IDs:** type `195103000`.
4. **Select Add** at the bottom of the window.

Expected: Snomio shows "Reference set updated successfully." and Bigeminal pulse
appears in the members list.

## Remove an existing concept using Tick and Flick

Concept: **Pulse regularly irregular** (`271638000`), an existing member.

1. **Open the refset.**
2. **In the Pulse regularly irregular row**, select the retire icon (tooltip
   "Retire member").
3. **Select Retire Concepts** in the **Confirm Retire** window.

Expected: Snomio shows "Concept 'Pulse regularly irregular (finding)' was
retired from the reference set successfully." and the row leaves the members
list.

## Review the resulting changes in the TS Browser

1. **Open the refset.**
2. **Select the open-in-new icon** next to the refset's name (tooltip "Open in
   TS Browser"). The TS Browser opens the refset on your task's branch in a new
   tab.
3. **Check the refset's members** in the TS Browser.

Expected: Bigeminal pulse is a member and Pulse regularly irregular is not.

## When you have finished

Delete the ticket, then delete the task, so the changes never reach the
project.
