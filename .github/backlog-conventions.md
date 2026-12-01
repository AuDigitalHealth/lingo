# Backlog conventions

<!-- Checked and updated at each backlog grooming session, against CLAUDE.md,
contributing.md, and live repo data. Edit freely. -->

Last confirmed: 2026-12-01

## Sources of truth

- Rules documented in: [contributing.md](../contributing.md) (bug reports,
  Definition of Done), `.github/ISSUE_TEMPLATE/report-bug.md`,
  `.github/ISSUE_TEMPLATE/user-story.md`, `.github/workflows/epic-sync.yml` (epic
  label and sub-issue mirroring, PO decision 2026-05-22; added by #1822).

## Epics

- Mechanism: both labels and sub-issues. The `epic-sync` workflow keeps them in step.
  - When a label changes (runs at once):
    - Adding `EPIC: <area>` makes the issue a sub-issue of the open Epic with that
      label. An issue under another Epic moves to the new one. The issue's other
      `EPIC:` labels are removed.
    - Removing `EPIC: <area>` unlinks the issue from that Epic.
    - Exception: if the issue's parent is not an Epic (Epic > Feature > Task), the
      issue stays under that parent.
  - Nightly (02:23 UTC). GitHub Actions has no trigger for parent changes, so a parent
    added or removed by hand is picked up here:
    - A direct sub-issue of an Epic gets that Epic's label and loses its other
      `EPIC:` labels. Grandchildren (Epic > Feature > Task) are not changed.
    - An issue with no parent loses an `EPIC:` label only when exactly one open Epic
      has that label. The label is kept when no Epic has it yet, when its Epic is
      closed, or when 2 or more open Epics share it.
- Source of truth when they disagree: the sub-issue link. A label change moves the link
  at once, so between nightly runs the latest label wins. The nightly run then makes
  the labels match the links. When grooming, fix the label to match the parent. To
  take an issue out of an Epic, remove the parent link as well as the label.
- Epic labels: `EPIC: <area>` (for example `EPIC: Authoring assistance`).
- An epic issue is identified by: issue type `Epic`, plus an `EPIC: <area>` label and an
  `EPIC: ` title prefix. Keep the label and title prefix even though the type is set:
  they are the visible signal on board cards and lists.
- Each Epic must have exactly one `EPIC: <area>` label of its own, so `epic-sync` can
  find it.
- Grouping parents imported from Jira (label `jira-migrated`) are to become real Epics
  under this convention (decision 2026-11-16). Refined 2026-11-18: a Jira parent becomes
  an Epic only when its children form a new area (#2009 `EPIC: HSE Ireland`, #2012
  `EPIC: Open Source Lingo`). Otherwise its children move under the matching area Epic
  and the parent is closed (#1993, #1999, #2016, #2022, #2024).
- Customer rule: any issue raised by or for HSE Ireland goes under `EPIC: HSE Ireland`
  (#2009), not under the area Epic it would otherwise fit (decision 2026-11-18).

## Issue types

- Types in use: Task, Bug, Feature, Epic
- Type-label mapping:
  | Label | Issue type |
  |---|---|
  | `bug` | Bug |
  | `enhancement` | Feature |
  | `EPIC: <area>` on the parent itself | Epic |
- Source of truth when they disagree: issue type. Keep the matching label as well, as a
  visible signal.

## Labels

- Kind: `bug`, `enhancement`, `question`, `documentation`
- Area / component: `EPIC: <area>` labels only.
- Legacy: any label whose description starts with "Legacy" (grey). Kept so closed issues
  keep their history; never add them to open issues. Retired 2026-11-18: `MVP`, `MVP1`,
  `after MVP`, `author`, `testing day`, `Look and Feel`, `Feature Modification`,
  `Multi-Project`, `SI MS`, `EPIC: Data feeds`, `Submission Gateway`, `Name Generator`,
  `HSE`, `NCTS`, `lingo`, `ai`, `rvf`, `si`, `from-comms`. Deleted (never used):
  `MC - Project setup`, `Pending Release`.
- Priority: on the board (Priority P0-P3, Urgency, Impact). The `high` / `medium` / `low`
  labels exist but are unused. contributing.md points to the board field instead.
- Triage: `needs-repro` (from contributing.md), `help wanted`, `roadmap` (future work,
  not currently prioritised)
- Provenance: `jira-migrated` (imported from Jira/Confluence, Sept 2026)
- PR-only labels (used by Dependabot, do not delete): `dependencies`, `java`,
  `javascript`, `terraform`
- Required on every issue: an issue type. A kind label where the mapping above applies.
  Task has no kind label. (All open issues met this on 2026-11-18.)

## Board

- Project: NCTS Tooling (owner `aehrc`, number 46)
- Fields used in grooming:
  | Field | Options | Meaning |
  |---|---|---|
  | Status | Triage, Blocked, Ready, In progress, In review/Testing, Ready For Release, Done | Triage = new, or not yet ready. Ready = meets the definition of ready below (a plan comment is not required) |
  | Priority | P0, P1, P2, P3 | P0 = drop everything |
  | Urgency | Now, Weeks, Quarter, Someday | |
  | Impact | Safety, Service, Control gap, Efficiency, Improvement | |
  | Sprint | 2-week iterations | Open issues in a finished sprint should move to the current one or back to the backlog |
- Every open issue must be on the board: yes
- Legacy board: Snomio (owner `aehrc`, number 17). Closed 2026-11-30; reopen it if
  anyone needs it. Not a source of truth.

## Triage workflow (adopted 2026-11-30)

- New issues start in Triage. The board's "Item added to project" workflow sets this.
- The board's "Auto-add to project" workflow adds new snomio issues (`is:issue is:open`).
  The org's plan allows only one auto-add workflow, so issues from the other repos that
  feed board #46 (ncts-tooling, rvf, submission-gateway, snak-app, sergio) are still
  added by hand. They also start in Triage once added.
- Whoever raised an issue is responsible for bringing it up to the definition of ready
  and moving it to Ready. For Jira imports, the assignee is the owner.
- Sprint planning takes P0 issues first, whatever their status, then Ready issues in
  priority order.
- Grooming sets a Priority on every Triage issue that has none. Until it has one, the
  issue is treated as P2.
- Grooming posts a reminder comment on Triage issues with no activity: every month for
  P2 (and issues with no Priority), every 2 months for P3. The reminder mentions the
  owner: the assignee if there is one, otherwise whoever raised the issue. P0 and P1
  are chased in person. After 3 unanswered reminders, close as not planned with a
  comment; it can be reopened.
- Ready issues that go quiet are handled by the stale check, not by reminders.
- Reminders only go out when someone runs a grooming session, so run one monthly.
- Posted to the team on 2026-11-18 with no objections; revise if it causes friction.

## Milestones

- Meaning: not used. Sprints on the board take their place.
- Active milestone: none (`MC Stage1 - Milestone 1` and `- Milestone 2` exist, are past
  their due dates, and have no issues)
- Housekeeping milestone: none

## Dependencies

- Native `blockedBy` links used: partly (none at 2026-11-16; first added 2026-11-18:
  #2077 by #1861, #2009 by #1994). Add them when grooming.
- Prose idioms: "depends on #N", "Dependent on ... (TOOL-NN)" (Jira keys in imported
  issues), "Related GitHub issues" section in `jira-migrated` issues

## Definition of ready

- A clear title
- Why the work matters (user story "As a / I want to / So I can", or background)
- Acceptance criteria (stories) or observed, expected, and steps to reproduce (bugs)

## Staleness

- Stale after: 90 days with no activity

## Security alerts

- Tracked as issues: no

## Known exceptions

<!-- Decisions from past grooming sessions, so they are not raised again. -->
- #1765 and #1948 are related, not duplicates. Both stay open (2026-11-16).
- #1764 and #1873 are related, not duplicates. Both stay open (2026-11-16).
- #2019 (PBS API UI) has no Epic after its Jira parent #2016 was closed (2026-11-18).
- #1932 (atomic form performance) stays under Authoring assistance, not HSE Ireland:
  HSE hardware prompted it, but every user benefits (2026-11-18).
- Held for the Triage workflow (2026-11-20, workflow adopted 2026-11-30): the 17 Jira
  imports with a "confirm it is still wanted" warning, and 31 issues that miss one part
  of the definition of ready.
