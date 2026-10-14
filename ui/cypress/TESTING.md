# Lingo Frontend Test Suite

## Overview

This directory contains the Cypress E2E test suite for the Lingo frontend
application. **Tests run against a live deployed environment** (e.g. the dev
environment). There is no mock mode — every spec drives the real backend.

## Test Structure

```
cypress/
├── e2e/                             # Test specifications
│   ├── LoginSpec.cy.ts              # Login flow
│   ├── LogoutSpec.cy.ts             # Logout flow
│   ├── TicketSpec.cy.ts             # Title, fields, additional field,
│   │                                # comments, attachments
│   ├── TaskSpec.cy.ts               # My / All / Needing Review task lists
│   │                                # (stubbed /api/tasks)
│   ├── BacklogSpec.cy.ts            # Create ticket; filter on priority,
│   │                                # label, release, status
│   ├── SettingsSpec.cy.ts           # Labels, releases, external requestors:
│   │                                # create/rename/delete, in use, duplicates
│   ├── ProductSearchAndView.cy.ts   # Product search and view
│   ├── ProductCreation.cy.ts        # Product authoring (medication, device,
│   │                                # bulk pack, bulk brand)
│   ├── DueDateSpec.cy.ts            # Ticket due date; backlog blank filter
│   ├── SavedFilterSpec.cy.ts        # Loaded filter label, update vs save as
│   │                                # new, duplicate names
│   ├── BacklogExportSpec.cy.ts      # Export presets; CSV export
│   ├── ExternalRequestorSpec.cy.ts  # Date requested; update with requestors;
│   │                                # bulk edit
│   ├── PriorityDueDateSpec.cy.ts    # Due date from a priority: ticket, bulk
│   │                                # import, Edit Priorities page
│   ├── TicketMiscSpec.cy.ts         # Attachment preview, clear priority,
│   │                                # created dates
│   ├── TasksQuickFilterSpec.cy.ts   # Task list from a stubbed /api/tasks
│   ├── TicketAssociationSpec.cy.ts  # Link, show, block re-linking, unlink;
│   │                                # create a new ticket and link it
│   ├── TicketMergeSpec.cy.ts        # Merge mode and its 2-ticket cap;
│   │                                # preview, cancel, merge, blocked merge
│   ├── TicketDrawerSpec.cy.ts       # Description, history, delete, clear
│   │                                # fields, closed ticket read-only
│   ├── AdditionalFieldsSpec.cy.ts   # List toggle, delete, invalid dates
│   ├── TaskAssociationSpec.cy.ts    # Add and remove a task; create a ticket
│   │                                # from a task (stubbed tasks)
│   ├── regression/                  # The regression testing guideline:
│   │                                # authoring, editing, Tick and Flick
│   │                                # (see regression/README.md)
│   └── helpers/                     # Shared step helpers used by the specs
├── fixtures/                        # Static test data (NOT mock API responses)
│   ├── test-iteration.json
│   ├── test-external-requestor.json
│   └── test-jiraUsers.json
├── support/
│   ├── commands.ts                  # Custom Cypress commands
│   └── e2e.ts                       # Global setup (imports, error handling)
└── TESTING.md                       # This file
```

## Running Tests

Tests need a target environment and IMS credentials. Configure via `.env` (in
the `ui/` directory) or by exporting the variables before running:

```bash
# Run all specs headlessly
npm run cypress:run

# Open the interactive runner
npm run cypress:open

# Run a specific spec
npx cypress run --spec "cypress/e2e/BacklogSpec.cy.ts" \
  --browser electron --headless
```

`ProductCreation.cy.ts` is excluded by default because it takes upwards of 30
minutes. To include it, set `CYPRESS_RUN_PRODUCT_CREATION=true`:

```bash
CYPRESS_RUN_PRODUCT_CREATION=true npm run cypress:run
```

The regression specs in `cypress/e2e/regression` are also excluded by default.
They automate the regression testing guideline, author real products on a task
they create and delete, and take 10 to 20 minutes each. Run them on their own:

```bash
npm run cypress:regression
```

`cypress/e2e/regression/README.md` lists the products they use, and
`cypress/e2e/regression/manual/` has the same scenarios as step-by-step manual
instructions.

### Running in Docker

`cypress run` on macOS still shows the Electron browser in the Dock and brings
it to the front for each spec, even headless. To keep it off the desktop, run
the same specs in the official image instead (pass the same environment
variables with `-e`):

```bash
docker run --rm -v "$PWD":/e2e -w /e2e \
  -e IMS_USERNAME -e IMS_PASSWORD -e VITE_SNOMIO_UI_TEST_URL \
  cypress/included:13.17.0 --browser electron
```

To reach a UI served on the host, also map its hostname to the host, for
example `--add-host=local-snomio.ihtsdotools.org:host-gateway`.

### Writing short specs

The ticket and backlog specs added in 2026 follow one pattern, which keeps each
of them under a minute:

- Each test creates its own ticket with `createTicketViaApi` and removes it in
  `afterEach` with `deleteTicketById` (`helpers/ticket.ts`), so a failed test
  does not leave it on the shared environment.
- Anything else they create in shared data — saved filters, export presets — is
  named `e2e-<timestamp>` and deleted by name in `afterEach`
  (`deleteTicketFilterByName`, `deleteExportPresetByName`).
- `captureSearch(action)` (`helpers/backlog.ts`) yields the backlog search that
  an action causes, so a test can assert on the search conditions it sent.
- Nothing calls Snowstorm. Where a page needs the Authoring Platform, stub it:
  `TasksQuickFilterSpec` serves `/api/tasks` from `fixtures/test-tasks.json`.

### Running against a local build

To test UI or backend changes that are not yet deployed, serve a production
build of the UI locally and point its proxy at the backend to test. The Vite
dev server (`npm run dev`) is not suitable here: it serves the app as hundreds
of unbundled modules, and page loads stall past Cypress's `pageLoadTimeout`
after a few specs.

```bash
# local-snomio.ihtsdotools.org must resolve to 127.0.0.1 (in /etc/hosts), so
# the IMS cookie for .ihtsdotools.org is sent to it
VITE_SNOMIO_URL=http://localhost:8091 npx vite build --outDir /tmp/lingo-ui
VITE_SNOMIO_URL=http://localhost:8091 npx vite preview --outDir /tmp/lingo-ui --port 5175
VITE_SNOMIO_UI_TEST_URL=https://local-snomio.ihtsdotools.org:5175 npm run cypress:run
```

### Required environment variables

| Variable                  | Description                             | Example                                                     |
| ------------------------- | --------------------------------------- | ----------------------------------------------------------- |
| `VITE_SNOMIO_UI_TEST_URL` | URL the tests drive (Cypress `baseUrl`) | `https://dev-snomio.ihtsdotools.org`                        |
| `IMS_USERNAME`            | IMS login username                      | `(your username)`                                           |
| `IMS_PASSWORD`            | IMS login password                      | `(your password)`                                           |
| `VITE_IMS_URL`            | IMS base URL                            | `https://dev-ims.ihtsdotools.org`                           |
| `VITE_AP_URL`             | Authoring Platform URL                  | `https://dev-snowstorm.ihtsdotools.org`                     |
| `VITE_SNOWSTORM_URL`      | Snowstorm URL                           | `https://dev-snowstorm.ihtsdotools.org/snowstorm/snomed-ct` |
| `IHTSDO_PROJECT_KEY`      | Project key                             | `AUAMT`                                                     |

**Security note:** Never commit `.env` files containing real credentials.
Inject them via CI/CD secrets for pipeline runs.

## Adding New Tests

1. Create a new spec file in `cypress/e2e/`.
2. Log in with `cy.login(Cypress.env('ims_username'), Cypress.env('ims_password'))`
   in `beforeEach` (the helper uses `cy.session` so the login is cached across
   tests in the spec).
3. Use the helpers in `cypress/e2e/helpers/` for common flows (creating a
   ticket, loading a task page, navigating the backlog, etc.).
4. If you need a new shared interception alias, add it to `support/commands.ts`
   and declare it in `cypress/index.d.ts`.

## CI/CD Integration

The Cypress job is a template, `pipelines/templates/cypress-e2e-job.yml`. Two
pipelines use it, and both drive a real deployed environment:

- **On demand:** `azure-pipelines-e2e.yml` runs it against dev, or against the
  environment you enter when you run the pipeline. Tick "Include the regression
  specs" to add `cypress/e2e/regression`.
- **After each UAT deploy:** `pipelines/snomio-uat-e2e.yml` in
  [aehrc/ncts-argo](https://github.com/aehrc/ncts-argo) runs whenever a commit
  changes `charts/uat-snomio`. It waits until UAT is serving the new image,
  then runs the default specs and the three regression specs against UAT. It
  runs them from the snomio commit that image was built from, so the specs
  match the deployed UI.

Both need the `imsUsername` and `imsPassword` of an account that can log in to
the target environment's IMS and author in its Authoring Platform project.

## Known Limitations

1. **Accessibility (a11y) tests** — `skipFailures: true` is set so a11y
   violations don't block runs; they are still logged.
2. **Shared dev environment data** — specs create real tickets, labels,
   releases, requestors, saved filters and export presets on the target
   environment. Every spec except `ProductCreation.cy.ts` names what it creates
   `e2e-<timestamp>` and removes it in `afterEach`, so a failed test leaves
   nothing behind. `ProductCreation.cy.ts` still creates Authoring Platform
   tasks and branches that it does not remove.
3. **Backend search index lag** — some specs (notably the backlog filter chain)
   hit search-index propagation timing on dev. Helpers verify via the API
   response status code where possible to avoid racing DOM updates.
