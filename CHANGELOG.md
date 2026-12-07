# Changelog

All notable changes to this project will be documented in this file.

This is the technical changelog, for developers. The plain-language summary for the
people who use the app is [WHATS_NEW.md](WHATS_NEW.md); update both (see CLAUDE.md).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The following sections are considered for each release: **Added, Changed, Fixed, Security, Deprecated, Removed**

## [1.4.16] - 2026-12-07
### Added
- Release Validation now sorts NCTS RVF runs by their `runChannel`, and has a **Custom build** tab (`RvfSource.CUSTOM_BUILD`). RVF (aehrc/release-validation-framework#34) now stores an optional channel per run and returns it from `GET /result`; the live server labels runs `daily`, `prod` and `custom`. `RvfBuildStatusClient.kindOf` sorts a run that has a channel by that channel alone, against the new `ihtsdo.rvf.daily-channels` (default `daily`), `ihtsdo.rvf.release-channels` (`prod,production`) and `ihtsdo.rvf.custom-channels` (`custom`), case-insensitively; a channel in none of them is `OTHER` and listed nowhere. Runs without a channel, which is every run from before 4 December 2026, are still sorted by the `DAILYBUILD`/`PRODUCTION` package-name markers. Custom runs are usually against the daily build's package, so before this they were listed as daily builds and could set the header indicator's daily status; they now do neither. A custom run's severity is from its result only, not its age, since they are run on demand. Custom runs are each against a package of their own, so they are not treated as a series: the new `RvfSource.isSeries()` (UI: `isRunSeries`) is true only for `DAILY_BUILD` and `PRODUCTION_BUILD`, and `failingSince`, `warmFailingSince` and `useRvfDailyDiff` skip any other source, as they already did for SI validation. The Custom tab's summary says the runs are not compared instead of "no earlier run to compare". `RvfRun` gains `runChannel` and the `CUSTOM` kind. `availableSources()` offers `CUSTOM_BUILD` wherever the NCTS server is configured, so a deployment with `ihtsdo.rvf.sources` unset gets it automatically; prod (`ncts-argocd-prod`) sets the list explicitly and needs `CUSTOM_BUILD` added to show the tab. (#2103)

### Changed
- The Release Validation page shows the open run's full run ID, package name, storage location and run channel in a labelled block under the heading (`RvfRunDetails`), each with a copy button. Run cards, the failure drawer, the new/fixed dialogs and the failing-since tooltip show the full run ID instead of its last five digits; links using the short form still resolve. The copy buttons are hidden where the browser offers no clipboard, a refused copy no longer claims success, and the block resets when another run is opened so a **Copied** tick does not carry over. The trimmed package name in the page subtitle and the unlabelled storage location under the run time are gone, as the block replaces them. (#2103)

### Fixed
- Raised `ihtsdo.rvf.timeout-seconds`, the per-call limit for the RVF token, run list and SI project lookup, from 5 to 15 seconds. Listing 50 runs on the AU RVF server now takes about 4.2 s, so a slightly slow response timed out and Release Validation showed no runs at all. The status and run list are cached (30 minutes and an hour), so the longer limit is rarely waited on. (#2103)

### Security

### Deprecated

### Removed


## [1.4.15] - 2026-12-04
### Added

### Changed

### Fixed
- Fixed tasks submitted for review not appearing on the "Tasks Requiring Review" screen. The Authoring Platform now puts a task submitted for review into a new `Ready For Review` status until a reviewer is assigned, and only then into `In Review`; the screen's filter in `TasksDisplay` matched `In Review` alone, so a task only showed up once someone had already picked it up. It now also matches `Ready For Review`. The status itself has been recognised since #2072. (#2101)

### Security
- Cleared two new HIGH advisories that were failing the `Dependency scan (Trivy)` job: Guava, which arrives through `owlapi-impl` at 18.0, is now forced to 33.7.2-jre in the root `dependencyManagement` (CVE-2026-102554: denial of service through unthrottled allocation during deserialization; even the latest owlapi 4.5.x brings 33.0.0). Checked that OWL API 4.5.19 still parses and renders SNOMED axioms on it. `dompurify` moves from 3.4.17 to 3.5.1 (CVE-2026-144292), both the direct dependency and the pnpm override that catches monaco-editor's copy. (#2101)

### Deprecated

### Removed


## [1.4.14] - 2026-12-03
### Added
- Added `.github/backlog-conventions.md`, which records how the backlog is groomed: Epic labels and sub-issues, issue types, labels, the NCTS Tooling board fields, and the Triage workflow. `contributing.md` now points bug priority to the board's Priority field instead of the unused `high` / `medium` / `low` labels. (#2091)
- `ihtsdo.rvf.si.project` now takes a comma-separated list of Authoring Platform projects, so the SI validation tab can show more than one project's validation (e.g. `AU,AU/AUAMT`). An entry may be written as a path; the AP key is its last segment. `RvfBuildStatusClient` reads `/projects/{key}/validation` for each and lists one `PROJECT` run per project that has a validation, in configured order, de-duplicated by run id. A project the AP does not have (404, now logged at FINE rather than WARNING) or has never validated is skipped, so a single-project value or an unset property behaves exactly as before. The header indicator uses the first configured project with a validation. In the UI, SI run cards and the page heading show the project, and `useRvfDailyDiff` no longer treats the neighbouring SI run as the "previous run", since it belongs to a different project. Prod (`ncts-argocd-prod`) needs `ihtsdo.rvf.si.project: AU,AU/AUAMT` to pick this up. (#2100)

### Changed

### Fixed
- Fixed deleting or merging a ticket failing with a 500 (`DataIntegrityViolationException` on `fkb1ilp9udn267auhykbyni40wk`) after its task had been cleared in the backlog's bulk edit. `TicketServiceImpl.addTaskAssociation` blanked only `ticket.task_association_id`; with no `orphanRemoval` on `Ticket.taskAssociation` the `task_association` row stayed behind, still pointing at the ticket by `ticket_id`, so the later `delete from ticket` broke its foreign key. Clearing the task now deletes the row. `deleteTicket` (used by **Delete Ticket** and `TicketMergeService.merge`) also removes any row found by `TaskAssociationRepository.findExisting` when the ticket has no task, and migration `V1_47__remove_orphan_task_associations` deletes the rows already left behind. The same rows made `POST /api/tickets/{id}/taskAssociations/{taskId}` answer "already exists" and broke `unique_ticket_id` when bulk edit assigned a task. (ncts-tooling#140)
- Fixed the run times on the **Release Validation** page (RVF daily build, production build and SI validation tabs). `runLabel` treated anything under 24 hours old as "Today", so yesterday afternoon's run showed as "Today" until the same time the next day; it now compares calendar days. It also formatted with the browser's zone via `toLocale*String(undefined, …)`; times, the today/weekday decision and the "failing since" date are now worked out in `snomio.timezone`, which `/config` now returns as `timezone` (`UserInterfaceConfiguration`, `ConfigController`, falling back to the browser zone when absent). `runLabel` moved into `rvfParser.ts` with tests, and the existing `failingSinceLabel` tests now pass the zone, so they no longer fail on machines west of UTC-2. (#2092)

### Security
- Fixed the `Dependency scan (Trivy)` job failing the build on 1 CRITICAL and 6 HIGH findings in `ui/pnpm-lock.yaml`. `websocket-driver` (CVE-2026-140001, -140002, -140003, -140004, -140005; via sockjs-client → faye-websocket) and `ws` (CVE-2026-140009; via socket.io-client → engine.io-client) are forced to `^0.8.1` and `^8.23.0` with pnpm overrides in `ui/pnpm-workspace.yaml`. Both only run under Node. `react-router` CVE-2026-139998 (GHSA-x8j4-g9rr-8j87, a ReDoS in client-side `matchPath`/`matchRoutes`) has no 6.x fix, so it is added to `.trivyignore` with the reasoning until a separate react-router v7 upgrade, which changes relative-link resolution in splat routes. (#2096)

### Deprecated

### Removed


## [1.4.13] - 2026-11-27
### Added

### Changed
- NMPC Product Authorisation Number (`680041000220101`) validation now accepts the HPRA `TR` and `DPR` prefixes as well as `PA` and `PPA`, e.g. `TR2309/017/001` and `DPR1328/016/002`. The prefix group in `valueRegexValidation` in `default-model-config.yaml` changes from `P(P)?A` to `(PPA|PA|TR|DPR)`; the digit and slash parts and the EMA `EU/...` branch are unchanged. The validation error message lists the new examples. Requested by HSE (RITM0582061). (#2089)

### Fixed
- Fixed `WHATS_NEW.md` holding every user-facing entry since 1.4.9 under `[Unreleased]`: the 1.4.10, 1.4.11 and 1.4.12 releases renamed the section in `CHANGELOG.md` only. The entries are now under `[1.4.10]`, `[1.4.11]` and `[1.4.12]`, matched to the release each shipped in using the technical changelog, so the "new version released" notice and the changelog window show the right changes for each version. The release pipeline is fixed separately. (#2089)

### Security

### Deprecated

### Removed


## [1.4.12] - 2026-11-27
### Added
- Added a Release Validation page, reading the daily build, the production build and SNOMED International's project validation from the RVF servers. Which of the three a deployment offers is `ihtsdo.rvf.sources` (`DAILY_BUILD`, `PRODUCTION_BUILD`, `SI_VALIDATION`); a source named without the addresses it needs is dropped rather than shown as an empty tab, and an empty setting offers whatever is configured. The source travels with every run-addressed call, because a deployment can have both servers and a run id asked of the wrong one is a 404 at best. `ihtsdo.rvf.fallback.*` is renamed `ihtsdo.rvf.si.*`, old keys still read. The source tabs are a `ButtonGroup`, each badged with its newest run's failures, or warnings where none failed (`useRvfLatestRuns`, sharing the `['rvf-runs', 10, source]` key with the page's own list). The page lists recent runs, summarises status, errors, warnings and passes, compares each run with its predecessor by assertion UUID, says how long each failure has stood (`GET /api/rvf/runs/{runId}/failing-since?depth=10`, `RvfBuildStatusClient.failingSince`: walks back through earlier completed runs of the same source until the assertion is found passing, stopping at an unreadable report rather than skipping it; `RvfFailingSince.history` gives every run read, newest first, as failed/passed/null-unreadable, which `RvfFailingSinceCell` draws as a ten-box strip in a new Failing since column, so a grey box always means that run passed; and keeping only each finished run's set of failing UUIDs in a 200-entry LRU, so a build costs up to `depth` report reads once and one thereafter (the request thread's `SecurityContext` is handed to each read, because every RVF client carries the IMS cookie filter, which reads it from a ThreadLocal); `kind=warnings` gives the same for warnings from the same cached reads (`RunFindings` holds both UUID sets); both columns sort (`SortKey` `since`, `sinceRank`: NEW as 1, a lower-bound streak just after the same count, unknown last either way, ties by failure count), the default order on both tabs is new first, then the most recently started (the since order, falling back to failure count without a history), and the warnings tab's uses its own new warnings rather than the errors'; `GET /api/rvf/runs` starts the reads for the newest eleven runs (`warmFailingSince`), sharing in-flight reads through a `CompletableFuture` map and one client-wide semaphore of four, so the history is usually in by the time a build is opened; RVF builds once a day, so the run list is cached for an hour and whole reports for a day once their run has finished, two minutes while it is still going, judged from the cached run list (Caffeine, bounded at 64M characters of report text, failed reads not kept), and the build status cache goes from 10 to 30 minutes, so the warm-up, the page and the source tabs make one RVF call each; the page draws a build only once its report, the previous report and both histories are in, and the header adds the run's duration from `timeTakenInSeconds`; those reads run four at a time on virtual threads rather than in turn, and the findings table holds a placeholder where each tag will land until they finish; `atLeast` marks a streak that reached the limit; nothing for SI validation, which has one run), and lists failing assertions with their groups and affected concepts, named from Snowstorm. The open build, its source and any open finding are all in the URL, so each is linkable; the assertion parameter is set and cleared only by opening and closing a finding, never derived in an effect, which cannot tell "nothing is open" from "the report has not arrived". New: `RvfSource`, `RvfBuildStatusClient`, `RvfController` (`/api/rvf/sources`, `/runs`, `/runs/{runId}/report`, `/failures`, `/failures.csv`, `/assertion-groups`, `/concept-names`), `rvfParser.ts`, `RvfDailyBuild.tsx`, `RvfFailureDrawer`, `RvfAssertionsDialog`, `RvfIcon`. (ncts-tooling#138)
- Snodine now minifies ECL when a query-based reference set is created or updated, so the stored `additionalFields.query` is RF2 safe and the specification refset can be exported. `minifyEcl` (`ui/src/utils/helpers/eclMinify.ts`) wraps `minifyExpression` from `@aehrc/ecl-core` 1.8.0, which walks the parse tree: it removes piped display terms, removes whitespace wherever the grammar makes it optional and keeps one space where it is mandatory (after `AND`/`OR`/`MINUS`, between set items), and keeps quoted strings (term filters) and block comments. Operand order, brackets and refinement groups are never changed, and the result is re-parsed and checked against the original. ECL that does not parse is only put on one line, so Snowstorm still reports the error. `Confirm` minifies once, when **Create** or **Update** is clicked, before the add/delete preview and the save, so Snowstorm validates exactly what is stored. It is not run while the author types: `ecl-core` takes about a second to parse a term with no closing pipe, which is the state an expression is in while a term is being typed. (#1861)
- Tickets can now be cloned from the ticket drawer. A **Clone Ticket** button (`data-testid="ticket-clone"`) in `TicketDrawer` opens `CloneTicketModal`, which calls the new `POST /api/tickets/{ticketId}/clone` with a `TicketCloneRequest { copyAttachments, copyComments, title }` (flags default to `false`, the body may be omitted, and `title` is only sent when the default would not fit) and opens the new ticket in the same drawer. `TicketCloneService` maps the source to a `TicketDto`, retitles it `Cloned - <title>`, clears the ids and task association, and creates it through `TicketServiceImpl.createTicketFromDto`, so state, assignee, release, priority, schedule, ticket type, labels, external requesters (with request dates) and JSON fields (as new rows) are copied the same way as on any create. Additional field values are copied as entities, not through the create path, because that path re-parses stored `DATE` values as input and rejects legacy formats: shared-value (ARTG ID) and `LIST` values link the same row, others get a new row. The due date is set back to the source's afterwards, including none, because the create path calculates one from the priority when it is empty. The title is `Cloned - <title>` unless the request gives one; over 255 characters (`ticket.title` is `varchar(255)`) is a 400 `ticket-clone-title-too-long`, and the dialog shows an editable title in that case only. Comments (`Comment.copyOf`) and attachments (`Attachment.copyOf`, now including `jiraCreated`) keep the original's `created`, `createdBy`, `modified` and `modifiedBy`: `BaseAuditableEntity.keepAuditDetailsOf` holds the original in a `@Transient` field and a `@PrePersist` callback applies it after `AuditingEntityListener` has filled in the current user and time. Comments are saved oldest first and returned newest first, matching `Ticket.comments`' `@OrderBy`. Attachments are copied as new rows pointing at the same sha256-addressed file, so nothing is copied on disk and the reference-counted delete keeps the file while either ticket holds it. The clone is linked to the original with a `TicketAssociation` (clone as source). Products, bulk product actions, the task association and the original's other associations are not copied. Covered by `TicketCloneControllerTest` and `TicketCloneSpec.cy.ts`; `scripts/seed/ticket-clone-seed.sql` loads an open and a closed ticket to clone. (#2083)
- The backlog's **Create Ticket** dialog can now create several tickets at once. `CreateTicketModal` takes a new `allowMultiple` prop (set only by `TicketsActionBar`; the ticket and task association dialogs still create one ticket and hand it to `onCreated`). It holds a list of title rows: **Add title** (`create-ticket-add-title`) or Enter adds one, each extra row can be removed, and pasting multi-line text splits it into one row per line (`splitPastedTitles` in `createTicketTitles.ts`). Blank rows are ignored and titles are trimmed. Tickets are created one `POST /api/tickets` at a time, in row order, so their numbers follow the rows; no backend change. A created row leaves the form as soon as it is saved, so if one fails the rest stay for a retry and none is created twice, with an alert naming those already created. One title keeps the old behaviour (opens the ticket); several stay on the backlog with a snackbar listing the new numbers. The first row keeps the `create-ticket-title` test id, so existing specs are unchanged. Covered by `createTicketTitles.test.ts` and a new case in `BacklogSpec.cy.ts`. (#2082)

### Changed
- Upgraded `@aehrc/ecl-editor-react` from 1.1.2 to 1.8.0 and added `@aehrc/ecl-core` ^1.8.0 as a direct dependency, so one copy of `ecl-core` is installed (the editor 1.1.2 brought in `ecl-core` 1.1.2). `ecl-builder` 0.3.0 accepts the new editor (peer `^1.1.2`), and the `EclEditor` props it passes are unchanged. (#1861)

### Fixed
- Fixed links that carry their state in the query string opening that page's default view. `ProtectedRoute` recorded only `location.pathname` as the attempted route; on a cold load `user.login` is still null, so even a signed-in user is redirected through `/` and brought back to the recorded route, which had lost the query. It now records `pathname` plus `search`, so a Release Validation link to a build or finding, or a filtered backlog, opens what was shared. (ncts-tooling#138)
- Fixed the "Build, run integration test and publish" job failing in `frontend-maven-plugin:install-node-and-pnpm` with "Could not create symbolic link for pnpm executable". The `Cache UI node install dir` step restores `ui/node` with the plugin's `pnpm` symlink in a state the plugin treats as absent, so it tries to create it again over the existing path. A new step after the restore removes `ui/node/pnpm` so the plugin recreates it; Node and pnpm themselves stay cached. (ncts-tooling#138)

### Security

### Deprecated

### Removed

## [1.4.11] - 2026-11-10
- Fixed clicking a ticket in a task list throwing the author over to the backlog. The Tickets column in `TasksList` linked to an absolute `/dashboard/tickets/backlog/individual/:ticketNumber`, so from My Tasks, Tasks, Tasks Requiring Review or the Task Details table on the task edit page, opening a ticket navigated away from the page the author was working on. A ticket now opens in a drawer over the current page, which is what `/individual/:ticketNumber` means everywhere else in the app. The task-list pages get three *additional* sibling routes rather than a `/*` on the existing ones — an earlier attempt added the splat and changed how the three ranked against each other, which stopped My Tasks loading — so `/dashboard/tasks`, `/all` and `/needReview` still match exactly as before. The task edit page needed no routing change: its route already carries a splat, so a second `<Routes>` renders the drawer while the first keeps the task view mounted underneath on its `*` match, the same shape `TaskTicket` already uses. Opening in place is opt-in via a new `openTicketInPlace` prop, so the ECL refset task lists — which have no such route — keep their existing backlog link. (#2070)


## [1.4.10] - 2026-11-10
- Enabled undo and redo in the ticket comment editor — Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (and Ctrl+Y). Undo is a ProseMirror plugin rather than built-in editor behaviour, so without it the editor kept no history at all and the shortcut did nothing. `useExtensions` builds the Tiptap extension set by hand rather than using StarterKit — its own comment says it "incorporates all of the functionality that's part of starter-kit" — but the history extension was the one omission, and the array still ended with the comment marking where it should go. Tiptap 3 moved it out of `@tiptap/extension-history` and exports it as `UndoRedo` from `@tiptap/extensions`, which had to be added as a direct dependency: it was already present transitively via starter-kit, but pnpm's strict layout means a transitive package cannot be imported. (#2068)
- Fixed the AMT Precise Active Ingredient dropdown offering nothing when the active ingredient has no subtypes — reported for an iron injectable with active ingredient Ferric carboxymaltose, where the field was empty. Its ECL used `<@parent`, strict descendants, which excludes the active ingredient itself, so a substance with no subtypes and nothing modelled as a modification of it yielded no options at all. It now uses `<<@parent`, matching the Basis of Strength Substance field beside it and both equivalent NMPC fields — AMT's precise ingredient was the only one of the four using `<`. Verified against UAT: Ferric carboxymaltose went from 0 options to 1, and Amoxicillin, where the precise ingredients legitimately differ, went from 3 to 4 — growing by exactly the parent, with the existing options unaffected. (#1837)
- Fixed the "AD Edit – Dose Form: tablet to capsule" regression spec failing against UAT: its waits for the save request set only `responseTimeout`, so Cypress gave the app its default 5 seconds to send the request, and the dose form save, which looks up more concepts first, took longer. The save then went through after the test had given up, so each retry found nothing left to change and failed on a disabled Update button. The Editing and Refset regression specs now also set `requestTimeout: REGRESSION_TIMEOUT` on these waits, as the shared helpers already do. Test-only change. (#2056)
- Fixed the pnpm store never being cached by the lint, Vitest and Maven build jobs. They set the store location in `~/.config/pnpm/rc`, which pnpm 11 no longer reads, so pnpm used its default store and those jobs saved an empty `.pnpm-store` folder (a `mkdir -p` step hid the error). They now write `storeDir` to `~/.config/pnpm/config.yaml`. The e2e job template already passes `--store-dir` instead. CI only. (#2056)
- Fixed the search box on the External Requesters settings page doing nothing, and throwing `Cannot read properties of undefined (reading 'toLowerCase')`, when any requestor has no display colour. The Display Colour column's quick filter read the stored colour directly, and a requestor without one (production has several) has no colour name, so the filter threw and the whole grid stayed unfiltered. It now matches the colour the cell shows, where a missing colour is "default".
- Changed who can edit the description of a ticket an internal ("robot") account created, such as one from the Sergio automation. It was locked for everyone, including the account that created it; now that account can edit it and everyone else still cannot, with the "created by a robot account" tooltip. This lets the e2e tests, which log in to UAT as the internal snomio-author account, edit the tickets they create. Another internal account still cannot edit it. The rule is applied in the UI only, as before.
- Made the e2e specs work against UAT, whose data is a copy of production's (all test-only, apart from the rule above). SettingsSpec finds a new label, release or requestor through the grid's quick filter, since on UAT it is pages away; ExternalRequestorSpec scrolls to its requestor in a long list and clicks it without Cypress's visibility check, which a long scrolling popover defeats; DueDateSpec waits for the backlog search that carries the filter it set, since a slower environment can deliver the previous step's search later; AdditionalFieldsSpec uses whichever list-type field the environment has, and skips where there is none (UAT has none); the authoring regression spec names every concept the name generator could not, not only the branded container. The e2e job template now passes `--store-dir` to `pnpm install`, which pnpm 11 needs, so its cache step no longer fails the job.
- Fixed the UAT e2e pipeline failing in every Cypress job at "Install UI dependencies": the job template installed Node 20, but the pinned pnpm 11 needs Node 22.13 or later. It now uses Node 22, as the Maven build does. The template also skips the Cypress run, with a warning, when the commit under test predates the self-cleaning e2e suite (whose older specs, including ProductCreation, leave tasks and settings behind on the environment), or has no spec matching the requested pattern, rather than running or failing. CI only.
- Fixed quick search on the tasks list returning no records when the `All` rows-per-page option was selected. `All` was a page size of `-1`, which broke the grid's row-range arithmetic and dropped the last row — or every row, when the search matched only one. `All` is now a label on a page size of 100, the maximum the DataGrid supports, and falls back to `100` when the list is longer than that. (#2051)
- Bumped the dependencies with new HIGH and CRITICAL advisories, which were failing the `Dependency scan (Trivy)` job on every pull request: Spring Framework 7.0.8 to 7.0.9 (CVE-2026-47884, CRITICAL: remote code execution through spring-webmvc's XsltView), embedded Tomcat 11.0.22 to 11.0.25 (CVE-2026-65182, CVE-2026-65905, CVE-2026-68525, CRITICAL: authentication and security-constraint bypasses), Jackson 2.21.5 to 2.21.7 and 3.1.5 to 3.1.7 (CVE-2026-68497, CVE-2026-89407, CVE-2026-89425, CVE-2026-91776, CVE-2026-91777, HIGH: denial of service), and `prosemirror-view` 1.41.9 to 1.42.6 (CVE-2026-104847, HIGH: XSS when pasting into the comment and description editor). All are patch bumps within the same minor; `prosemirror-model` moves to 1.25.12 with it so the editor keeps a single copy. (#2052)
- Made the Cypress e2e job a reusable template (`pipelines/templates/cypress-e2e-job.yml`) so the UAT post-deploy pipeline in aehrc/ncts-argo can run the specs against UAT each time its image changes, from the snomio commit that image was built from. `azure-pipelines-e2e.yml` now uses the template and takes the target environment as run-time parameters (shown on the "Run pipeline" form) instead of queue-time `E2E_*` variables, and can include the regression specs. The regression specs now delete their task through Snomio's `/authoring-services` proxy rather than the Authoring Platform host, which UAT only reaches through its egress. CI only. (#2052)
- Fixed the first preview after turning on Update Mode being calculated as a new product rather than an update. The preview button set the update flag in its click handler, but the form's submit handler runs in the same click and read the flag from the previous render, so it called `$calculate` instead of `$calculateUpdate` while the loader said "Previewing update product". The submit handler now takes the flag from the Update Mode switch itself. Affects the medication and device forms. (#2052)
- Fixed the Tick and Flick members list not updating after members were added, retired or replaced. The list fetched its pages with local state rather than through React Query, so the invalidation each of those actions ran afterwards matched nothing, and the change only showed once the page was reloaded. The list is now a React Query query, so it refetches when the refset changes. (#2052)
- Added an "Open in TS Browser" link next to the refset name on the Tick and Flick refset page. It opens the refset on the task's branch, in the same way as the link on the product screens' Edit/Retire Concept panel. (#2052)
- Added Cypress regression specs for the regression testing guideline (`cypress/e2e/regression`): authoring a single-ingredient tablet, several pack sizes at once, a multi-ingredient cream, an injection vial with a diluent vial, and a combination pack; editing a product's BoSS, strength, dose form and description; and adding and retiring a Tick and Flick refset member and checking the result. Each spec creates its own task and ticket and deletes them at the end. They are left out of a default run; `npm run cypress:regression` runs them. Each scenario also has step-by-step manual instructions in `cypress/e2e/regression/manual/`. Added `data-testid`s to the Update Mode switch, the Edit Terms toggle and edit button, the Edit/Retire Concept panel, the Edit Terms term fields, the Search and Add window, and the Tick and Flick controls. (#2052)
- Skip composite unit check for unit without conceptId
- Added a Cypress spec for associating a task with a ticket (`TaskAssociationSpec`): adding a task from the ticket drawer, the task link appearing, and removing it. `/api/tasks` is stubbed, so no Authoring Platform task is involved. Added `data-testid`s to the Add Task, submit and remove controls. Test-only change. (#2050)
- Fixed an additional date field (Start Date, Effective Date and the like) letting a date outside the allowed range be saved while the field showed "Date is before the minimum reasonable date" (or after the maximum). The date picker flagged it, but the date itself was valid, so it reached the pending value and Save was enabled. Save is now disabled while the date picker reports an error. (#2049)
- Added a Cypress spec for additional fields (`AdditionalFieldsSpec`): a list value (AMT Flags) saving on selection and being removed by picking it again, deleting a saved value, and a date that does not exist or is out of range not being savable. Test-only change. (#2049)
- Added a Cypress spec for the ticket drawer (`TicketDrawerSpec`): saving and cancelling a description edit, the history panel listing a change, deleting a ticket from the drawer, clearing its release, status and schedule, and a closed ticket being read-only. Added `data-testid`s to the drawer's delete button and the description editor. Test-only change. (#2047)
- Added a Cypress spec for ticket associations (`TicketAssociationSpec`): linking one ticket to another, the link showing as "Linked to" and "Linked From" on the two tickets, an already-linked ticket being unavailable to link again, and removing the link. Added `data-testid`s to the association controls. Test-only change. (#2046)
- Reworked the weakest Cypress specs so each test checks real behaviour and removes what it creates. `TaskSpec` serves a stubbed `/api/tasks` and checks which tasks My Tasks, All Tasks and Tasks Needing Review show; it no longer creates Authoring Platform tasks it never deleted, or visits a route that does not exist. `SettingsSpec` replaces `SystemSettingsSpec`: for labels, releases and external requestors it creates, renames and deletes one, checks that one in use by a ticket cannot be deleted, and that a name cannot be reused; the old spec reused the names `a` and `TestIteration` and deleted nothing. `BacklogSpec` and `TicketSpec` are split into self-contained tests on their own tickets, without shared state, fixed waits or async test bodies. Test-only change. (#2045)
- Added Cypress e2e specs for the recent ticket and backlog features: the ticket due date and the backlog Due Date blank / not blank filter (including restoring it from a saved filter), saved filter update vs save as new, export presets and the CSV export, external requestors with a date requested (backlog dialog, ticket edit, bulk edit), attachment preview for non-Latin-1 filenames, clearing a priority, and the task list with a `Ready For Review` task. None of them touch Snowstorm or the product screens; each finishes in under a minute and removes what it creates. Added `data-testid`s to the controls they drive, and gave the backlog Refresh button its own (`backlog-refresh`); it had reused `backlog-bulk-add-external-requester`. (#2040)
- Fixed opening a link to a page of the app (from an email, a bookmark, or a new tab) sometimes landing on My Tasks instead of that page. Once the login check answers, `Authorisation` redirects to the page `ProtectedRoute` recorded, falling back to My Tasks; but `ProtectedRoute` only recorded a page while the user was logged out, and when the login check answered before the app config the page had already rendered with the user known, so nothing was recorded and the user was moved to My Tasks. `ProtectedRoute` now records the current page on every render, so that redirect keeps the user where they are, and the login page sends the user to the same recorded page instead of always to My Tasks. (#2048)
- Fixed the promote dialog always warning "Classification Not Current" after a completed classification, and always warning "No review completed" on a task that was not in review, even when it had review feedback. The UI's task type spelt two fields differently from what `/api/tasks` sends (`branchHeadTimeStamp` and `feedBackMessageStatus`, for `branchHeadTimestamp` and `feedbackMessagesStatus`), so both checks read `undefined`. The type now matches the API. (#2044)
- Fixed the promote dialog's check that a saved classification is current depending on the order activities arrive in from the traceability service: it compared against the last activity in the list, rather than the latest by date. (#2044)
- Fixed a task staying locked for editing after the reason for the lock had gone - most visibly "Classification is running" after the classification finished - until the page was left and reopened. The lock was set by effects that could only move towards locked (one ran only while the task was unlocked, the other only ever set it), so it never re-checked. It is now worked out from the task, the user and the branch on every render. (#2043)
- Fixed a reopened ticket still showing `Unable to edit ticket as it is "Closed"` on its edit controls: the message was set when the ticket was closed but never cleared. (#2043)
- Fixed a saved backlog filter losing its sort when it was loaded, if it was sorted on Ticket Number or Due Date. Saving stores a column with no special mapping under its own name, but loading only recognised the columns in a fixed list, so those two came back unsorted. Loading now treats an unrecognised name as the column of that name, mirroring how it was saved. (#2042)
- Fixed a saved backlog filter on a specific task losing that task when it was loaded. A specific task is saved as `taskAssociation.taskId`, but loading only recognised `taskAssociation` (the "no task" case), so the task filter was silently dropped. (#2042)
- Fixed the ticket store keeping stale copies of edited tickets. `mergeTicket` built the updated ticket list but never saved it, and modified the previous list in place when adding a ticket; `mergeTickets` then wrote back a copy taken before its merges. Because `getTicketById` reads that list first, the backlog's release and schedule editors could act on a ticket's old values. (#2042)
- Fixed Bulk Add External Requesters rejecting pasted values with "Multiple delimiters found" when they were pasted from Windows or Excel (lines ending in `\r\n`), or when a comma-separated list ended with a newline. (#2042)
- Fixed the product loading message ("Creating New Product [...]") removing subjects from the product model it was naming. `getProductDisplayName` used `pop()` on the model's subjects, so each render emptied them further, and it named the product after the second-last subject rather than the last. (#2042)
- The UI unit tests (Vitest) now run in CI. The Maven build has always skipped them (`skipUITests` defaults to `true` in `ui/pom.xml`), so they only ever ran on a developer's machine; a new `Test UI (Vitest)` job runs them beside the build, publishes the results to the pipeline's test tab and keeps a coverage report (`pnpm run test:coverage`, v8) as the `ui-coverage` artifact. Getting coverage to run exposed a fault in the Trivy override that moved `brace-expansion` 2.x consumers to 5.0.8: 5.x has no default export, and `minimatch` 8 and 9 call it as one, so any brace pattern they were given threw `brace_expansion_1.default is not a function`. Their consumers are now moved to `minimatch` 10.2.6, which is written against `brace-expansion` 5. Also removed the placeholder `tests/App.test.tsx`, and added `@testing-library/dom` (which `@testing-library/react` 16 expects as a direct dependency) and `@testing-library/user-event` for component tests. CI only; the application is unchanged. (#2041)
- Bumped `axios` from 1.18.0 to 1.20.0, clearing seven HIGH advisories (CVE-2026-101898, -101901, -101903, -101905, -101906, -101907, -101909): HTTP/2 proxy and DNS settings not applied, request socket hijacking, SSRF through bypassed redirect restrictions in the fetch adapter, and several denial-of-service paths. Every pull request was failing the `Dependency scan (Trivy)` job on these regardless of what it changed. (#2039)
- Fixed the task list failing with a 500, and the UI showing "It looks like we're having issues", whenever a project held a task in the Authoring Platform's new `Ready For Review` status. `Task.Status` did not list that value, so Jackson rejected the whole task list rather than the one task, which also broke the backlog and product authoring screens that load it. `Ready For Review` is now a known status.
- Added the `NCTS project sync` workflow, which tells aehrc/ncts-tooling when an issue here changes so the NCTS Tooling board (aehrc project #46) picks it up straight away. CI only; the application is unchanged.

### Added
- Added a Release Validation page, reached from the header indicator, showing the daily RVF build: a strip of recent runs, status, error, warning and passed counts, and the failing and warning assertions with their type, resolved groups and instance counts. Opening one slides out a drawer with the failing rows, a **Load affected concepts** button and a **Download CSV** of every row. New `GET /api/rvf/runs`, `/runs/{id}/report`, `/runs/{id}/failures`, `/runs/{id}/failures.csv`, `/assertion-groups` and `/concept-names`. The report and failing rows are passed through as RVF returns them and parsed in the browser (`ui/src/pages/rvf/rvfParser.ts`) - Lingo is in the path only because the NCTS token never leaves the server. Group membership is not in a report at all: it is resolved from `GET /assertions`, matched on lower-case UUID and intersected with the run's own group list, cached six hours. `failureCount` of `-1` is RVF's sentinel for an assertion that never completed and reads as such rather than as a count. Concept names come from Snowstorm on request, and the drawer says they are the authoring branch's names rather than the validated build's. The RVF WebClients also needed a 64MB in-memory limit: a daily report is around 595KB against a 256KB default, which failed the read in a way indistinguishable from the server being down. (ncts-tooling#138)
- Added a Release Validation indicator to the header, beside Service Status, showing the latest daily and release RVF builds - outcome, the release validated, failure counts, when each last ran and last succeeded, and a link to the report. Green is a clean run, amber a run that produced no result or one getting old, red failing assertions or one too old to describe current content; the badge takes the worst of the builds, and a kind that is looked for and not found counts as amber. It reads `GET /result` from the NCTS RVF server, or, where a server cannot list its own runs, the project's validation through the Authoring Platform. See `docs/CONFIGURATION.md` for the settings; the indicator is hidden unless they are set. (ncts-tooling#138)
- Changing a ticket's priority on the ticket screen now offers to replace a due date it already has with the one the new priority gives. New `GET /api/tickets/{ticketId}/dueDate/calculated` returns `{ dueDate }`, the date the ticket's current priority derives, ignoring any due date already set. `CustomPrioritySelection` calls it after a priority change when `offerDueDateRecalculation` is set - the ticket drawer only, not the backlog grid - and shows a `ConfirmationModal` when the two dates differ. Setting a priority still never overwrites a due date by itself. (#1949)
- Added "Has" and "Has none of" to the backlog's Labels and External Requesters filters, so a filter such as "has AMT but not MC" can be built. They replace the single Equals / Not Equals rule (`maxConstraints={1}`). "Has" keeps the any/all switch; "Has none of" is sent as `!=` with `or`, which is what the old Not Equals + Match Any sent, so those saved filters load as "Has none of". An old Not Equals + Match All rule ("missing at least one of") still searches, but the filter shows it read-only with a Remove button. (#2062)
- Added OR groups to the backlog. **+ OR group** starts another set of column filters; a ticket shows if it matches every filter in any one group. `SearchConditionBody` gains `orGroups` (groups 2 onwards; `searchConditions` stays group 1) and `quickSearch`. Both are optional, so filters saved before them parse and mean what they did. A search may have at most 10 groups (`InvalidSearchProblem`). My Backlog has no group bar; user-defined tables run every group of their saved filter. (#2062)
- Added `WHATS_NEW.md`, a plain-language changelog for the people who use the app, beside this technical one. The changelog window (About box → View Changelog) now opens on it, with a **Technical details** tab for `CHANGELOG.md`, and the "new version released" notice follows it, so a technical-only change no longer prompts users. Because the stored hash now comes from a different file, every user sees the notice once after this deploys. HTML comments in either file are no longer rendered as text. `scripts/changelog.py` `release`, `new-unreleased` and `check-duplicates` handle both files; `check-updated` raises a pipeline warning when a PR updates `CHANGELOG.md` but not `WHATS_NEW.md`. `WHATS_NEW.md` is `merge=union` too. CLAUDE.md says how and when to update each. **The "Snomio Maven Release" pipeline must now commit `WHATS_NEW.md` alongside `CHANGELOG.md`.** (#2058)
- Selecting a priority on a ticket now fills in the due date automatically. The due date is the
  requested date plus the SLA offset for that priority — 30 days for priority 1, 60 for 2, 180 for
  3 and 360 for 4. The requested date is the earliest "date requested" across the ticket's external
  requestors, falling back to the date the ticket was created when there is no external requestor
  or none of them carry a date. A due date already on the ticket is never overwritten, so a date an
  author set by hand stands. The offsets are held on the priority bucket rather than in code, so
  changing an SLA is a data update rather than a release. Applies to bulk edit from the backlog as
  well as the individual ticket form. (#1949)
- The bulk import screen (Bulk Add External Requesters, reached from the backlog) now captures the
  whole batch's details in one pass: a request date that defaults to today and can be set back, a
  priority, a due date pre-filled by applying that priority's due date rule to the request date and
  still editable, and a single bulk comment applied as a comment on every ticket in the batch — typically
  the Terminology Support Jira link. All of these are optional, and so is the external requester, so
  a batch of ARTG IDs on its own is still a valid import. On an ARTG ID that already has a ticket
  the priority only fills a blank one, leaving triage already done alone, while an explicit due date
  is applied. Bulk-added external requesters now carry the request date, which they previously did
  not. (#1959)
- Added an "Edit Priorities" settings page, reached from the profile menu. Priorities can now be
  created, renamed, re-described, deleted and dragged into order from the UI, and each one's due
  date SLA is editable there — turning on "No due date" means a ticket given that priority gets no
  due date. Changing an SLA affects tickets given that priority from then on; tickets that already
  carry it keep the due date they have. A priority that tickets are still assigned to cannot be
  deleted. (#1949)
- Added a Cypress spec for due dates derived from a priority (`PriorityDueDateSpec`): choosing a priority fills a blank due date and leaves one already set, a "No due date" priority gives none, the bulk import screen previews the due date for a day-count rule and an end-of-next-month rule, and the Edit Priorities page creates, edits and deletes a priority but refuses to delete one a ticket has. Each test makes its own priority with a known rule and removes it afterwards, so none depends on, or changes, the real priorities. The two bulk import tests that were in `BacklogSpec` moved here. Test-only change. (#1957)
- Added a **Create New Ticket** button to both Add Ticket Association dialogs: the one on a ticket and the one on a task. It creates a ticket from a title and links it to that ticket or task in one step, so authors no longer have to go to the backlog to create the ticket first. (#1953)
- Added Cypress tests for **Create New Ticket** in both Add Ticket Association dialogs. On a ticket, `TicketAssociationSpec` creates a ticket from the dialog and checks it is linked from the current ticket, the author stays put and the dialog closes. On a task, `TaskAssociationSpec` does the same from a stubbed task, served as assigned to the logged-in user so its Add Ticket button is enabled. Both delete the ticket they create. Test-only change. (#2037)
- Duplicate tickets can now be merged. Selecting exactly two tickets in the backlog and choosing "Merge Tickets" opens a preview of everything that would transfer, and on confirmation the discarded ticket's comments, attachments, description (added as a comment), external requester and request-date history, labels, additional field values, registry payloads and links to other tickets move to the retained ticket, which is then the only one left. The newer ticket is merged into the older one by default and the direction can be overridden; attachments transfer unless the user opts out; and where both tickets hold a differing value for the same additional field, the author picks which to keep rather than the ticket silently ending up with two values of one type, which would have made it uneditable. Transferred comments carry a "Merged from AMT-000000" chip, stored in a new `merged_from_ticket_number` column rather than prepended to the comment body so it survives the comment being edited and cannot be set by a client; the ticket history shows them as merged rather than simply added. A merge is refused, naming what is in the way, if the ticket being discarded has authored products, bulk product actions or an authoring task association - each is work a merge would otherwise delete, and the block is one-directional, so swapping which ticket is retained is usually the remedy. A closed ticket can be merged away but cannot be the ticket kept, since merging into it would reopen signed-off work. The whole merge is one transaction: if anything blocks it, both tickets are left exactly as they were. (#1960)
- Rewrote the ticket merge Cypress spec (`TicketMergeSpec`) to the self-cleaning pattern, so it is safe to run against UAT. The old spec filtered the backlog by the word "Merge" and merged the first two rows, which on UAT's production data could have deleted a real ticket. Each test now creates its own uniquely titled tickets and deletes them afterwards. It covers merge mode and the two-ticket cap, the preview keeping the older ticket by default, cancelling, a merge that moves a comment, and a merge blocked by an authoring task until the direction is flipped. Test-only change. (#1988)


### Changed
- Priority 2 now follows the release calendar, and the release rule takes a count instead of being one rule per distance. `DueDateRule.CURRENT_RELEASE_END` is replaced by `RELEASE_END` plus a new `releasesAfter` field on the priority bucket (column `releases_after`, `NOT NULL DEFAULT 0`, `CHECK >= 0`): 0 is the release the requested date falls inside, 1 the release after it, and so on. `IterationRepository.findAfter` lists the later releases soonest-ending first, each both starting and ending after the covering one so a window nested inside it is not counted; `TicketDueDateService` takes the Nth. It falls back to the offset when the request is outside every window or fewer than N later releases are set up. A negative count is refused with a 400 (`InvalidPriorityBucketProblem`); a missing one reads as 0. `V1_46` adds the column, moves every `CURRENT_RELEASE_END` priority to `RELEASE_END` with 0, and sets priority 2 to `RELEASE_END` with 1 and a 60 day fallback; V1_43 had made it the end of next month. The Edit Priorities page edits the count, labels it "Release end", "Next release end" or "Release end + N", and the Bulk Add External Requesters preview (`priorityUtils.calculateDueDate`) mirrors it. (#1949)
- `SnowstormClient.getRefsetMembers` gained an `includeInactive` overload so callers can see deactivated reference set members; the existing signature still returns active members only. sergio needs it to reactivate a removed member instead of creating a duplicate, which failed the RVF SIMPLE REFSET 1:1 assertion. No behaviour change in Lingo. (#2073)
- The backlog quick search is now sent as `quickSearch` and ANDed with every filter group, instead of as three `or` conditions mixed in with the column filters. `TicketPredicateBuilder` builds one expression per condition and per group, and no longer guesses a quick search from the keys (`isQuickSearchField`, removed). Conditions on ticket number, title or comments marked `or` - older saved filters, and the ticket autocomplete - are still ORed together and ANDed with the rest. Saved filters keep the quick search text and load it back into the box. GET `/api/tickets/search`, whose conditions are all `and`, now ANDs title and ticket number. (#2062)
- `TicketRepositoryCustomImpl` now left joins every single-valued association a search or sort goes through, once each. Before, only some operations added the join, and the implicit inner join otherwise dropped tickets where the association is empty - tickets with no release from an OR group, and tickets with no schedule from Schedule Not Equals. (#2062)
- A priority's due date SLA can now follow the release calendar. A priority set to "the end of the
  release the request landed in" dues the ticket on the end date of whichever release's start/end
  window contains the request date. Priority 1 is seeded that way; a request made outside every
  release window, or made at a deployment whose release dates are not filled in, falls back to the
  priority's own offset, so an unconfigured release calendar never leaves a ticket without a due
  date. Overlapping release windows resolve to the soonest end date, and a release missing either
  its start or its end date is skipped rather than half-read. (#1949)
- A priority's SLA offset is now a number, a unit (days, weeks or months) and a rounding rule (none,
  or the end of that month) rather than a plain count of days, and the settings page edits all
  three. A day count cannot express an SLA agreed in whole calendar months: a one-month SLA on a
  request that arrived on 16 July is due 31 July, where 30 days makes it 15 August. One month
  rounded to the end of the month is "the end of next month"; zero months the same way is "the end
  of the month the request arrived in". Priorities 1 and 2 are now both seeded to the end of next
  month — priority 1 as the fallback for its release rule — and priorities 3 and 4 keep the 180 and
  360 day offsets they had. Every other priority keeps the exact dates it produced before, since
  the new unit and rounding default to days and no rounding. Note for API callers: `slaDays` on the
  priority bucket is now `slaOffset`, joined by `slaOffsetUnit`, `slaRounding` and `dueDateRule`; a
  request that omits the three new fields still behaves as it did. (#1949)

### Fixed
- Fixed dates on the ticket screen following the browser's locale, so a US-English browser showed them month first. The due date (view and date picker), the header's created and last updated dates, and the ticket history now use `DATE_FORMAT` (DD/MM/YYYY). The read-only due date also parsed its `LocalDate` with `new Date()`, which reads it as UTC midnight and shows the day before anywhere west of UTC; it now goes through dayjs. (#1949)
- Made task status decoding tolerate statuses Lingo does not know about. When SNOMED International added `Ready For Review` (deployed 29 October), one task in that status failed Jackson's decoding of the whole Authoring Platform task list, so the `all-tasks` cache never refreshed (`not one of the values accepted for Enum class`). `Ready For Review` itself was already added on main in #2044; `Task.Status.fromValue` now maps any other unrecognised value to `UNKNOWN`, logging a warning once per value, so the next new status degrades to Unknown for that task instead of breaking every screen that loads tasks. `UNKNOWN` is in neither `close-ticket` nor `remove-association`, so such a task never closes its tickets or loses its associations. The UI also lists `Ready For Review`, with its own icon and colour; the task status icon had shown it, and any other status it did not list, as Deleted, and now falls back to Unknown.
- Fixed a Labels or External Requesters filter on Unassigned plus other values ignoring Unassigned: `TicketPredicateBuilder` built the "is empty" expression and discarded it. Has [Unassigned, AMT] now also finds unlabelled tickets, and Has none of [Unassigned, AMT] leaves them out. Unassigned is joined to the other values with the rule's own and/or, so Has all of [Unassigned, AMT] finds nothing rather than unlabelled tickets plus AMT tickets. (#2062)
- Fixed the Ticket and Title column filters being ORed with each other, and the quick search widening a Title column filter rather than narrowing it. Both came from `isQuickSearchField` treating any two of ticket number, title and comments as a quick search. Saved filters with those combinations now return fewer tickets, which are the right ones. (#2062)
- Fixed the Task ID filter "Not Equals Unassigned" returning tickets with no task instead of tickets with one. (#2062)
- Fixed changing a ticket's priority failing with an internal server error whenever the ticket
  already had one. Setting a priority for the first time worked; every change after it returned a
  500. Loading a ticket that already carries a priority puts an uninitialised Hibernate proxy for
  that priority in the session, the endpoint handed that proxy straight to Jackson, and with no
  Hibernate module registered Jackson tried to serialise the proxy's internals and threw. The error
  arrived after the transaction had committed, so the new priority and its due date were saved every
  time and only the response failed — the UI reported an error over a change that had actually gone
  through. (#1949)
- Fixed creating a ticket through `POST /api/tickets` with both a priority and a due date losing
  the supplied due date to the one derived from the priority. A new ticket starts blank, so the
  caller's date was never on it for the "only fill a blank due date" rule to protect. The date is
  now carried across before the priority is applied. Creating a ticket with a priority and no due
  date derives one as before. (#1949)
- Fixed creating a priority failing with a 500 (duplicate key on `priority_bucket_pkey`) on a database whose priorities came from the migrations. `V1_14` inserted the original priorities with explicit ids and never advanced the id sequence, so each new priority collided with one of them until the sequence had passed them all. Nothing created priorities from the UI before the Edit Priorities page. `V1_44` moves the sequence past the highest id in use. (#1957)


### Security
- Bumped `dompurify` from 3.2.6 to 3.4.17 and forced the copy `monaco-editor` pins (3.2.7) to `^3.4.17`, clearing GHSA-mrv2-3pqr-j5jr (HIGH). Forced `follow-redirects`, reached through `axios`, to `^1.16.2`, clearing CVE-2026-111755, CVE-2026-111756 and CVE-2026-116689 (HIGH). Both overrides are in `ui/pnpm-workspace.yaml`. These were failing the Trivy dependency scan on `main` and every PR. (#2062)
- Bumped the `@tiptap/*` editor packages from 3.10.1 to 3.30.5, clearing GHSA-j95f-988m-3j2f, a
  HIGH quadratic-ReDoS advisory against `@tiptap/core`'s default Markdown attribute parsers
  (vulnerable from 3.7.0, first patched in 3.30.5). The comment and description editors are the
  affected surfaces. (#1957)
- `PUT /api/tickets/priorityBuckets/{id}` now binds its request body to `PriorityBucketDto` rather
  than the `PriorityBucket` JPA entity, matching the create endpoint. Binding a body straight onto
  a persistent entity lets a caller supply `id`, `version` or the audit columns. The service
  already copied only the editable fields, so no field was actually assignable this way and the
  accepted JSON is unchanged — the DTO carries the same field names. (#1957)

### Deprecated

### Removed

## [1.4.9] - 2026-09-25
- Fixed a product save failing against a locked branch being reported to the author as a fatal 500 server error. `SnowstormClient.waitForBranchLock` already waits out a lock that is present when a request starts, and gives up with a 423 LOCKED after 10 seconds, but the branch can be locked in the window between that check passing and Snowstorm beginning the bulk change — a classification, promotion or rebase starting on the task is enough. Snowstorm reports that as a failed batch whose *message* is "Branch ... is already locked", and it was surfacing as a `BatchSnowstormRequestFailedProblem` (500), which is both wrong — the branch being busy is an expected transient condition, not a server fault — and unactionable, since the author got a generic server error. A batch that fails on a branch lock is now a `BranchLockedProblem` (423) naming the branch and saying what to wait for. Because 423 is a 4xx, the existing `ClientErrorNoiseFilter` stops it reaching Sentry at all, where it had been landing as an unhandled fatal. The message also tells the author what it means for their data: the failed batch itself wrote nothing, because Snowstorm takes the branch lock before applying any content, but a single save issues several independent writes — property-only updates in one batch, created concepts in another, then refset memberships, then the ticket update, with a blob-storage upload before any of them — so an earlier step that already succeeded is not rolled back, and the product should be re-opened before retrying. `BranchLockedProblem` now carries guidance in all three places it is raised. Also stopped a failed batch that reports no concept ids throwing a `NullPointerException` from `Objects.requireNonNull` in place of Snowstorm's actual failure message — which is exactly the shape a batch that failed before doing any work returns. (IEDC-9351)
- Renamed the `Nutritional` option in the Target Model dropdown to `Nutritional/Consumer Health`, as requested by HSE.
- ARTG ticket content is now composed in one place — submission-gateway — rather than here and in the TGA feed processor separately, and this application accepts the whole of it rather than a name and a description. `TicketMetadata` gained the state, schedule, priority bucket, label removals, register snapshot, additional field values and changed-flags a caller resolved, so a caller that had composed that content no longer has to create the ticket and then patch it — which cost a second write and left a window in which the ticket existed without it. Updates from such a caller are now symmetric with creation: an update could previously only ever *add*, so a label derived from register content stayed on the ticket after the content stopped justifying it, and a composed description was filed as a comment instead of becoming the description. Callers that submit a bare identifier are unchanged — they composed nothing, so their description really is an addendum. Additional field values now follow the caller's order, which is the display order (ARTG ID, start date, effective date for ARTG tickets); `Ticket.additionalFieldValues` and the two shared paths that build them were `HashSet`s, so the order reaching the join table came out by hash — this affects all ticket creation, not only ARTG. The `ARTGID` dedupe stamp is merged into the caller's fields rather than appended, because a ticket whose stamp was *replaced* would be invisible to the very lookup that created it. Creation now also claims the work identity first, closing a race in which two callers submitting the same ARTG ID both found nothing and both created a ticket. `SergioService`, the `sergioApiClient` bean, `sergio.base.url` and the `processArtgId` method that called them are removed, which ends an availability inversion: this application could not create a ticket by ARTG ID while a nightly batch job was unavailable. The ticket is still created here, so a caller's external requestors, labels and description addendum are merged exactly as before. Two cautions for whoever touches this next: `TicketMetadata` exists as two classes, one here and one in submission-gateway, matched only by JSON field name — a name that differs on one side is silently dropped rather than rejected, so they must change together; and **deployments must set `submissiongateway.base.url` and the `submissiongateway.oauth2.*` client credentials issued to this application, because there is no local fallback and ARTG ticket creation fails without them.** (#1980)
- Bumped every `@tiptap/*` package from 3.10.1 to 3.30.5, clearing GHSA-j95f-988m-3j2f, a HIGH quadratic ReDoS in Tiptap's block and inline Markdown attribute parsing. `@tiptap/core` is reached both directly and through `mui-tiptap`, so the three `pnpm.overrides` entries (`@tiptap/core`, `@tiptap/pm`, `@tiptap/react`) were moved in step with the 35 direct dependencies — pinning only the direct ones would have left the copy `mui-tiptap` resolves untouched. The editor is used for ticket descriptions and comments, which accept pasted content, so the parser is reachable with attacker-influenced input. Every pull request was failing the `Dependency scan (Trivy)` job on this regardless of what the branch changed. (#1979)


## [1.4.8] - 2026-09-22
- Fixed the atomic screen loading a product as a blank form — no data, no spinner and no error — when it was opened straight after viewing a product in view mode. The authoring screens wrote their form state from *inside* the React Query `queryFn`, via a `setFunction` callback, so the state setters that ran belonged to whichever component instance created the query rather than the one currently mounted. React Query executes one `queryFn` per query key and dedupes every other observer onto it: opening a product in view mode unmounted the authoring screen while its request for the same key was still in flight, the next authoring instance subscribed to that existing query, `queryFn` never ran again, and the setters that fired belonged to the unmounted instance. The response arrived and every write was silently discarded. Results are now applied from the query's `data` in an effect, so each observer populates its own state from the result it receives and it no longer matters which instance performed the fetch. Clicking a different product always worked because it used a different key and so ran its own `queryFn`, which is why this only ever reproduced against a product that had just been loaded. A failed load is also reported now instead of rendering an empty form — the hook previously had no error path at all, so a 404 on a stale row was indistinguishable from a successful load of an empty product. `useTicketProductQuery` and `useTicketProductAuditQuery` additionally include the ticket id in their query keys, which they previously omitted. The mount-time form reset now runs as a layout effect so that it is guaranteed to precede the effects that apply a loaded product: those are declared above it, and applying a result during mount rather than asynchronously after it means a passive reset would run last and wipe what they had just written.
- Fixed every concept Snomio creates being persisted as Primitive regardless of how its axiom was modelled — reported as VMPP and AMPP showing as Primitive, with failed assertions in the validation report, after a product's modelling was edited in the atomic screen and re-classified (a Sona Vitamin, and a Sodium Chloride 30% injection where a strength was changed from milligram to gram). `SnowstormDtoUtil.toSnowstormConceptView` derived the concept-level `definitionStatusId` by comparing the SCTID `DEFINED.getValue()` (`900000000000073002`) against the axiom's `definitionStatus`, which holds a name (`FULLY_DEFINED`) rather than an SCTID. The two fields carry different vocabularies, so the comparison could never match and PRIMITIVE was written every time. It went unnoticed for so long because the create response was built from the axiom, not from what was stored: `ProductCreationService` copies the definition status back onto the returned concept from the axiom, which was correct all along, so a concept looked Fully Defined immediately after creation and only showed as Primitive on reload. The comparison now reads the axiom's `definitionStatusId`. Concepts created before this fix carry the wrong definition status in the terminology server and are not corrected retrospectively.
- Corrected the atomic data extraction log messages that misreport an absent relationship as a duplicate one. `MedicationService` and `DeviceService` both logged "There are more than one relationship found for unbranded product" from the `else` of a `size() == 1` check, so a product with *no* `Has Other Identifying Information` — which is normal, most products carry none — was reported at SEVERE as having too many, naming neither the product nor the count. `AtomicDataService` had the same shape. Absence is now logged at FINE and only a genuine count mismatch is logged at SEVERE, in both cases naming the product and the actual count. The "Expected 1 active ingredient for precise ingredient ..." extraction failure also interpolated a joined list of concept ids that rendered as an empty string when nothing was found, producing "but found  for product ..." — it now reports the count, listing the ids only when there are some. These messages sent an investigation of a genuine multi-component pack failure down the wrong path for some time.
- Fixed loading a multi-component pack in the atomic screen failing with "Expected 1 active ingredient for precise ingredient ... for product ...". A pack whose contained products sit under different MP-only (VTM) concepts — Pabrinex Intravenous High Potency, whose two ampoules are modelled under `988791000220107` (ascorbic acid, nicotinamide, glucose) and `988801000220108` (thiamine, riboflavin, pyridoxine) — contributes more than one concept at each model level. NMPC contained products state only precise active ingredients, so `MedicationService` recovers the active ingredient from the VTM, but it selected that VTM with `findFirst()` over the whole pack's type map (a `HashMap`, so an arbitrary choice) and never scoped the lookup to the product being processed. Whichever VTM won, the precise ingredients belonging to the other ampoule could not resolve and extraction failed for the whole pack. The MP-only and clinical drug concepts are now resolved per product by walking its stated IS-A links, falling back to the previous behaviour when that is inconclusive. The content was correctly modelled; no authoring change is needed. Note the error names an arbitrary one of the affected substances and reports the *package* id, which made it look like a modelling defect in that substance.
- Forced the transitive `fast-uri` dependency up to 3.1.6, clearing four HIGH severity findings that blocked the Trivy scan: CVE-2026-75899, CVE-2026-75931, CVE-2026-75975 and CVE-2026-76172, all server-side request forgery or host confusion via URI parsing. The `ui/pnpm-workspace.yaml` override already pinned `fast-uri` to `^3.1.5` for an earlier advisory, and 3.1.5 is itself affected; it is reached only transitively through `ajv`, whose own range (`^3.0.1`) already permits the patched version, so nothing else re-resolved — the lockfile diff is `fast-uri` alone.
- Fixed the quick filter on `/dashboard/tasks` dropping the most recently typed characters. `GridToolbarQuickFilter` holds the typed text in its own state and only commits it to the grid's filter model after a 500 ms debounce, so anything re-initialising that state reverts the box to the last committed value — losing exactly the characters typed since. Two things churned it on every render: `quickFilterParser` was an inline arrow in `TableHeaders`, and `GridToolbarQuickFilter` keys `updateSearchValue`, the debounced updater built from it, and the effect that syncs the input back from the filter model all off that function's identity; and `TasksList` passed fresh `slots`/`slotProps` object literals, so the toolbar churned whenever the list re-rendered, which it does on every tasks refetch (`useAllTasks` polls on a 60 second `refetchInterval`). The parser is now defined once at module scope and both grid props are memoised.
- Fixed every `@CacheEvict` on `CachingConfig` and the `@Cacheable` IMS auth-cookie lookup silently doing nothing. `CachingConfig implements CachingConfigurer` while overriding none of its methods, and Spring resolves `CachingConfigurer` beans while it is still building its caching/async infrastructure — so `CachingConfig` and, transitively, its whole constructor graph were instantiated before `BeanPostProcessor` registration finished. 220 beans were logged at startup as "not eligible for getting processed by all BeanPostProcessors", `CachingConfig` itself never received an AOP proxy (so `emptyUsersCache`, `emptyJiraUsersCache`, `refreshSnowstormStatusCache`, `refreshApStatusCache`, `refreshCompositeUnitCache` and `refreshUniNumeratorDenominatorCache` evicted nothing, leaving the snowstorm/AP status caches stale for up to 5 minutes instead of 60 seconds and the unit caches for up to 25 hours instead of 1 hour), and neither did `ImsService`, so `getDefaultCookie()` re-authenticated against IMS with username and password on every single call instead of reusing the cached cookie. Removing the no-op interface takes the warning count to zero and restores auto-proxying for all of them. A new `ProxiedAnnotationIntegrityTest` boots the real application context and fails the build if any bean declaring `@Cacheable`/`@CacheEvict`/`@CachePut`/`@Caching`/`@Async` is not actually proxied. (#1973, alternative to #1972)
- The timezone Snomio resolves calendar dates against is now configurable via `snomio.timezone`, defaulting to `Australia/Brisbane` so existing deployments are unchanged. It was previously hardcoded to Brisbane at five sites, plus a fixed `+10:00` offset in `InstantUtils.formatTimeToDb`, with no property, JVM flag or container environment variable able to override any of it — and the ticketing subsystem those sites belong to is not gated by model type or Spring profile, so the Irish NMPC deployment ran on Australian dates. The visible effect there: an external requestor added after 15:00 IST (14:00 GMT in winter) was recorded against *tomorrow's* date, and that date flowed into the backlog CSV export. Also affected were export filename timestamps, the `dd/MM/yyyy` rendering of date additional fields, and the day boundaries a due-date search snapped to. Ticket audit timestamps, which used the JVM default zone (UTC in the container) and so disagreed with every other date shown, now follow the same configured zone. Deployments outside Australia must set `snomio.timezone` — the Irish instance wants `Europe/Dublin`. Also fixes `TicketControllerContainerTest.testCreateOrGetTicketDifferentExternalRequestorCreatesSeparateTicket`, which asserted against the JVM default zone rather than the zone the service uses and so failed every CI build starting at or after 14:00 UTC, blocking unrelated PRs for roughly 40% of the day. (#1964)
- Bumped the `fast-uri` pnpm override from `^3.1.5` to `^3.1.6` (resolves to 3.1.7), clearing four HIGH server-side request forgery advisories against `fast-uri` 3.1.5: CVE-2026-75899 (repeated hostname percent-decoding), CVE-2026-75931 (host confusion via skipped IDN canonicalization), CVE-2026-75975 (malformed IPv6 normalization) and CVE-2026-76172 (URI parsing flaw enabling SSRF and redirects). It is a production dependency, reached through `@rjsf/validator-ajv8` -> `ajv` -> `fast-uri`. The override already existed and was pinned to a version that was patched when it was written; these advisories moved past it. Every pull request was failing the `Dependency scan (Trivy)` job on this until now, regardless of what the branch changed. (#1978)
- Fixed attachments whose filename contains a character above U+00FF — a bullet, em dash, curly quote or any non-Latin script — showing "Unsupported file type" instead of a preview in the ticket screen. `AttachmentController` built the `Content-Disposition` header by concatenating the raw filename into it, and HTTP/1.1 header values are written as ISO-8859-1: Tomcat silently drops the *entire* header rather than send a value it cannot encode. The download therefore arrived with no filename at all, and the viewer works out whether it can render a file from the filename extension, so it fell through to the unsupported-type message. The file itself was never affected — downloading it worked and the PDF opened fine, just saved as `download.pdf`, which is `file-saver`'s fallback when it is handed an empty name. Names like `CMI • Green Weekend - Jungle Cake • 15g.pdf` are common on attachments sourced from suppliers. The header is now built with Spring's `ContentDisposition`, which keeps the plain `filename` parameter inside ISO-8859-1 and carries the exact name in the RFC 5987 `filename*` parameter; the UI reads `filename*` in preference to `filename`, so the true name survives for both preview and download. Two further defences: an attachment with a blank filename is now served as `attachment-<id>` rather than nothing, and the viewer falls back to the response content type when no usable extension is available, so a missing filename can no longer by itself make a file unpreviewable. (#1991)
- The backlog's Due Date column filter gained "Is Not Blank" and "Is Blank" match modes. Filtering on a due date previously meant picking an exact date or a range, which is little help when the question is "which open tickets have a due date at all" and every ticket carries a different one; "Is Not Blank" answers it directly, and combines with a State filter to list the open tickets that are waiting to be completed. The "Export Backlog to CSV" report shares the same search, so the new modes narrow an export too. Also fixes two faults found in the same code: a saved search never restored its due date filter at all (the filter was written out but had no case to read it back), and restored a saved created-date filter to an Invalid Date because it was parsed as day-first when it is saved as an ISO datetime; and the Due Date and Created columns were rendered in the backlog grid even when a user-defined table excluded them, because their column-visibility check was wired into a calendar-mode conditional rather than guarding the column. (#1961)
- Bumped the `netty.version` override from `4.2.16.Final` to `4.2.17.Final`, clearing CVE-2026-75595 (GHSA-c4c3-7fpv-j4q5, CRITICAL): a fragmented TLS ClientHello defeats Netty's SNI routing and falls back to the default `SslContext`, so a connection can be routed to the wrong virtual host. Netty is a production dependency, reached transitively through `spring-boot-starter-reactor-netty` -> `reactor-netty-http`. The override already existed and was pinned to a version that was patched when it was written; this advisory, published on 2026-09-08, moved past it. Every pull request raised since then was failing the `Dependency scan (Trivy)` job on it regardless of what the branch changed, and because `snomio_build_test_publish` lists `trivy_scan` in its `dependsOn`, the integration tests were being skipped entirely rather than run and reported. (#1961)
- Bumped the pinned `@tiptap/*` packages from `3.10.1` to `3.30.5`, clearing GHSA-j95f-988m-3j2f (HIGH): quadratic ReDoS in Tiptap's block and inline Markdown attribute parsing, which affects `@tiptap/core` from 3.7.0 up to 3.30.5. Tiptap is the editor behind ticket comments (`CommentAuthoror`, `Toolbar`, `useExtensions`), so the comment box is where a regression would show. All 35 pinned packages move together because they are pinned to an exact version and Tiptap ships its extensions in lockstep; the jump stays inside major 3. Published on 2026-09-08, three hours after CVE-2026-75595 above, which is why clearing Netty alone did not turn the `Dependency scan (Trivy)` job green. (#1961)


## [1.4.7] - 2026-08-14


## [1.4.6] - 2026-08-14
### Added

### Changed

### Fixed
- Fixed updating a ticket that already has an external requestor failing with an internal server error (`duplicate key value violates unique constraint "uq_ticket_external_requestors"`). Saving a ticket rebuilt its external requestor associations by deleting them all and recreating them, and the recreated rows were written before the deletes, colliding with the rows still in the table. The associations are now reconciled in place, which also stops each save churning their audit history. Affects the backlog bulk update as well as the single-ticket update and patch endpoints. (#1780)
- Fixed bulk-editing tickets from the backlog failing with a "Malformed JSON request" error whenever an external requestor was added. The bulk edit sent the selected external requestor as-is, but a ticket carries its external requestors keyed by `externalRequestorId` rather than by their own `id`, so the server rejected the request. The same mismatch also meant a requestor already on a ticket was added a second time, and that "external requestors to remove" silently did nothing; both now work. (#1780)

### Security

### Deprecated

### Removed


## [1.4.5] - 2026-08-14


## [1.4.4] - 2026-08-13
- Additional field types now have a separate display name, used for the labels shown in the ticket edit view and for the additional field column headers in the "Export Backlog to CSV" report. Existing types have their display name backfilled from their name, so nothing changes until a display name is edited. The name remains the identifier and is unchanged.
- Refined the "Export Backlog to CSV" report (#1828): removed the unused "Ticket Type" column and the "Label Date Added" columns option; export columns can now be dragged into any order in the Column Preview, with the chosen order saved as part of each export preset; and the Additional Fields and External Requestors selectors gained "Select all" / "Clear" controls.
- Fixed the "date requested" date picker for external requestors (both the backlog "Add External Requestor" dialog and the ticket edit view) displaying in MM/DD/YYYY; it now shows DD/MM/YYYY.
- A ticket's external requestors are now listed in alphabetical order instead of an arbitrary order.
- When adding an external requestor to a ticket directly from the backlog grid, a dialog now lets the user optionally record the "date requested" (defaulting to no date) instead of adding it with no date and no prompt.
- Fixed the ticket due-date display using a hardcoded `en-AU` 4-digit-year format; it now matches the created-date field's locale-aware `dd/MM/yy` format in the backlog grid and ticket detail view.
- Reworked the "Export Backlog to CSV" report (#1828): additional field types (e.g. ARTG ID) can now be added as export columns; a new "All External Requestors with Date Requested" option outputs positional `External Requester N` / `External Requester N Date Requested` column pairs listing every external requestor on the ticket ordered by requested date, with undated requestors last and their date cell left blank; and column/option selections can be saved as named, team-shared export presets that can be loaded, updated and deleted from the export dialog.
- Each external requestor association on a ticket now carries a `dateAdded` field (defaulting to today). Users can set the date when adding a requestor via a date picker in the ticket edit view, and can edit it later inline from the ticket detail view.
- Tickets now have an optional due date field. The due date is editable via a date picker in the ticket edit panel and displayed read-only in the ticket detail view and backlog grid.
- The create/update external requestor endpoints now bind their request bodies to a DTO instead of the JPA entity, preventing mass assignment of persistence-managed fields (SonarQube java:S4684).
### Added

### Changed

### Fixed
- Fixed products being written to a task with relationships pointing at concepts that don't exist there, which then fails task validation in the authoring platform with an unhelpful "unexpected error validating concept prior to save" (CUST1752655, NMPC-005337). A product saved against one task and later re-associated to another replays its attribute targets — a marketing authorisation holder, say — verbatim from the saved data, so a target authored on the original task and not yet promoted simply isn't on the new one. The pre-save check only covered the product's own concepts, not the concepts those reference; it now checks both in the same lookup, and reports a missing reference distinctly from a missing product concept, since the fix is to re-select that field. Free text that never resolved to a concept now blocks the save too, rather than only colouring the field. The same assertion runs server-side before anything is written, covering direct API calls, bulk actions and imports.
- Fixed the "Concept does not exist in this branch" warning on ECL autocomplete fields never appearing. It was computed from the field's `options` list, which the effect immediately above it had just inserted the current value into (a fix for a typeahead false positive), so the condition could never be true for a loaded value — the true positive went with it. The warning is now driven by the batched pre-save existence check via the authoring store, so it costs no per-field lookups, and the field now renders in a real error state rather than only tinting its helper text.
- `ConceptService.getFilteredConceptIdsByBatches` no longer swallows a failed lookup and returns an empty list. Callers use the result to decide which concepts are absent from the branch, so a transient Snowstorm failure was reported to the user as every concept being missing rather than as an outage.

### Security
- Bumped `nanoid` to 5.1.16, clearing CVE-2026-67214 (HIGH) which was failing the Trivy dependency scan. Versions before 5.1.16 hang in an infinite loop when `nanoid`/`customAlphabet` from `nanoid/non-secure` are called with a negative size. (#1947)

### Deprecated

### Removed


## [1.4.3] - 2026-08-07
### Added

### Changed

### Fixed
- Fixed `Instant` fields (e.g. ticket `created`/`modified`) serializing as raw epoch-seconds numbers instead of ISO-8601 strings, which the frontend's `new Date(value)` calls (expecting milliseconds) then rendered as a date ~20 days after the 1970 epoch (e.g. "Created by X on 22/01/1970"). Spring Boot's auto-configured `ObjectMapper` defaults `WRITE_DATES_AS_TIMESTAMPS` to `false`; the hand-built `ObjectMapper` bean introduced by the Spring Boot 4 migration (`ApiWebConfiguration.objectMapper()`) never set this, so it fell back to Jackson's own default of `true`.

### Security

### Deprecated

### Removed


## [1.4.2] - 2026-08-07
### Added

### Changed
- `[Unreleased]` in this changelog now always carries all six Keep a Changelog headings, `CHANGELOG.md` is marked `merge=union`, and the changelog check moved from GitHub Actions into the Azure pipeline (where it also verifies no released entry has been resurrected under `[Unreleased]`). Together these remove the merge conflicts that came from everyone appending to the same spot. Release-time rewriting now lives in `scripts/changelog.py release`.
- Updated the snowstorm-java-client to 8.1.3 release version

### Fixed

### Security

### Deprecated

### Removed
### Changed
- Updated the snowstorm-java-client to 8.1.3 release version


## [1.4.1] - 2026-08-06
### Security
- Bumped transitive dependencies flagged as HIGH by the Trivy dependency scan to their patched versions: `fast-uri` (→3.1.5, CVE-2026-18446) and `socket.io-parser` (→4.2.7, CVE-2026-69185) via `pnpm-workspace.yaml` overrides.

### Fixed
- Fixed product payloads being rejected with "definition status is missing" on concept fields whose source didn't supply one. A custom Jackson module that defaults a missing definition status to `PRIMITIVE` had stopped being picked up by the app's `ObjectMapper` following the Spring Boot 4 migration; module registration is now wired up explicitly again.
- Corrected the third-party notices, which listed five components that are not actually in the distributed dependency closure (`fluent-hc`, `httpclient-osgi`, `httpcore-nio`, `httpcore-osgi`, `jcl-over-slf4j`). `com.github.jsonld-java:jsonld-java` is served by `ihtsdo-releases` with a stub POM that declares no dependencies, and that repository is consulted before Maven Central, so those transitives never enter the build; the notices had been regenerated on a machine where Central's full POM happened to be cached.


## [1.4.0] - 2026-07-31
### Changed
- Renamed the priority bucket labels: "1a" -> "1", "1b" -> "2", "2" -> "3", "3" -> "4" (`priority_bucket.name`, row identity/`order_index` unchanged). Note: any pre-existing saved ticket filter/view that constrains on the old priority names will silently stop matching that priority (the filter's stored value no longer resolves to a bucket) until re-saved with the new name.

### Fixed
- Fixed the Branded product name field intermittently staying empty (or filling only after a long pause) when loading a robot-created partial product from a ticket (CUST1737896, IEDC-7474 follow-up). Drafts saved under an older schema carry stale oneOf discriminators (e.g. `variant=medication` with `productType=noIngredients`); correcting these through the form meant the first change flipped the oneOf branch and the ticket suggestion queued behind the resulting re-render storm on slower machines. Loaded ticket products are now normalised at the data level — stale discriminators coerced and the branded-product-name suggestion seeded — before the form mounts, with the widget retained as a backstop for late-arriving suggestions. Also fixed a silent dead state where a blank derived suggestion (possible via the PCRS `PackDescription` slice matching an empty product name) was treated as a real suggestion, seeding nothing and rendering no hint: the backend now treats a blank derivation as absent and the UI maps blank suggestions — and suggestion-fetch failures, previously swallowed silently — to the "Couldn't derive a name from the ticket" hint.
- Corrected device (NMPC) product name generation to match the HSE gold. The real-medicinal-product (ATM) is now the bare brand with any trailing "(brand)" tag removed — previously the device type was appended (e.g. "4Sure B-Ketone Biomedical device" instead of "4Sure B-Ketone"). Device packs now count as "<name> (N device(s))" (e.g. "Blood ketone testing strips (10 devices)") instead of the AMT-style ", N unit". The AMP continues to use the Branded product name field verbatim. (Open question for HSE: the semantic tag for a newly created device VMP — the model config uses "clinical device" while the gold shows existing device-type concepts as "physical object".)
### Changed
- Improved atomic authoring form responsiveness on lower-spec machines (first tranche of #1932), measured live against a real NMPC draft: median per-keystroke main-thread cost dropped from ~555 ms to ~130 ms (dev build, unthrottled — roughly 4.5×, so seconds-per-keystroke at HSE-like CPU speeds becomes sub-second). The dominant fix: `validator.isValid` recompiled its AJV schema on every call (the `{ ...schema }` copy defeated AJV's identity-keyed cache), and RJSF calls it for every oneOf branch match on every change event and field mount — compiled validators are now cached by schema reference with a serialised-schema fallback. Also in this tranche: `resetDiscriminators` now runs a read-only dry-run first and returns its input untouched when no discriminator needs resetting (the overwhelmingly common case), eliminating a `cloneDeep` of the entire package details per change event plus a redundant re-render after ticket-product load, and keeping object identity stable for React; the RJSF `validator` prop is memoised in both authoring screens so RJSF stops rebuilding its `schemaUtils` (and losing its caches) every render; and `initializeOpenTelemetry()` is now idempotent — it was called at module scope from both `main.tsx` and `MainBody.tsx`, double-registering the zone.js user-interaction/fetch instrumentation and span processors. The remaining per-keystroke cost is the fully controlled RJSF form re-rendering the whole tree per change; that (semi-uncontrolled form, memoised templates, mount-cascade and lazy ECL fetches) is tracked as follow-up in #1932.
- Sentry now drops error reports caused purely by upstream (Snowstorm/authoring) *unavailability* — HTTP 502/503/504 responses and connection failures — in non-production environments, where those outages are outside our control and are pure noise. Real errors (other 4xx/5xx, exceptions, validation problems) still report in every environment, and all errors continue to report in production. The set of environments treated as production is configurable via `snomio.sentry.production-environments` (default `production,prod`) and the behaviour can be disabled with `snomio.sentry.suppress-non-prod-upstream-errors=false`.
- Sentry now also drops **client-disconnect** error reports — `ClientAbortException` / `AsyncRequestNotUsableException` ("connection reset by peer" / "broken pipe" raised when a browser aborts an in-flight request) — in every environment, since the caller is gone and the event carries no server-side signal. Disable with `snomio.sentry.suppress-client-disconnect-noise=false`.
- Sentry now also drops **expected client-error (4xx) reports** — not-found lookups, validation rejections, and duplicate/conflict responses that the service deliberately returns — in every environment, since they describe a bad or absent request from the caller rather than a server fault. 5xx server faults and upstream failures still report. Disable with `snomio.sentry.suppress-client-error-noise=false`.
- Third-party licence compliance is now generated and enforced by the build. `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md` are regenerated from the full distributed (compile+runtime) dependency closure on every build (`license-maven-plugin`, now with transitive scanning enabled; the frontend npm listing from `ui/dependency-licenses` is appended to `LICENSE` and `THIRD_PARTY_NOTICES.md`), a CycloneDX SBOM is produced for the backend, and CI fails if the committed notices drift. The distributed image previously shipped a legacy CDDL-licensed `javax.annotation-api` and a stray JUnit 4 (both leaked transitively via `snowstorm-java-client`); these are now excluded, so the shipped closure is permissive/weak-copyleft only.

### Security
- Cleared newly-published HIGH Trivy dependency-scan findings. Bumped Netty 4.2.15.Final→4.2.16.Final via the root-pom `netty.version` property (which overrides Spring Boot's managed version), covering `netty-codec-http` (CVE-2026-55831/CVE-2026-55833/CVE-2026-56745), `netty-codec-compression` (CVE-2026-59901) and `netty-codec-http3` (CVE-2026-56816). Bumped the UI transitives `postcss` (→8.5.18+, GHSA-r28c-9q8g-f849) and `brace-expansion`'s 2.x line up to 5.0.8 (CVE-2026-14257, only patched on the current line) via `pnpm-workspace.yaml` overrides.
- Proactively bumped Jackson to its current patch releases via the Spring Boot BOM properties `jackson-2-bom.version` 2.21.4→2.21.5 (2.x compat line) and `jackson-bom.version` 3.1.4→3.1.5 (Jackson 3.x), clearing MEDIUM findings CVE-2026-59889 and CVE-2026-54515 (GHSA-mhm7-754m-9p8w).

### Fixed
- Fixed NMPC device authoring forcing the VTM to `63653004 |Biomedical device|`, which re-parented existing devices and proposed a new ATM on update (CUST1679268). The "VTM Level Device Type" is now selectable per the agreed bindings — VTM refset members that are devices (`(^660351000220100) AND (<<49062001)`, evaluable in the stated form the UI searches with), with the extended search widened to any device concept not already at another model level (`<<49062001 MINUS` the VMP/MPP/ATM/AMP refsets). The device product search and additional-parent bindings were widened from `<63653004` to `<49062001` to match. Loading a device product now also cross-checks the VTM resolved from the unbranded route (AMP→VMP→VTM) against the branded route (AMP→ATM→VTM) via a single cached ECL query, and rejects the product with an explicit data-remediation error naming both VTMs when the routes disagree (the Advance Catheter case), instead of silently authoring against the unbranded route's VTM and generating a duplicate ATM.
- Fixed the atomic authoring screen silently swallowing backend errors: a failed product `$calculate` (or any deliberate backend problem returned at a 5xx status) bounced the user back to the form with no explanation, or a Sentry crash-report dialog, instead of the error message. The axios response interceptor now surfaces the `detail` of any well-formed application problem (identified by the `http://lingo.csiro.au/problem/` type prefix) as a readable snackbar at any status, reserving the crash-report path for genuinely unexpected framework errors (CUST1730375, NMPC-001949).
- Fixed `$calculate` returning a 500 "Too many concepts" (and the atomic authoring screen silently bouncing back with no product) when authoring an NMPC product whose active ingredient is a modification of two or more base substances, e.g. Lokelma / sodium zirconium cyclosilicate (CUST1730375, NMPC-001949). The `Count of base of active ingredient` ECL in `MedicationProductCalculationService` walked `Is modification of` (738774007) unconditionally and capped the result at the ingredient count, so a single ingredient resolving to two bases exceeded the limit and tripped `SnowstormClient.validatePage`. The walk now gates each modification hop with `: [1..1] 738774007 = *` (only descending through substances that are a modification of exactly one thing) and treats a substance with two or more modification attributes as a base in its own right (`[0..0]` OR `[2..*]`), per the SNOMED editorial guide "Chemical element compound with multiple modification" exception — so such a compound counts as 1 base, matching International Edition concepts like `Product containing only cyanocobalamin (58-Co)`.
- Fixed an incorrect assertion in `MedicationProductCalculationServiceNutritionalNameTest` (introduced alongside the "Product containing only" VMP naming change) that expected the VMPP's FSN-based `owl` axiom to omit the VMP's "Product containing only" prefix. That axiom substitutes the referenced VMP's real FSN, matching every other level's convention (`NameGenerationService#addGeneratedFsnAndPt`), so it legitimately carries the prefix; only the PT-based `pt_owl` axiom is expected to stay prefix-free. No production behaviour changed.
- Deleting a ticket's priority bucket no longer fails with a 500 when the ticket has an associated task; the endpoint now returns an empty `204` instead of serialising the ticket entity (whose lazy `taskAssociation` proxy could not be serialised) (LINGO-NPC-9J).
- Selecting a search result with no concept id no longer sends `undefined` as the product id when loading device/medication product details (which 500'd server-side); the fetch is now skipped unless a concept id is present (SNOMIO-4C).

### Added
- Migrate from Spring Boot 3.3.5 to Spring Boot 4.1.0 (Spring Framework 7.x, Hibernate 7, Spring Security 7, Java 21 compile target). Includes: `ExchangeStrategies` API replaced by `.codecs()` on `WebClient.Builder`; `@MockBean`/`@SpyBean` replaced by `@MockitoBean`; `AntPathRequestMatcher` replaced with direct string patterns in `SecurityConfiguration`; `@EntityScan` package updated to `org.springframework.boot.persistence.autoconfigure`; `spring-boot-starter-aop` renamed to `spring-boot-starter-aspectj`; `RestTemplateBuilder`'s auto-configuration moved out of `spring-boot-autoconfigure` into the new `spring-boot-restclient` module, added as an explicit dependency in `eclrefset`; the injected `WebClient.Builder` bean is likewise used (instead of a bare `WebClient.builder()`) in `DefaultWebClientConfiguration` so Boot's auto-configured codecs (e.g. the Jackson-2 preference below) still apply to the IMS client; `spring.jpa.properties.javax.cache.uri` (Hibernate's second-level cache JCache URI property) is left as-is — Hibernate 7 still reads it unprefixed, and Ehcache's own classpath auto-discovery of `ehcache.xml` picks it up regardless, so the property is effectively inert either way; explicitly wired Spring's own cache abstraction to the same file with `spring.cache.type=jcache` / `spring.cache.jcache.config=classpath:ehcache.xml` — without this, Spring's JCache-backed `@Cacheable`/`@CacheEvict` caches (e.g. `authCookie`) failed to resolve at runtime (`IllegalArgumentException: Cannot find cache named 'authCookie'`) since Spring's cache manager wasn't pointed at the same `ehcache.xml` Hibernate discovers automatically; Lombok upgraded to 1.18.46 with explicit `annotationProcessorPaths`; all Ehcache caches referenced by `@Cacheable`/`@CacheEvict` pre-declared in `ehcache.xml`; Netty version aligned to 4.2.x to match QUIC codec; `snowstorm-java-client` upgraded to `8.1.3-SNAPSHOT` with Spring Boot 4 / Spring Framework 7 compatibility (`UriComponentsBuilder.fromHttpUrl` → `fromUriString`; `HttpHeaders.containsKey` → `containsHeader`; `HttpHeaders.entrySet` → `forEach`; Jackson 2.17.3 modules pinned alongside Spring Boot 4's Jackson 3.x); whitelisted the `CDDL 1.1`/`Eclipse Distribution License - v 1.0` licenses in the root `license-maven-plugin` config, needed for the `javax.xml.bind:jaxb-api`/`com.sun.xml.bind:jaxb-impl` dependencies that `spring-boot-starter-cache`'s eager Ehcache JSR-107 initialisation now requires.

### Fixed
- Fixed Spring `@Cacheable` methods returning `Mono` (`SnowstormClient`/`FhirClient`) failing at runtime after the Spring Boot 4 upgrade. Spring's reactive `@Cacheable` adaptation calls the async `Cache.retrieve(key)` API, which the JCache/Ehcache `Cache` adapter the migration first wired via `spring.cache.type=jcache` does not implement (`UnsupportedOperationException: ... does not support CompletableFuture-based retrieval`). All Spring `@Cacheable`/`@CacheEvict` caches now run on a single Caffeine-backed `CacheManager` (`CacheManagerConfig`), with every cache registered as a Caffeine `AsyncCache` so synchronous and reactive callers are both served by one manager; each cache keeps the TTL/size it previously had in `ehcache.xml`, and `ehcache.xml` is left solely for Hibernate's second-level cache. The now-inert `spring.cache.type=jcache` / `spring.cache.jcache.config` properties are removed (Boot's property-driven cache auto-configuration is disabled once a manual `CacheManager` bean exists).

### Removed
- Removed the dead `h2` Spring profile and its Flyway migration set (`db/migration/h2`), the `com.h2database:h2` dependency, the `latest_ddl.sh` DDL-snapshot script, and the now-orphaned `/api/h2-console/**` security rule and `spring.h2.console` settings. Nothing executed these: the test suite runs against Testcontainers PostgreSQL, CI and the default `local` runtime use PostgreSQL, and the only invoker of the `h2` profile (`latest_ddl.sh`) ran with Flyway disabled. The h2 migration scripts had also drifted from the PostgreSQL set and no longer applied cleanly. (#1912)

## [1.3.55] - 2026-07-24
### Security
- Bumped transitive dependencies flagged as HIGH by the Trivy dependency scan to their patched versions: `plexus-utils` 3.0.24/3.5.1→3.6.1 (CVE-2025-67030), forced via root-pom `dependencyManagement` since it arrives transitively through build plugins on the compile classpath (`commons-io` was already pinned to 2.22.0, past 2.17.0's fix for CVE-2024-47554); `postgresql` 42.7.11→42.7.12 (CVE-2026-54291) via the `postgres.version` property; and the UI transitives `brace-expansion` (→1.1.16/2.1.2, CVE-2026-13149), `fast-uri` (→3.1.4, CVE-2026-13676/CVE-2026-16221) and `linkify-it` (→5.0.2, CVE-2026-59887) via `pnpm-workspace.yaml` overrides.

## [1.3.54] - 2026-07-24
### Fixed
- Fixed the VMPP name generator falling back to a raw SCTID when a new pack size is added to an existing nutritional product. `MedicationProductCalculationService.findOrCreateUnit`/`findOrCreateMp` reuse an existing clinical drug/medicinal product via `NodeGeneratorService.lookUpNode` for this NMPC flow, but that lookup never registered the reused concept's FSN/PT in the `AtomicCache`, so the new pack's axiom (its `Contains clinical drug` role) had no name to substitute in and the raw concept ID was sent to the external name generator instead.
- Fixed a newly authored nutritional VMP (created from "New Generic Product Name" rather than reusing an existing clinical drug) missing the standard "Product containing only" prefix on its FSN. Nutritional VMP naming echoes the author-supplied name verbatim rather than going through the external name generator (there is no ingredient/strength data to derive a real generated name from), so this is now prepended as fixed text in `generateNutritionalProductName`'s caller, matching the convention non-nutritional VMPs get from the generator. The PT is left unprefixed, matching the generator's own FSN/PT convention.

## [1.3.53] - 2026-07-15
### Fixed
- Fixed authoring a new multi-component (2+ active ingredient) NMPC product creating two identical ATM concepts instead of one, blocking the preview screen (CUST1705924). New-concept de-duplication compared axioms with a plain `equals()`/`contains()` check that is sensitive to which number a relationship group is given; with 2+ ingredients that numbering isn't guaranteed stable across two independently-built copies of the same concept, so two axioms describing the same product with swapped ingredient group numbers were wrongly treated as different concepts. `SnowstormDtoUtil.sameAxioms` now delegates to the existing group-number-insensitive comparator (`sameAxiom`/`sameRelationships`), matching its own Javadoc's original intent.


## [1.3.52] - 2026-07-09
### Fixed
- Fixed newly authored drug-device combination products (e.g. a medicated patch) missing the `411115002 | Drug-device combination product (product)|` IS A relationship on the new CD/Product and BCD/Branded Product concepts. `hasDeviceType()` was already used to select the drug-device semantic tag but wasn't wired into the IS A relationships emitted for those levels.
- Fixed newly authored NMPC nutritional VMP and AMP concepts defaulting to Fully Defined instead of Primitive when no ingredient strength data was supplied, causing over-eager classification pull-in of unrelated concepts on authoring tasks.


## [1.3.51] - 2026-07-07
### Fixed
- Fixed the NMPC medication-create form's "Brand Name" and "Branded Product Name" fields intermittently overwriting each other on load. The ticket-product load and the ticket brand-name-suggestion fetch raced with no ordering guarantee: the ticket-product callback reset the suggestion status to "none" at the same time it wholesale-replaced the form data, which could land after the suggestion had already been applied and block `BrandedProductNameWidget`'s re-seed logic from recovering it — leaving either field populated with the other blank, or (when the race happened to resolve favourably) both populated. The suggestion is ticket-level, not product-specific, so it stays valid across product loads on the same ticket; removing the redundant reset lets the existing self-heal logic re-seed Branded Product Name correctly regardless of which async call finishes first.


## [1.3.50] - 2026-07-07
- Fixed the ECL Refset `useSnodineTaskByKey` hook to search across all authoring-platform projects (user tasks + review tasks) instead of the Snomio-configured AP project only, so SNODINE tasks are found correctly.


## [1.3.49] - 2026-07-03
### Fixed
- Fixed the HPRA ticket "Branded product name" prefill intermittently going missing when authoring a medication or device (IEDC-7474). The prefill did a second `setFormData` that raced the product-load `setFormData`; whichever settled last won, so the suggestion (or the loaded product) was intermittently wiped. The suggestion is now applied by `BrandedProductNameWidget` from within the resolved form — seeding the empty field and re-seeding if a later load blanks it, while never overriding a user edit — so it can no longer be lost to the race.
- Fixed newly created NMPC VMPs (Virtual Medicinal Product, Clinical Drug) no longer being modelled as a subtype of `660341000220102 | Virtual medicinal product (product)`. The VMP-root `IS A` was only added when the VMP had no parent node, but a VMP always gets its VTM as a parent, so the root `IS A` was silently dropped — a regression from the nutritional-products refactor that folded the VMP-root statement into an `else if`. It is now stated unconditionally for the NMPC `CLINICAL_DRUG` level, in addition to the VTM parent. Also removed two dead `NutritionalProductDetails` branches in the same method that compared a `ModelLevel` to a `ModelLevelType` (always false, so never executed); the `IS A` relationships they intended are already supplied by the generic parent-node mechanism.
- Corrected nutritional (NMPC) product name generation (IEDC-7476). The VMP is now named from the New Generic Product Name field as entered — the dose form and container are no longer appended a second time (which had duplicated the tail, e.g. "… emulsion for infusion bag emulsion for infusion bag"); the AMP is named from the Branded product name field verbatim (the brand is no longer prepended); and the real-medicinal-product (ATM) is the bare brand with any trailing "(brand)" tag removed (dropping the appended "nutritional product"). Branded product name is now mandatory for nutritional products, since it is used as the AMP name.
- Fixed AMT product calculation erroneously matching an existing MPUU (Clinical Drug) that carries an *additional* active ingredient not present in the product being authored (e.g. a single-ingredient product matching a two-ingredient MPUU). AMT unbranded clinical drugs carry no ingredient-count attribute, and the ingredient role group is generated with ECL "some" semantics, so nothing excluded candidates with extra ingredients — a regression from the #1792 ECL-emission refactor, which moved negative-filter selection to `ModelLevelDefiningAttributes` and dropped the active-ingredient exclusion at the MPUU level. The AMT `CLINICAL_DRUG` level now emits a `[0..0] has-active-ingredient != <modelled ingredients>` exclusion. The fix is AMT-gated (NMPC clinical drugs are already guarded by their count-of-base-active-ingredient attribute) and covers only `has active ingredient`; precise ingredient and BoSS are intentionally still not filtered at this level to avoid over-excluding partially-modelled lookups.
- Restored the "Create Brand" button on the bulk brand authoring screen, which lets an author create a new product name concept when the brand isn't in the existing set (matching the medication/device authoring screens). The button had stopped rendering because the `createBrand` → `createPrimitiveConcept` rename updated the ui-schema and the shared `AutoCompleteField` but missed the `BrandDetails` field that forwards the config on the bulk brand path.


## [1.3.48] - 2026-06-29
### Added
- Added an optional **branded product name** field for NMPC medication, device, and bulk-brand authoring. When populated it is passed to the name generator to help name the unbranded Virtual Medicinal Product (VMP) and the branded Actual Medicinal Product (AMP); for devices, which build names in code rather than via the name generator, it is used directly as the AMP preferred term and FSN. The field is prefilled from the ticket's HPRA/PCRS feed data when a blank form is opened or cleared, and from the existing AMP's preferred term when an existing product is loaded for editing. It is NMPC-only — it is absent from the AMT forms and rejected by AMT validation. A prefilled value is flagged with a "prefilled from the ticket — please review" hint that clears once edited; and changing the Brand Name on a product auto-updates the branded product name by replacing the old brand's term with the new one (best-effort, with the author reviewing).

### Changed
- Split the IMS URL into a separate UI URL and API URL. A new `ihtsdo.ims.ui.url` property sets the browser login-redirect target (served to the frontend as `imsUrl`), while `ihtsdo.ims.api.url` is used by the backend for IMS API calls. `ihtsdo.ims.ui.url` defaults to `ihtsdo.ims.api.url`, so environments that don't set it are unchanged. This lets the IMS API route through the SI API gateway while the interactive login UI continues to point at the browser-loadable IMS host.
- Improved Backlog filter workflow: the currently loaded filter is now shown as an "Active: [name]" chip in the toolbar. The Save Filter modal now restricts what can be saved — when a filter is loaded it offers two choices (update the loaded filter, or save as new with a unique name); when no filter is loaded it only allows creating a new filter by name. This prevents accidentally overwriting an unrelated saved filter.
- CI: build-pipeline speedups on the `highmemory-pool` agents — Trivy now runs a single filesystem scan and derives the table/SARIF outputs by conversion, Jib base-image layers and the UI Node install dir are cached, `--no-transfer-progress` is applied, and the non-release deploy step no longer re-runs the `common`/`auth` tests. Removed the stale `azure-pipelines_bakup.yml` and a dead commented-out e2e job from the pipeline.
- Build: commit a pinned `ui/pnpm-lock.yaml` and switch the UI install to `pnpm install --frozen-lockfile --prefer-offline` for reproducible and faster frontend builds (previously the lockfile was git-ignored, so every build re-resolved the dependency tree). Dropped the redundant `pnpm list` build step.
- Security: removed the unused `@sentry/remix` dependency (only `@sentry/react` is imported). This eliminates the transitive `turbo-stream` package and with it CVE-2026-34077, so no Trivy suppression is needed for it.
- Test infrastructure: `api` integration tests are isolated per-test (each authors on its own Snowstorm branch; reference data is seeded once instead of wiped per test), and the lingo integration suite runs with method-level parallelism against a single shared Snowstorm/Elasticsearch. No production behaviour change.

### Fixed
- eclrefset: switched Snowstorm concept searches from `GET /concepts?ecl=…` to `POST /concepts/search` with the ECL in the JSON request body, eliminating HTTP 414 failures for long ECL expressions. The `removeInactiveConceptQuery` (ECL with `{{C active = 0}}` description filter) is also moved to POST, removing the need for manual percent-encoding. `AddRemoveQueryThread` updated accordingly to carry the POST body and offset as body fields instead of URL query parameters. Removed the `DefaultUriBuilderFactory.NONE` workaround from the `RestTemplate` bean.
- eclrefset: removed the duplicate `ImsService` class (was an exact copy of `auth/service/ImsService`); eclrefset now depends on `lingo-auth` for IMS authentication, with `spring-boot-starter-security`, `spring-boot-starter-web`, and `spring-boot-starter-webflux` excluded to avoid activating unwanted auto-configuration in the CLI process.
- Added a client-side response timeout (default 90s, configurable via `name.generator.api.timeout-seconds`) plus a connect timeout to the name-generator WebClients (both the default client and the ECL-based generators), so a hung upstream name-generation service can no longer make name generation/regeneration wait indefinitely. The timeout is set above the upstream's worst-case response time so it only trips on a genuinely stuck upstream, where it falls through the existing graceful "keep previous name + flag for manual edit" path — no user-facing behaviour change.
- Stopped the task list's rebase indicator (`RebaseIcon`) from forwarding its custom `branchState` prop to the DOM, removing the React "does not recognize the `branchState` prop on a DOM element" console warning. The styled `Avatar`'s `shouldForwardProp` filtered a stale prop name (`status`) instead of `branchState`.


## [1.3.47] - 2026-06-18
### Added
- Backlog CSV export now includes request submission date, product name (ticket title), schedule, priority, release (iteration formatted as date), ticket status, ticket number, and closed date as the default columns. Users can toggle any column, and can add dynamic "date added" columns for specific labels or external requestors (showing the first date each was added to a ticket). The export modal shows a live column preview table.
- The name generator can now receive a brand (product name) hint for virtual NMPC Clinical Drug concepts via a new optional `product_name` request field, allowing the brand to be woven into the generated FSN/PT without adding it to the concept's logical definition (axiom). Gated behind a new `nameGeneratorSupportsProductName` model-configuration flag (enabled for NMPC).

### Fixed
- NMPC presentation/concentration-strength medicinal products failed to generate an FSN/PT because the strength numerator and denominator unit concepts were not seeded into the name-generator term cache, leaving bare SCTIDs in the OWL axiom that the generator could not parse. These units are now included so names generate correctly.
- Fixed the AMT device authoring screen not showing the ARTG ID field, so a device product with an ARTGID could not be loaded and edited to create a new product. The AMT device schema now declares the package-level `nonDefiningProperties` field (matching the medication and NMPC device schemas) and the device UI schema grid references it correctly (#1864).
- Fixed dependant concept fields (e.g. the device "Specific Device Type") being blank, greyed out, or showing a spurious "concept does not exist in this branch" error when loading an existing product. A field that already holds a value now stays editable instead of being disabled by its parent-driven dependant flag (whose enable propagates asynchronously on load), the autocomplete only clears its value on a genuine transition to disabled rather than during the load, and the currently selected concept is always retained as an option so a loaded value is no longer falsely reported as non-existent when the typeahead query doesn't return it (#1864).


## [1.3.46] - 2026-06-16
### Added
- Task to ticket association removal is now automated by configurable options, depending on different task status'
- Added "Remove Labels" and "Remove External Requesters" multi-selects to the bulk edit toolbar, allowing labels and external requestors to be removed from all selected tickets in one action.

### Security
- Fixed a server-side request forgery (SSRF) and local file disclosure risk in the "attach from URL" endpoint (`POST /api/attachments/upload/{ticketId}/from-urls`). Attachment URLs are now restricted to `http`/`https` schemes, rejected if the host resolves to a loopback/link-local/private/wildcard/multicast address, and redirects are no longer followed. Bean validation on the request body is now enforced (`@Valid`).
- Fixed a stored XSS risk in the concept review messages panel by sanitising review message HTML with DOMPurify before rendering (matching the existing ticket history pattern).
- Removed a hardcoded IMS credential from `ui/cypress/docker/docker-compose.yaml`; the username/password now come from the `IMS_USERNAME`/`IMS_PASSWORD` environment variables. The leaked credential should be rotated.

### Removed
- Removed the unused `sizeMb` field from the attach-from-URL request DTO (`AttachmentUrlDto`); it was never read by the server.

### Fixed
- Fixed Edit Terms description protection to key off each description's own module rather than the concept's module. Descriptions on SNOMED International core/metadata modules are read-only (shown with a "SNOMED International – read-only" marker) and cannot be inactivated, while an author's own-module descriptions (including historical extension modules) on an International concept remain editable. International descriptions can still be reactivated (which writes a superseding row on the project module). Language reference set acceptability now follows the same principle: the project's default dialect (e.g. IE-EN) stays editable so an International PT can be reassigned, non-default international dialects (e.g. US English) are editable only on the extension's own descriptions, and GB English is never editable.
- Fixed removal of a vaccine's qualitative strength (and target population / plays role) not being applied to the ATM (Actual Therapeutic Moiety): the NMPC `REAL_MEDICINAL_PRODUCT` level was missing from the ECL negative-filter catalogue, so the existing ATM still carrying the attribute was reused unchanged instead of being recalculated (CUST1634236).
- Fixed NMPC Nutritional product saves crashing with a null moduleId error on the MP node. The UI concept pickers now include moduleId in the submitted payload
- Fixed a bug in the auto task/ticket association removal when a task is deleted
- Fixed tickets sometimes not loading in the task info section after being added. A ticket found only in the paged search cache was incorrectly treated as already fetched, preventing it from being added to the main store where the task ticket list looks for it.
- Fixed product description updates creating a duplicate active description when the edited term matches an existing inactive description on the same concept. The existing inactive description (and its language reference set members) is now reactivated instead, and editing a term to collide with another active description is now rejected in the UI and API (CUST1634236).
- Fixed editing an existing product in place creating an entirely new OWL axiom (and retiring the previous one) instead of updating the existing axiom's relationships. The existing class axiom's identity is now preserved so Snowstorm updates it in place (CUST1634236).
- Fixed promotion validation ("Tidy & Promote") failing to detect dangling reference set members and
  non-defining relationships left behind when a concept is retired in the Authoring Platform.
  Detection now decides whether a changed concept is inactive from Snowstorm's authoritative status
  rather than the traceability change type (the traceability service records an inactivation as an
  `UPDATE`, not an `INACTIVATE`, so inherited references — e.g. a retired VTM's VTM reference set
  membership and `Has NMPC product type` property — were silently missed). Also stopped a concept's
  own (already-inactivated) OWL axiom member from being falsely listed as dangling. Fixed "Tidy &
  Promote" then failing with a 400 ("definitionStatusId must not be null") when inactivating a
  retired concept's released non-defining relationship: the browser concept update now backfills the
  `definitionStatusId` that Snowstorm's browser GET omits for inactive concepts (CUST1634236).
- Fixed the task list flooding the console with React "Maximum update depth exceeded" warnings: the
  `useAllTasks` hook returned a freshly sorted `allTasks` array on every render, which retriggered an
  effect-with-setState in the task assignee dropdown in an infinite loop. `allTasks` is now memoised
  so its identity only changes when the underlying query data does.
- Can now view tasks that you are the reviewer for in snodine, previously it would be stuck on the loading screen

## [1.3.45] - 2026-06-05
- Reworked `azure-pipelines-e2e.yml` into an on-demand pipeline that runs the Cypress e2e suite directly against the live dev environment (`https://dev-snomio.ihtsdotools.org`) by default, overridable via `E2E_*` pipeline variables in Azure. Removed the stale image-build/docker-compose stack, switched dependency install to pnpm, and added JUnit test publishing plus screenshot/video artifacts on failure. (#1826)
- Rewrote the Cypress UI test suite to run live against a deployed environment using `cy.login()` and real backend calls. Specs cover login/logout, tasks, backlog filtering, system settings, product search/view, and product authoring. The suite is driven by `npm run cypress:run` (headless) or `npm run cypress:open`, configured via `.env` (`VITE_SNOMIO_UI_TEST_URL`, `IMS_USERNAME`/`IMS_PASSWORD`, etc.). (#1826)
- Product authoring: `CustomSelectWidget` now emits a `data-testid` (the rjsf field id) so select widgets such as the ingredient strength-type ("Product Template") are addressable; recovered the strength-alignment, device and multi-pack ProductCreation Cypress tests and added test retries for the autocomplete-driven flows. (#1826)
- Fixed task association not disappearing from the UI after clicking the bin button on the backlog ticket view.
- Fixed Trivy pipeline failures caused by a context-cancel crash on `ui/pom.xml` and Maven Central
  429 rate-limit errors during parent POM resolution. `ui/pom.xml` is now skipped (build plugins
  only, no runtime deps); all scans run with `--offline-scan` backed by a cached
  `mvn dependency:go-offline` pre-populate step to prevent remote Maven Central requests.
- Fixed crash when `containedProducts` is undefined in `generateSuggestedProductName` and `generateSuggestedProductNameForDevice`.
- Concepts within each group in the "Preview New Product" screen are now sorted alphanumerically by preferred term.
- Added per-product **Strength format** choice (auto-inference / simple / ratio / percentage) on the medication authoring form, passed through to the name generator as `strength_format` for product-level concepts (including new branded products created in the brand/pack-size flow). When loading an existing product, the previous choice is pre-selected via a heuristic over the source preferred term and structured concentration-strength data. Honoured by name generators that accept the parameter — enabled per terminology model in `default-model-config.yaml` via `nameGeneratorSupportsStrengthFormat: true` (currently set on NMPC / `MAIN_SNOMEDCT-IE`). On models where this is unset/false the radio is not rendered, the rehydration heuristic does not run, and `strength_format` is not on the wire.


## [1.3.44] - 2026-05-27
### Fixed

- Fixed accordion collapsing in the info review screen when clicking the concept diagram, description or edit icon buttons inside the product preview accordion.

## [1.3.43] - 2026-05-26


## [1.3.42] - 2026-05-26

### Fixed

- Fixed accordion collapsing in the info review screen when clicking the review (mail/approve) buttons or product status indicators (new-in-task, new-in-project, description/property change badges). Clicks on disabled buttons and plain SVG icons now stop propagating to the accordion summary.
- Fix vaccine target population update not creating a new VTM when the existing model concept (e.g.
  a SNOMED CT International concept reused by NMPC/AMT) is owned by an external module: the preview
  no longer offers "edit in place" or "retire and replace" for those concepts. Instead the original
  concept is removed from the authoring reference sets and a new concept is created in its place,
  with no inactivation and no historical association. (#1793)
- Fix product update not detecting changes when removing `Has target population` or `Has ingredient
  qualitative strength` from a vaccine/nutritional product. The ECL generated for candidate concept
  lookup now adds `[0..0]` negative filters for the NMPC user-controllable MP-level attributes
  (target population, plays role, qualitative strength) at the MP/VTM, VMP and AMP levels, and the
  VMP/AMP search is constrained by the recalculated VTM rather than a generic `Virtual Medicinal
  Product` root so the cascade picks up the new parent. (#1792)
- Fixed a bug in the auto task/ticket association removal when a task is deleted
- For SNOMED International concepts, synonym language refset editing is now restricted to the project-configured refset only
- Bumped Java dependencies: postgresql 42.7.3→42.7.11, rest-assured 5.5.0→6.0.0,
  maven-jar-plugin 3.4.2→3.5.0, awaitility 4.2.2→4.3.0, commons-validator 1.9.0→1.10.1
- Fixed `TaskRejectedException` caused by async executor thread pool exhaustion when cache refresh
  operations overlapped or exceeded timeout
- Added 55-second timeout to cache refresh operations to prevent hung tasks from blocking the
  executor pool
- Added a 60-second timeout (configurable via `ihtsdo.jira.user.timeout.seconds`) to the Jira
  user fetch in `JiraUserManagerService` so a hung upstream call can't exhaust the async pool
- Implemented skip-if-running logic for cache refresh to prevent duplicate concurrent refresh
  operations
- Fix Check Changelog workflow to skip dependabot PRs reliably; the previous
  `github.actor` check was unmasked whenever a human triggered a re-run (e.g.
  label change), now keyed on the PR author. Also bumped `actions/checkout` v2→v4. (#1820)

### Added

- Micrometer counter `snomio.cache.refresh.skipped` (tagged by `cache`) for visibility into
  skipped cache refreshes
- Internal: `.github/workflows/epic-sync.yml` keeps `EPIC: <area>` labels and Epic sub-issue
  links in sync: label changes move issues between Epics straight away, and a nightly
  reconcile copies each Epic's label to its sub-issues.

### Changed

- Increased async executor max pool size from 20 to 100 and queue capacity from 25 to 50 to
  handle temporary spikes in async operations. Defaults are now overridable per environment via
  `snomio.async.core-pool-size`, `snomio.async.max-pool-size` and `snomio.async.queue-capacity`
  so lower-capacity environments can downsize.

## [1.3.41] - 2026-05-15
- Fix Attachment content type to fallback to jdk detected content type when the file is uploaded without a content type
- Migrate to pnpm


## [1.3.40] - 2026-05-15


## [1.3.39] - 2026-05-08

### Added
- On task promotion, detect dangling reference set members and non-defining relationships left by Authoring Platform retire/delete actions and offer to tidy them (delete unreleased, inactivate released) before promoting (#1753)
- When a task changes to status 'promoted' or 'completed' the associated ticket will now be automatically be changed to state 'Closed'
- When a task is either deleted or has been released the ticket assocation to this task will now be automatically deleted.
- The display of the tickets backlog page now includes the total number of tickets that is returned for a query.
- Enforce configurable maximum character length for preferred terms, resolved per language refset, on concept authoring and edit term screens

### Fixed
- The Rows per page: 'All' option on the tasks page now correctly shows 1 - n of n instead of n + 1 - n  of n for the items displayed
- Fix NMPC concept ids (e.g. Virtual medicinal product) leaking into the name generator input as raw SCTIDs by seeding the FSN/PT cache with `NmpcConstants` alongside `AmtConstants` and `SnomedConstants`.
- Some concepts were defaulting to Primitive when they should not have been
- After creating a task previously the application would sometimes hang for a long time, this no longer happens.
- Fix null pointer exception in quantity unit validation for unit "each"
- Fix new brand and pack size feature so that cloned source modelling (e.g. NMPC nutritional `IS_A NMPC Oral Nutritional product`) is preserved on new branded concepts, and the SNOMED CT `Medicinal product` root is used at the top branded level for both AMT and NMPC instead of `Virtual medicinal product`.


## [1.3.38] - 2026-04-24


## [1.3.37] - 2026-04-15
- Upgrade `ecl-builder` to `0.3.0`
- Add `@aehrc/ecl-editor-react` dependency (required by `ecl-builder@0.3.0`)
- Fix issue where the ticket that a concept was authored on was not correctly picking up bulk-brand/packsize updates
- Update My task display logic to fall back to matching by username when email is not found
- Configuration added for the automatic creation of synonyms on the product authoring screen if the term contains a substring. These can be created a new page which is reachable through the drop down on the top right.
- Fix regression in snodine where the tick and flick refset member actions had been removed.


## [1.3.36] - 2026-02-23
- Fix the order of comments on tickets so they are sorted sequentially.
- Rebase Icon was showing 'STALE' text when task status was 'DIVERGED'
- feature/show-ticket-authoring-number-on-ctpp-concept
- When a product is viewed in it's n box model form, the subject concept accordion will now contain links to the tickets that this product was created/updated on.
- Changed the warning on the description update screen, to explain issues with semantic tags more clearly.

### Fixed
- Fix issue where term edits fail when the only change is case (uppercase to lowercase or vice versa).
- Fix issue where the S3 bucket URL is not being updated for the attachment.


## [1.3.35] - 2026-02-13

### Added
- Product update process upgraded to determine primitive concepts in calculated updates where
  possible, saving the user from having to manually select from existing concept options.

### Fixed
- Fix accordion collapsing when clicking icon buttons in 7 box model screens
- Fix Issue with attachments, not converting to url after product create or product update.


## [1.3.34] - 2026-02-04

### Fixed

- There were 500 errors occurring on the concept diagram model api call on the product description
  update screen when the user was editing a task on a project which was not the default project,
  these are now fixed as requested by Snomed.
- Issues with device type ECL and brand "show default options" configuration for NMPC blocking
  device updates
- Resolved product preview and primitive concept selection workflow for device updates


## [1.3.33] - 2026-02-02
- modified generated names were not being saved when a product update was performed


## [1.3.32] - 2026-01-30

### Added
- Support for new Snowstorm task statuses: "Auto Queued" and "Auto Rebasing"
- AI transparency indicators for Fully Specified Names (FSN) and Preferred Terms (PT) in concept creation/editing. Displays informational messages to inform users when content is AI-generated and tracks modifications as a best practice exceeding EU AI Act requirements.

### Fixed

- Unnecessary Vvlidation messages with non-def properties on new brands left hand side panel
- TypeError when selecting "All Tasks" option caused by attempting to sort read-only query data
  array
- When copying fsn's the semantic tag is now correctly enclosed in '()'
- The advanced search bar when opening a products N box model now correctly links to the selected
  project
- Undid fix that caused a bug in the list of products authored against a ticket, the bug caused the
  authored products to not be shown.

### Changed
- Changed CE number configuration datatype from UNSIGNED_INTEGER to STRING to preserve left-padded zeros
- Reduced task cache refresh interval from 60 seconds to 30 seconds to improve responsiveness
- Previously when a brand/product name had been authored against a task on a ticket, and not promoted, then this task was abandoned and the ticket was attached to another task then loaded into the product authoring form, it would include the concept authored for brand/product on the last task, which doesn't exist on the new task. It now raises a warning 'Concept does not exist in this branch, please search or create the concept'. 

## [1.3.31] - 2026-01-27

### Changed
- Product Authorisation number validation to allow 3 character PA numbers for NMPC


## [1.3.30] - 2026-01-23

### Fixed

- UI error loading a saved product description edit for review
- Project level product model view not showing language reference sets on concept description view
- Updated discontinuation letter to enable attachments from tickets.

## [1.3.29] - 2026-01-22

### Fixed
- Add support for decimal values in multi pack screen.
- Defect #1675 where ECL generated for AMT MPUU concepts was not specific enough
- Change snomio.namespace to support the AUAMCR project
- Fixed defect where inactive non-defining relationships were not being reactivated when updating products. Previously, if an existing relationship existed but was inactive, Snowstorm insisted that relationship needed to be reactivated instead of a new active relationship being added.
- If an iteration is completed, and it is not active, it will now be red instead of yellow.
- Task Id is now sorted on the ticket screen, when you attempt to associate a ticket to a task through the ticket screen.
- There is no longer a horizontal scroll on the tick and flick refset list.

## [1.3.28] - 2026-01-12

### Added
- Multiple projects can now be configured in snomio. To add another project, change the environment variable ihtsdo.ap.projectKey to be a comma-separated list.

### Fixed

- Fixed an issue where cascading non-defining properties failed to remove ancestor properties,
  leading to unintended property value additions instead of replacements.

## [1.3.27] - 2025-12-24

### Changed

- Updated ECL for VTM device binding for NMPC

## [1.3.26] - 2025-12-23

### Fixed
- Incorrect detection of concepts referenced by existing products in update scenarios
- New brand feature defaulting and mandatory/optional configuration of non-defining properties
  managed at upper brand and generic levels (HSE tracker 229)

### Changed
- Simplified ECL binding for generic and specific dose form for NMPC

## [1.3.25] - 2025-12-17

### Fixed

- Defect updating a product with a retired concept when the CIS is enabled

## [1.3.25] - 2025-12-17
- Enabled multiplatform api image push (with -am flag)

## [1.3.24] - 2025-12-17
- Disable multiplatform image push


## [1.3.23] - 2025-12-16

### Fixed
- Defect which did not retire stated relationships when retiring a concept - Snowstorm does not do
  this itself when a concept is inactivated

### Added
- Configuration to enable editing of the Schedule 8 reference set for AMT
- fix allowed FSL-1.1-MIT license for Sentry integration

### Removed
- Remove default non-defining properties for HSE and display only read-only fields

## [1.3.22] - 2025-12-15
- Fix jira user bug in production, jiraUser.getUsers().getItems() was returning null, added null check


## [1.3.21] - 2025-12-02
### Fix
- Fix rebase process to prevent incorrect UI prompt to login

### Removed
- Case sensitivity fields for edit terms screen requested by HSE and AMT
- Removed unnecessary NMPC fields

### Added
- Ability to hide fields, and hid the NMPC type field which users do not need or want to see

## [1.3.20] - 2025-12-01

### Fixed
- Fix error screen that could occur on task rebase

### Changed
- Change width of columns on the backlog screen, so there is no overflow on smaller screens
- Now shows invalid external identifiers in the atomic data entry form, these are highlighted in red.

### Removed
- Remove nondefining properties from product edit terms screen

### Added
- Handling of non-defining properties with coded values no longer in the FHIR CodeSystem -
  highlights these non-defining properties in red to attract user attention

## [1.3.19] - 2025-11-13

### Added

- Colour/icon legend to all box model views
- New in task/project icons to the legend for box model view
- Extended search for pack size unit of measure for NMPC
- Notification when the user is already on the page, and the released version of Lingo has changed. The notification prompts user to refresh the page.
- Button to expand and collapse all the concepts in the box model screens

### Changed

- Artg Id search to only appear for AMT branches
- Add product level nondefining properties to brand and pack
- Dose form type field for NMPC from optional to mandatory as requested.
- Disable delete option for robot created product saved data

### Removed

- RJSF refactor warning from the project README.md

## [1.3.18] - 2025-11-12

### Added

- Changelog to user interface about box, user gets notified of changes to the changelog with a snackbar.
- License and attribution information to user interface about box
- Users can now refresh their backlog search, without having to refresh the page. This is useful in situations where the user has edited some tickets, which should drop out of the search.
- Can now reset fields that will be updated in the bulk ticket edit feature.

## [1.3.17] - 2025-11-06

Release generated by release automation update

## [1.3.16] - 2025-11-06

Release generated by release automation update

## [1.3.15] - 2025-11-06

Release generated by release automation update

## [1.3.14] - 2025-11-06

### Fixed

- My Backlog quick search fixed

## [1.3.13] - 2025-11-05

### Added

- Retry and logging for WebClientRequestException because Snowstorm recently started prematurely
  disconnecting requests

## [1.3.12] - 2025-11-04

### Added

- Headers and descriptions to backlog views for better navigation clarity
    - My Backlog now shows "Tickets assigned to me (excluding closed tickets)"
    - Backlog now shows "All tickets in the system with filtering and bulk edit capabilities"
- Updated color legend to clarify that primitive and fully defined concepts are existing concepts
- Ability to open review messages in a new tab

## [1.3.11] - 2025-11-04

### Fixed

- Fixed product update crash caused by validation issues in ProductUpdateDetails

## [1.3.10] - 2025-11-03

### Fixed

- Added retry logic and enhanced logging for PrematureCloseException errors from Snowstorm
- Fixed cache invalidation for concept searches and product loading when branches are rebased
- Improved merge handling for diverged tasks with conflict detection and resolution workflow

## [1.3.9] - 2025-10-30

### Fixed

- Resolved missing TP refset issue that was overlooked during merges
- Enhanced bulk pack operations and functionality
- Disabled update button for inactive/deleted products to prevent errors

### Added

- Separate display of unpublished and published concepts in Lingo for better visibility
- Improved error messaging for task rebase operations to provide more informative feedback

## [1.3.8] - 2025-10-27

### Changed

- NMPC field binding fix for contains device identifier

## [1.3.7] - 2025-10-23

### Changed

- NMPC VMP cascade for licenced route removed

## [1.3.6] - 2025-10-22

### Changed

- Removed OII for NMPC

### Added

- Convert create operation to update for found product

## [1.3.5] - 2025-10-15

### Fixed

- Fixed a defect affecting multipack products when concept options are provided (primitive concepts
  for example inert components) which was causing a loop not allowing product creation.

## [1.3.4] - 2025-10-14

### Added

- Added colours for feedback badges
- Product audit view functionality

### Changed

- Updated NMPC defaults for OII
- Refactored other identifying information handling in calculation services
- Changed device class for to AMPP from AMP for IEDC

## [1.3.3] - 2025-10-02

### Fixed

- Fixed search bar layout issues
- Fixed unable to delete partial product bug
- Fixed double space tabs etc from FSN and PT
- Fixed error snackbar for 400's
- Fixed issues with description update, around ATC code and serialization
- Fixed TP refset not being added for primitive concept swaps in update scenarios

## [1.3.2] - 2025-09-30

### Added

- Bulk product action migration for brands, packsizes, and product updates
- Reload button to prevent stale updates

### Changed

- Sort bulk products by PT ascending order
- Sort task tickets by number
- Preserve partial update mode enabled and allow update

### Fixed

- Fixed properties not showing on edit terms screen across product/package
- Fixed I232 issue
- Fixed nutritional product target population and variant type
- Fixed existing clinical drug and existing MP for nutritional products

## [1.3.1] - 2025-09-24

### Added

- Secret scanning job with TruffleHog and Gitleaks to Azure Pipelines
- Pre-commit hooks for secret scanning

### Changed

- Updated ECL for IEDC
- Removed multi component indicator per I215
- Removed unit level PAN as discussed with HSE

### Fixed

- Fixed task no longer exists error message
- Fixed Sentry crash reports
- Fixed for I193 where multicomponent products with cascading non-defining properties were not
  correctly selecting and editing concepts
- Trimmed leading/trailing spaces from terms

## [1.3.0] - 2025-09-22

### Added

- Generic backend refactor - major architectural changes
- Enhanced error handling and validation
- Improved product creation and update workflows

### Changed

- Major refactoring of backend services for better maintainability
- Updated configuration management for different model types
- Improved serialization handling

### Fixed

- Various formatting and linting issues
- Test suite improvements
- Enhanced stability for product operations

## [1.2.11] - 2025-09-03

### Fixed

- Multiple bug fixes and stability improvements

## [1.2.10.6] - 2025-07-02

### Fixed

- Fixed handling of primitive concept selection as component of a multicomponent, multipack product in one of the packs

## [1.2.10.5] - 2025-06-24

### Fixed

- Detection of datatypes or object properties based on the SnowstormRelationship.getConcrete() Boolean result was unreliable due to null values. This led to missing clauses in the ECL and overly broad detection of existing concepts.

## [1.2.10.4] - 2025-05-29

### Added 

- Ability to drag/drop attachments onto tickets
- Can now filter for refsets with inactive concepts
- Can now create tasks on the snodine page, on any project
- Create additional synonyms in the 7 box create screen

### Changed

- Sort refset members by title
- Reference sets are now handled on the front end, all data is queried when a reference set is loaded

### Fixed

- Pagination of reference set members now extends beyond 10,000
- Issues with the artgid reference set
- Issues with the semantic tags when the duplicate fsn/pt warning would appear on the 7 box create screen

## [1.2.10.3] - 2025-04-24

### Added

- Ability to manually lock Snomio processes during a release week (#1350)
- Display a concept model diagram for a concept using the inferred view (#870)
- Create additional synonyms for new product concepts within the 7-box Preview screen (#159)
- Ticket management: Attach multiple files to a ticket in a single manual operation (#1263)
- Separation of semantic tags from concept descriptions in the 7-box Preview screen (#1354)
- Validation of concept semantic tags within the Preview screen (#1353)
- Sergio: Add/update additional URLs targeting product information (#1262)

### Changed

- In the dashboard screen, add the saved filter's name as a title for each cell (#867)
- 7-box Preview screen does not remove newline characters from manually-edited descriptions (#1328)
- Task Management: Sort tasks by reviewers (#1303)
- Sergio: Remove BlackTriangle label from ticket when the product is no longer BTS (#1370)
- Sergio: Additional stabilisation improvements (#1300)
- Snodine: Overnight processing should skip broken reference sets without aborting the entire run (#1398)

### Fixed

- Unable to edit the description of a multi-component product (#1323)
- Sergio: Tickets are being updated with incomplete comments (#1277)
- Sergio: Incorrect title for product URL in tickets (#1409)

## [1.2.10.2] - 2025-02-27


## [1.2.10.1] - 2025-02-27

## [1.2.9] - 2024-12-06
### Added
- "Help & Support" button for reporting bugs or requesting features
  * You need to specify your name and email address, then an internal ticket (which is neither Jira nor Snomio) will be generated.
  * The system will capture some of the browser logs, the URL you're on, etc. and you can also add a screenshot.
  * The development team is notified when a ticket is created, and bug fixes and features will be added to the Snomio backlog as required for tracking.
  * This system will also automatically report backend errors encountered by Snomio, for example if the server gets a random error while communicating with Snowstorm.
  * If you are unsure of whether an on-screen behaviour is an issue, or you have an initial suggestion for a complex feature, please continue to use the Teams channels for discussing interactively first.
- Add and remove ARTG IDs from existing concepts
  * From within a task, when the atomic data entry form is displayed one of the authoring options is “Edit Product”.
  * After searching for and selecting a product, all of the CTPPs will have a pencil icon for editing the concept.
  * In addition to adding and removing ARTG IDs, the FSN and PT of the CTPP can be modified as well.
  * A history of these editing changes is not currently being recorded against the ticket.  This will be added after a design discussion around recording other product/concept changes has occurred (e.g. when modifying a product by using the atomic data entry form).
  * Until the history of changes is being recorded against a ticket, users should record these updates as a comment on the ticket – so reviewers can check the changes using the Authoring Platform.
- Addition of environment-specific Lingo logo
  * To match the Authoring Platform: Production = blue, UAT = green, Dev = red
  * The logo colour helps ensure users (and testers) are working within the correct environment.
- Modify and Delete saved ticket backlog filters
  * Available within the System Settings after clicking the user’s name.
  * The new modification feature currently only modifies the name of the filter.  You can still modify the way the filter works by applying it to the backlog, and then saving over the top of the existing filter – you just could never change its name before.
- Preview for attachments in the Edit Ticket screen
  * The following document types will offer a preview: png/jpg/jpeg, pdf
  * These are among the most commonly-used attachment file types.  Extending the preview to other file types will require significant development effort.
  * Attachments can still be downloaded from the tickets.
### Changed
- Users can highlight/copy text from list rows
  * All lists (except the list of tickets on a task) can have their row text highlighted and copied to the clipboard (e.g. ticket numbers in the Sergio notifications).
  * Previously, dragging the cursor across the row would cause a drag-and-drop event to start.
- Within the 7-box model screens, when viewing the list of reference sets for a concept they are now sorted alphabetically
- Internal changes to support open-sourcing of Snomio
  * These changes do not affect the functionality of the applications, just makes them more generic for external developers to view and use.
  * These changes affected a wide range of code across the platform, which has then undergone regression testing to ensure it will be suitable for deployment.
### Fixed
- In the product Advanced Search feature, entering a 5-digit number would cause an error message to be displayed
  * This was related to the Advanced Search’s inherent ability to search for an ARTG ID.
- Clicking the title of a ticket in the Edit Task screen sends the user to the Backlog list and then draws the Edit Ticket panel (instead of leaving the Edit Task screen open in the background)
- When associating a task with a ticket in the Edit Task panel, task titles are artificially truncated
- Ticket management: when a ticket is assigned to a user, the comments saved against the ticket are shown to have been created by the new user
  * This was just a display issue; the data underneath was not being overwritten.
- Unable to associate specific tickets with tasks
  * The original list of tickets was manually fixed in the Production environment.
  * Further changes have now occurred to reduce the chance of this occurring in the future, and to ensure that clearing the associated task from a ticket would occur without performing misleading validation.
- Manage Products from Deleted Task When Reassigning Ticket to New Task
  * After creating a product against a task, and then deleting that task and associating the ticket with another task, the saved product is still present in the Products list for the ticket.
  * Users used to be able to click the product to view its 7-box model diagram, even though the concepts no longer exist.  Now the only option is to upload the product’s details into the atomic data entry form.
  * Products which have been saved against the ticket but are not available within the current task will be coloured green (because they are completed) however they will also have a warning logo displayed in the row.
- 7-box Preview screen: Concept heading box should be red when multiple concepts exist for a box (was displaying as green, which was misleading)
- 7-box Preview screen: Unknown validation error occurs after selecting a concept option (when multiple potential concepts have been found) and reloading screen
  * Atomic data saved against a ticket can immediately be loaded into the atomic data entry form and then previewed; the 7-box Preview screen will show the MPUU (or whichever notable concept that was affected) in red and either an existing concept selected, or a new concept created, from within the screen.
- 7-Box Preview screen: Product details saved against ticket are skewing new product creation calculation
  * This was observed when multiple potential MPUUs were found during product creation.  After selecting one and saving the product, then loading the product into the atomic data entry form and clicking Preview, the system would automatically select an MPUU instead of offering the original set of options to the user.

## [1.2.8]

## [1.2.7]

## [1.2.5]

## [1.2.4]

## [1.2.3]

## [1.2.2]

## [1.2.1]

## [1.2.0]

## [1.1.3]

### Fixed

- a bug causing decimal concrete domain values that were whole numbers to not have a zero decimal
  place rendered in the concrete domain value making the classifier think they were integers

## [1.1.2]

## [1.1.0]

Initial testing version
