# Snomio - Claude Code Instructions

## Tech Stack

- **Backend:** Java 17+, Spring Boot, Maven multi-module (`pom.xml` at root, modules: `auth`, `common`, `api`, `eclrefset`)
- **Frontend:** TypeScript, React, MUI (Material UI), Vite, in `ui/` directory
- **CI/CD:** Azure DevOps Pipelines (`azure-pipelines.yml`)
- **Testing:** JUnit + WireMock + Testcontainers (backend), Vitest unit tests + Cypress e2e (frontend)
- **Code style:** Google Java Style Guide (enforced by `com.spotify.fmt:fmt-maven-plugin`); UI follows Prettier + ESLint

## Maven module ordering gotcha

The `api` module depends on `common`. After modifying `common/src/...`, install it locally
before running tests in `api`, otherwise `api` will resolve the stale published jar:

```bash
mvn -pl common install -DskipTests -Dims-username=x -Dims-password=x
```

## `-Dims-username` / `-Dims-password` is required for Maven

The build's `maven-enforcer-plugin` requires `ims-username` and `ims-password` properties
or it fails with `RequireProperty failed`. For local builds where IMS isn't actually
exercised, any non-empty value is fine:

```bash
mvn compile -Dims-username=x -Dims-password=x
```

Apply the same flags to `mvn test`, `mvn install`, etc.

## Build Verification

After making changes, verify they compile **and** pass the formatters/linters that
the pre-commit hook runs. The pre-commit config (`.pre-commit-config.yaml`) runs
`com.spotify.fmt:fmt-maven-plugin` on staged Java, Prettier on staged UI assets,
and ESLint on staged `.ts`/`.tsx` — so a `git commit` will reject unformatted code.

```bash
# Backend (Java/Maven) — compile + format check
mvn compile -Dims-username=x -Dims-password=x
mvn -pl api com.spotify.fmt:fmt-maven-plugin:format   # auto-fix any formatting drift

# Frontend (TypeScript/React) — build + lint + prettier
cd ui && npm run build
cd ui && npm run lint        # eslint with --max-warnings=0; warnings fail the build
cd ui && npm run prettier    # check; use `npm run makeitpretty` to auto-fix
```

If a `mvn` invocation fails with `Found N non-complying files`, run the
`fmt-maven-plugin:format` goal above to auto-fix and re-run. Treat ESLint warnings
as errors — the project sets `--max-warnings=0` and the pre-commit hook enforces it.

## CHANGELOG — there are two, update both

Every change is recorded in **two** changelogs at the repo root. Update them in the
same commit as the change, without being asked.

| File | Reader | What goes in it |
|---|---|---|
| `WHATS_NEW.md` | People who use the app (authors, terminologists, managers) | What they will see, or what problem is gone, in plain language |
| `CHANGELOG.md` | Developers | The technical record: cause, fix, classes, endpoints, CI, dependencies |

The app's changelog window (About box → **View Changelog**) opens on `WHATS_NEW.md`
and has a **Technical details** tab for `CHANGELOG.md`. The "new version released"
notice users see follows `WHATS_NEW.md` only.

**`CHANGELOG.md`: every change.** Add a bullet to `## [Unreleased]`, under the
appropriate heading, with the issue/PR number in parentheses. The `Changelog` job in
`azure-pipelines.yml` fails the build if a PR does not touch `CHANGELOG.md`
(Dependabot excepted).

**`WHATS_NEW.md`: every change a user would notice.** Add a bullet to its
`## [Unreleased]`, under the same heading you used in `CHANGELOG.md`. Skip it only
for changes no user can see: CI, tests, refactoring, build tooling, developer docs.
The `Changelog` job raises a warning (not a failure) when a PR updates
`CHANGELOG.md` but not `WHATS_NEW.md`. Security and dependency bumps get one short
line ("Updated a component to fix a security problem.") rather than nothing.

How to write a `WHATS_NEW.md` entry:

- **Write for an author, not a developer.** Name the screen, button or message
  they know — "the backlog", "**Merge Tickets**", "It looks like we're having
  issues" — never a class, endpoint, field name, status code or library.
- **Lead with what they will notice.** "Fixed X happening when Y." or "You can now
  …". One to three short sentences; leave out how it was fixed.
- **Say what they need to do**, if anything — "re-save the filter", "reopen the
  product before you try again".
- **No issue numbers, no backticks, no CVE numbers.** The technical entry has those.

Example — the same change in each file:

```markdown
<!-- CHANGELOG.md -->
- Fixed quick search on the tasks list returning no records when the `All` rows-per-page
  option was selected. `All` was a page size of `-1`, which broke the grid's row-range
  arithmetic ... (#2051)

<!-- WHATS_NEW.md -->
- Fixed quick search on the tasks list finding nothing when **All** rows per page was selected.
```

The rules below apply to both files.

`[Unreleased]` always carries all six Keep a Changelog headings — Added, Changed,
Fixed, Security, Deprecated, Removed — even when empty. Do not delete the empty
ones and do not add a second copy of a heading; put the entry under the one that is
already there. The headings are load-bearing: they give git's three-way merge a
stable anchor, so two branches adding entries under *different* headings merge
cleanly with no conflict. Without them, git aligns unrelated bullets against each
other and can silently file an entry under an already-released version.

Both files are marked `merge=union` in `.gitattributes`, so concurrent additions
under the *same* heading keep both sides instead of conflicting. The cost of union
is that it never asks: a branch open across a release can re-add entries that
shipped meanwhile. The `Changelog` job catches exactly that
(`scripts/changelog.py check-duplicates`) — if it fires, delete the duplicated
entries from `[Unreleased]`.

Releases are cut by the "Snomio Maven Release" pipeline, which calls
`scripts/changelog.py release <version> <date>` on the gitflow release branch
(renames `[Unreleased]` and drops the headings that stayed empty) and then
`scripts/changelog.py new-unreleased` afterwards (seeds the next `[Unreleased]`).
Each command updates both files, so the pipeline must commit both. Do not hand-edit
released sections.

## Spring profiles

Local runs pick a profile via `spring.profiles.active`. Available profiles in
`api/src/main/resources/`:

- `amtuat` — UAT against Australian Medicines Terminology
- `nmpcuat` — UAT against the Irish NMPC extension
- `dc4h` — Dev environment

The `application-test.properties` file is for tests; do not commit local edits to it.

## Local database and seed data

The local dev database is the `docker-db-1` container: **`postgresql://postgres@localhost:5431/snomio`**,
trust auth so no password. It is often stopped — `docker start docker-db-1` before using it.

**Any branch whose change needs manual testing must ship a seed, and it should be written and run
as part of the change without being asked.** A reviewer opening the app should find data that
exercises the new behaviour, not an empty backlog they have to populate by hand first.

Seeds live in `scripts/seed/` and are run through the shared runner:

```bash
./scripts/seed/seed-local-db.sh release-window-due-date-seed.sql   # no argument lists what exists
```

Conventions every seed follows, so re-running one is always safe:

- Everything it writes lives at **`id >= 9000`** (and `rev >= 9000` for `revinfo`), and it opens
  with a teardown deleting exactly that range. Rows created through the app are never touched.
- Wrapped in a single `BEGIN`/`COMMIT` with `\set ON_ERROR_STOP on`.
- Timestamps written as `TIMESTAMPTZ '... 12:00+10'` — midday Brisbane, the default
  `snomio.timezone` — so the calendar day a row renders on does not depend on the reader's zone.
- `state` and `ticket_type` ids resolved by label rather than hardcoded, so the seed survives a
  database whose ids differ from a freshly migrated one.
- Where the feature derives a value on a user action, seed the *inputs* and leave the derived field
  blank, with the expected answer written into the ticket description. The manual test is then to
  perform the action and compare.

### Check the schema version before seeding

Switching branches does not change the database. A local DB can be carrying migrations from a
branch you have left, which makes it unusable for the branch you are on — Flyway refuses to start
against applied versions it cannot resolve locally, and a migration may already have run in a
different form:

```bash
docker exec docker-db-1 psql -U postgres -d snomio \
  -c "SELECT version, description FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 5;"
```

If it lists versions this branch does not have, the database has to be recreated before it can be
seeded — dump it first (`pg_dump -U postgres -d snomio`), then `DROP DATABASE` / `CREATE DATABASE`
and let the app's Flyway run on startup. **Recreating is destructive: confirm with the user first**,
and check what is actually in there (a DB holding only `id >= 9000` seed rows is disposable; one
with rows below that has hand-created work in it).


## Data class conventions

- **JPA entities** (anything Hibernate manages — `@Entity`, `@Audited`, etc.) use Lombok
  `@Data` / `@Builder` / `@NoArgsConstructor` / `@AllArgsConstructor`. Hibernate needs a no-arg
  constructor and setters, and the auditing/envers stack expects bean conventions.
- **Immutable response DTOs** (service → controller → JSON) use Java records. Records give
  immutability by language, a compact constructor for cross-field invariants, predictable
  `equals`/`hashCode`/`toString` from the JVM, and don't need an annotation processor. Use
  Lombok `@NonNull` on required record components and `jakarta.annotation.Nullable` on
  optional ones — `@NonNull` generates the runtime null check so the compact constructor only
  has to express invariants that can't be modelled by per-field annotations.

## Framework-Specific Notes

### Spring Boot (Backend)
- `@Async` does not work in unit tests without a Spring context. Do not delete tests
  that fail for this reason — instead mock or use `@SpringBootTest`.
- Be aware of Hibernate lazy loading and serialization pitfalls.
- WebClient `ExchangeFilterFunction`s that read `SecurityContextHolder` (e.g.
  `AuthHelper.addImsAuthCookie`) only work on the request thread. Recursive
  `flatMap` over WebClient calls subscribes the next call from a netty event-loop
  thread where the ThreadLocal is empty, causing NPE on the IMS cookie. For
  paginated walks use a synchronous `while` loop with per-page `.block()` instead
  of recursive reactive chaining.

### React/MUI (Frontend)
- Respect existing ESLint configuration. Check if rules are disabled before reporting findings.
- MUI theme augmentation requires module declaration in a `.d.ts` file — do not add
  properties to the theme without updating the type declarations.
- When sorting arrays from props or state, always spread/copy first to avoid mutating
  read-only arrays.

## Code Editing Rules

- When editing TypeScript, run `npx tsc --noEmit` after changes to catch type errors.
- When editing Java, run `mvn compile -Dims-username=x -Dims-password=x` after changes.
- After multi-file or non-trivial Java changes, also run the project's formatter:
  `mvn -pl api com.spotify.fmt:fmt-maven-plugin:format` — pre-commit will reject
  unformatted code at commit time anyway.
- After UI changes that touch `.ts`/`.tsx`, run `cd ui && npm run lint` — pre-commit
  will fail otherwise (`--max-warnings=0`).
