# What's new in Snomio

This page lists the changes you will notice when you use Snomio, newest first.
For the full technical detail behind each change, choose **Technical details**.

<!--
Plain-language changelog for the people who use the app. The technical record is
CHANGELOG.md. See "CHANGELOG" in CLAUDE.md for when and how to add an entry here.
Write for an author, not a developer: say what they will see or what problem is gone.
No class names, endpoints, CI, test-only or dependency-version details.
-->

The following sections are considered for each release: **Added, Changed, Fixed, Security, Deprecated, Removed**

## [Unreleased]
### Added
- The **Release Validation** page has a new **Custom build** tab for validation runs started by hand. These runs used to appear on the **Daily build** tab and could change the daily build's status in the header. They no longer do. Custom runs are not compared with each other, because each one can check a different package.
- The **SI validation** tab on the **Release Validation** page can now show more than one project's validation, such as **AU** and **AUAMT**. Each project has its own card, labelled with the project name. A project that has not been validated yet does not appear.

### Changed
- The **Release Validation** page now shows the full run ID, package name and storage location of the build you are looking at, each with a copy button. Run cards show the full run ID instead of its last five digits.
- The **Product Authorisation Number** on an NMPC product now accepts numbers that start with TR or DPR, such as TR2309/017/001 and DPR1328/016/002, as well as PA, PPA and EU numbers.

### Fixed
- Fixed the **Release Validation** page sometimes showing no runs when the validation server was slow to answer.
- Fixed tasks submitted for review not appearing on the **Tasks Requiring Review** screen until a reviewer had been assigned. Tasks that are **Ready For Review** now appear there too.
- Fixed **Delete Ticket** and **Merge Tickets** failing for a ticket whose task had been cleared in the backlog's bulk edit. Adding a task back to such a ticket no longer says the task already exists.
- Fixed the **Release Validation** page saying a run was from **Today** when it finished yesterday afternoon. Run times are now always shown in Brisbane time (or the time zone set for your site), whatever time zone your computer is set to.

### Security
- Updated some components to fix security problems.

### Deprecated

### Removed


## [1.4.12] - 2026-11-27
### Added
- Added a **Release Validation** page, in the left menu, showing how the nightly validation of the terminology went. Depending on your deployment it has tabs for the **Daily Build**, the **Production Build** and **SI Validation**, each showing how many checks its latest build failed. Pick a build from the strip along the top to see whether it passed, how many errors and warnings it had, and how that compares with the build before it. Open an error or a warning to see the concepts it affected, follow a concept through to the terminology browser, copy the list, or download the full set as a CSV. The counts of what is newly failing and what has been fixed since the previous build can be clicked to see exactly which checks changed. The **Failing since** column marks an error that is new in the build as **NEW**. For one that has been failing longer, it shows a strip of the last ten builds, red where the check failed and grey where it passed, with how long it has been failing underneath, such as "3 runs · since 25 Nov". The **Warnings** tab has the same for warnings, in a **Warning since** column. Both lists open with the new ones first, then the ones that started most recently. Click the column heading to sort that way, and again for the longest standing first. A build's details all appear together once they are ready, and the header says how long the validation took, such as "Ran today 05:12 · 23 min". **Copy Link** gives you a link to the build, or to a single finding, that opens the same thing for whoever you send it to.
- Snodine now tidies an ECL expression when you create or update a query-based reference set. The saved expression has the descriptions between pipes (|...|), line breaks and extra spaces taken out, so the reference set can be published. Term filters and comments are kept. To tidy an expression saved before this change, open it, choose **Update** and confirm.
- You can now clone a ticket. Open the ticket and select **Clone Ticket** (the copy icon at the top). The new ticket is called "Cloned - " plus the original title, has the same details, and is linked to the original. You can choose to copy its attachments and comments too; copied ones keep their original author and date. If adding "Cloned - " would make the title too long, you are asked to shorten it first. Products and task links are not copied.
- You can now create several tickets at once. In **Create Ticket** on the backlog, select **Add title** (or press Enter) for another title row, or paste a list with one title per line. Each title becomes its own ticket, and you stay on the backlog.

### Changed
- Updated the ECL editor in Snodine to a newer version.

### Fixed
- Fixed shared links to pages that remember what you were looking at, such as a filtered backlog. Opening one took you to the page's default view instead of the view that was shared.


## [1.4.11] - 2026-11-10
### Fixed
- Fixed clicking a ticket on My Tasks, Tasks, Tasks Requiring Review or the task page taking you to the backlog. The ticket now opens in a panel over the page you were on, so you keep your place.


## [1.4.10] - 2026-11-10
### Added
- When you change the priority of a ticket that already has a due date, you are now asked whether to change the due date to the one the new priority gives, or keep the date it has.
- You can now filter the backlog on labels a ticket has and labels it does not have. The **Labels** filter has a **Has** list, for any or all of its labels, and a **Has none of** list. For example, you can find tickets labelled AMT but not MC. **External Requesters** works the same way.
- You can now show tickets that match one set of filters or another. Choose **+ OR group** above the backlog to start a second set of column filters. A saved filter keeps its groups.
- You can now undo and redo while writing a ticket comment, with Ctrl+Z and Ctrl+Shift+Z (Cmd+Z and Cmd+Shift+Z on a Mac).
- The changelog now opens on this plain-language summary of what changed. Choose **Technical details** to see the full developer changelog.
- Choosing a priority on a ticket now fills in its due date for you. The due date is worked out from the date the request came in and the time allowed for that priority. A due date already on the ticket is never replaced, so a date you set yourself stays. This also works when you edit several tickets at once from the backlog.
- A new **Edit Priorities** page, in the profile menu, lets you add, rename, reorder and delete priorities. You can also set how long each priority allows before a ticket is due, or say it has no due date. A priority that tickets still use cannot be deleted.
- **Bulk Add External Requesters** now lets you set the details for the whole batch at once: the date requested (today unless you change it), a priority, a due date and a comment to add to every ticket. All of these are optional.
- You can now merge duplicate tickets. Select two tickets in the backlog and choose **Merge Tickets**. You see a preview of what will move before you confirm. Comments, attachments, external requesters, labels, links and field values move to the ticket you keep. Snomio stops the merge, and tells you why, if the ticket being removed has work on it that would be lost.
- The **Add Ticket Association** windows, on a ticket and on a task, now have a **Create New Ticket** button. It creates a ticket and links it in one step, so you no longer have to go to the backlog first.
- The Tick and Flick refset page now has an **Open in TS Browser** link next to the refset name.

### Changed
- Priority 2 tickets are now due at the end of the release after the one the request came in during. If no release covers the request date, or the next release has not been set up yet, the due date is 60 days after the request.
- On the **Edit Priorities** page, a priority that follows releases now has a **Releases after the request's release** box. Enter 0 for the release the request came in during, 1 for the release after it, 2 for the one after that, and so on.
- A priority's time allowed can now be set in days, weeks or months, and can be rounded to the end of the month.
- Priority 1 tickets are now due at the end of the release that the request came in during. If no release covers that date, the due date falls back to the end of the following month.
- The quick search now narrows the backlog together with your column filters, rather than adding to them.
- Saved filters now remember the quick search text, and put it back in the box when you load them.
- A saved filter that used **Not Equals** with **Match All** on labels or external requesters still works. You can no longer edit that rule, only remove it.

### Fixed
- Fixed dates on a ticket showing month first for some people. They now always show as day/month/year.
- Fixed a concept added back to a reference set, after having been removed from it, being added a second time instead of its original entry being restored. The duplicate showed up as a validation failure about the reference set snapshot. Entries already duplicated are not corrected by this, and need tidying up separately.
- Tasks that are **Ready For Review** in the Authoring Platform now show with their own icon in the task list, rather than looking deleted. A new task status added by SNOMED International in future will no longer stop the task list loading.
- Fixed the Labels and External Requesters filters ignoring **Unassigned** when other values were picked too. Asking for all of **Unassigned** and a label now finds no tickets, because no ticket can be both.
- Fixed the Ticket and Title filters finding tickets that matched either one, rather than both. Some saved filters may now show fewer tickets. These are the correct results.
- Fixed the Task ID filter set to **Not Equals** Unassigned showing tickets with no task.
- Fixed changing the priority of a ticket that already had one showing an error. The change had saved, but the error made it look like it had not.
- Fixed adding a new priority sometimes failing with an error.
- Fixed the search box on the External Requesters settings page doing nothing when any requester had no display colour.
- Fixed quick search on the tasks list finding nothing when **All** rows per page was selected.
- Fixed the task list, backlog and product screens failing to load ("It looks like we're having issues") when a project had a task in the new **Ready For Review** status.
- Fixed the first preview after turning on **Update Mode** being worked out as a new product rather than an update.
- Fixed the Tick and Flick members list not showing members you had just added, retired or replaced until you reloaded the page.
- Fixed a date field such as Start Date or Effective Date letting you save a date that it had marked as out of range.
- Fixed opening a link to a Snomio page (from an email, a bookmark or a new tab) sometimes taking you to My Tasks instead.
- Fixed the promote window warning "Classification Not Current" after a classification had finished, and "No review completed" on a task that had review feedback.
- Fixed a task staying locked, for example showing "Classification is running" after the classification had finished, until you left the page and came back.
- Fixed a reopened ticket still saying it could not be edited because it was closed.
- Fixed a saved backlog filter losing its sort order on Ticket Number or Due Date, and losing a filter on a specific task, when you loaded it.
- Fixed the backlog's release and schedule editors sometimes changing a ticket based on its old values.
- Fixed **Bulk Add External Requesters** rejecting values pasted from Excel or Windows with "Multiple delimiters found".
- Fixed the "Creating New Product" message naming the wrong product.

### Security
- Updated several components, including the comment and description editor, to fix security problems. You will not notice any difference.


## [1.4.9] - 2026-09-25
- A product save that fails because the task is busy (for example, while it is being classified or promoted) now tells you to wait and reopen the product before you try again. It used to show a general server error.
- Renamed the **Nutritional** option in the Target Model list to **Nutritional/Consumer Health**.
- Additional fields on a ticket now appear in a set order. For ARTG tickets that is ARTG ID, Start Date, then Effective Date.
- Fixed the same ARTG ID sometimes creating two tickets when it was submitted twice at the same moment.
- Updated the comment and description editor to fix a security problem.

## [1.4.8] - 2026-09-22
- Fixed the atomic screen showing an empty form, with no error, when you opened a product straight after viewing it.
- Fixed new concepts being saved as Primitive even when they were modelled as Fully Defined. They looked correct straight after saving and only showed as Primitive when reloaded. Concepts saved before this fix are not corrected automatically.
- Fixed some multi-component packs, such as Pabrinex, failing to load in the atomic screen with "Expected 1 active ingredient for precise ingredient". The content was modelled correctly and needs no change.
- Fixed the quick filter on the tasks list dropping the last characters you typed.
- Fixed dates on the Irish (NMPC) site sometimes being recorded as the next day, for example an external requester added in the afternoon.
- Fixed attachments whose name contains a special character, such as a bullet or a dash, showing "Unsupported file type" instead of a preview.
- The backlog's Due Date filter now has **Is Blank** and **Is Not Blank** options. This helps you list the open tickets that have a due date. The CSV export uses the same filter.
- Fixed a saved search not restoring its due date or created date filter.
- Fixed the Due Date and Created columns showing in the backlog even when your table layout hid them.
- Updated several components to fix security problems.

## [1.4.7] - 2026-08-14
- No changes you will notice.

## [1.4.6] - 2026-08-14
### Fixed
- Fixed saving a ticket that already had an external requester failing with an error.
- Fixed editing several tickets at once from the backlog failing with "Malformed JSON request" when you added an external requester. Removing external requesters this way now works too.

## [1.4.5] - 2026-08-14
- No changes you will notice.

## [1.4.4] - 2026-08-13
### Added
- Tickets now have an optional due date. You can set it in the ticket edit panel, and it shows in the ticket details and the backlog.
- Each external requester on a ticket now has a date requested. You can set it when you add the requester, and change it later from the ticket details.
- Adding an external requester from the backlog now asks for the date requested. You can leave it blank.
- **Export Backlog to CSV** can now include additional fields such as ARTG ID as columns, and can list every external requester with their date requested. You can drag columns into any order, and save your choices as a named preset that your team can share.
- Additional fields can now have a display name, which is used as the label on the ticket and as the column heading in the CSV export.

### Changed
- External requesters on a ticket are now listed in alphabetical order.
- Removed the unused Ticket Type column from the CSV export.

### Fixed
- Fixed the date requested picker showing dates as MM/DD/YYYY. It now shows DD/MM/YYYY.
- Fixed the due date being shown in a different format from the created date.
- Fixed products being saved with links to concepts that do not exist on the task, which then failed validation with an unclear error. Snomio now stops the save and tells you which field to choose again.
- Fixed the "Concept does not exist in this branch" warning never appearing on search fields.
- Fixed a short outage of the terminology server being reported as every concept missing.

### Security
- Updated a component to fix a security problem.

## [1.4.3] - 2026-08-07
### Fixed
- Fixed ticket dates showing as January 1970 (for example, "Created by … on 22/01/1970").

## [1.4.2] - 2026-08-07
- No changes you will notice.

## [1.4.1] - 2026-08-06
### Fixed
- Fixed some product saves being rejected with "definition status is missing".

### Security
- Updated components to fix security problems.

## Earlier releases

Changes before version 1.4.1 are listed only in the technical changelog. Choose **Technical details** to see them.
