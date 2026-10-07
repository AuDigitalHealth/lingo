# Regression specs

These specs automate the regression testing guideline (the "Regression Testing
YYYYMMDD" ticket template). Each spec matches one section of the guideline:

| Guideline section | Spec                            | Manual steps                               |
| ----------------- | ------------------------------- | ------------------------------------------ |
| Authoring         | `AuthoringRegressionSpec.cy.ts` | [manual/Authoring.md](manual/Authoring.md) |
| Editing           | `EditingRegressionSpec.cy.ts`   | [manual/Editing.md](manual/Editing.md)     |
| Snodine / Refset  | `RefsetRegressionSpec.cy.ts`    | [manual/Refset.md](manual/Refset.md)       |

The manual steps describe what a tester does by hand to run the same scenario.
Use them when you run the regression by hand, or to see what a failing test
was trying to do.

## What each spec leaves behind

Nothing. Each spec:

1. **Creates a task** in the AUAMT project, named `e2e-regression <section> <timestamp>`.
2. **Creates a ticket** with the same name and associates it with the task.
3. **Works only on that task's branch.** Products and refset changes never reach
   the project branch.
4. **Deletes the ticket and the task** at the end, even when a test fails.

## Running the specs

The specs are left out of a normal `npm run cypress:run`, because they author
real content and take about 10 to 20 minutes each. Run them on their own:

```bash
cd ui
npm run cypress:regression
```

To run one spec:

```bash
CYPRESS_RUN_REGRESSION=true npx cypress run --browser electron --headless \
  --spec cypress/e2e/regression/EditingRegressionSpec.cy.ts
```

Both need the usual environment variables (`VITE_SNOMIO_UI_TEST_URL`,
`IMS_USERNAME`, `IMS_PASSWORD` and so on); see `cypress/TESTING.md`. To run them
in Docker, add `-e CYPRESS_RUN_REGRESSION=true` to the command in "Running in
Docker" in that file.

The specs use test ids that this branch adds to the UI. Run them against a UI
built from this branch until it is deployed; see "Running against a local
build" in `cypress/TESTING.md`.

### Running on UAT

Nobody needs to start these on UAT. `pipelines/snomio-uat-e2e.yml` in
aehrc/ncts-argo runs them after every change to the UAT image, against the live
UAT build. See "CI/CD Integration" in `cypress/TESTING.md`. To run them by hand
against UAT, run `azure-pipelines-e2e.yml` with the UAT URLs and "Include the
regression specs" ticked.

### Running against a local backend

Run the specs against a local backend if the dev backend cannot list tasks.
Dev 1.4.9 is one example: `GET /api/tasks` returns 500 there whenever the
project holds a `Ready For Review` task. The task, ticket and Snodine pages all
need that list.

1. **Create a separate database** in the local Postgres container, so the
   backend's migrations cannot clash with the one you develop on:
   `docker exec docker-db-1 psql -U postgres -c "CREATE DATABASE snomio_e2e"`.
2. **Start the backend** from the repository root. The `local` profile serves
   on port 8091 and uses the dev Authoring Platform and Snowstorm:

   ```bash
   mvn clean install -DskipTests -Dims-username=x -Dims-password=x
   mvn -pl api spring-boot:run -Dspring-boot.run.profiles=local \
     -Dims-username=x -Dims-password=x \
     "-Dspring-boot.run.arguments=--spring.datasource.url=jdbc:postgresql://localhost:5431/snomio_e2e"
   ```

3. **Build and serve the UI** against it, as in "Running against a local build"
   in `cypress/TESTING.md`, with `VITE_SNOMIO_URL=http://localhost:8091`.

## Products used

| Scenario                         | Product                                                                                         | Modelled on                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Single Ingredient Tablet         | Amoxil 500 mg tablet, 30, blister pack                                                          | Amoxil 500 mg capsule, 28 (`700027211000036107`)                                  |
| Multi-Pack Sizes                 | Amoxil 500 mg capsule in packs of 41, 43 and 47                                                 | Amoxil 500 mg capsule, 28 (`700027211000036107`)                                  |
| Multi-Ingredient Cream           | Canesten Plus cream, 35 g, tube                                                                 | Canesten Plus cream, 20 g, tube (`933466201000036105`)                            |
| Injection Vial + Diluent Ampoule | Afstyla 3333 units powder for injection vial, with an inert diluent vial                        | Afstyla (1 x 1000 units vial, 1 x inert diluent vial), 1 pack (`985651000168104`) |
| Combination Pack                 | Nexium Hp7 containing an Amoxil 500 mg capsule pack of 28 and a Klacid 500 mg tablet pack of 14 | Nexium Hp7, 1 pack (`21062011000036103`)                                          |
| Editing (all four)               | The Amoxil 500 mg tablet the spec authors first                                                 | —                                                                                 |
| Tick and Flick                   | Pulse regularity reference set (`933703601000036108`)                                           | —                                                                                 |

Each product is new because the spec chooses a strength, pack size or
combination that is not on the AUAMT branch. Because the task branch is thrown
away, the same product can be authored again on every run.
