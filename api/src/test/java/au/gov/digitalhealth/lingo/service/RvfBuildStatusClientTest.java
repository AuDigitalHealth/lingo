/*
 * Copyright 2024 Australian Digital Health Agency ABN 84 425 496 912.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package au.gov.digitalhealth.lingo.service;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathEqualTo;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathMatching;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import au.gov.digitalhealth.lingo.service.ServiceStatus.RvfBuild;
import au.gov.digitalhealth.lingo.service.ServiceStatus.RvfBuild.Outcome;
import au.gov.digitalhealth.lingo.service.ServiceStatus.RvfBuildStatus;
import au.gov.digitalhealth.lingo.service.ServiceStatus.Severity;
import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.mockito.Mockito;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.reactive.function.client.ExchangeFilterFunction;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;

/**
 * Shapes here are taken from the live NCTS RVF server's {@code GET /result}. The thing most worth
 * pinning is that RVF's {@code state} of COMPLETE means the run finished, not that it passed: every
 * recent daily build is COMPLETE and every one of them has failures.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RvfBuildStatusClientTest {

  private static WireMockServer wireMock;

  /** Only the concept-naming path touches Snowstorm, and nothing here exercises it. */
  private final SnowstormClient snowstormClient = Mockito.mock(SnowstormClient.class);

  @BeforeAll
  void start() {
    wireMock = new WireMockServer(WireMockConfiguration.options().dynamicPort());
    wireMock.start();
  }

  @AfterAll
  void stop() {
    wireMock.stop();
  }

  @BeforeEach
  void reset() {
    wireMock.resetAll();
    stubToken();
  }

  private void stubToken() {
    wireMock.stubFor(
        post(urlEqualTo("/token"))
            .willReturn(
                aResponse()
                    .withHeader("Content-Type", "application/json")
                    .withBody(
                        "{\"access_token\":\"test-token\",\"token_type\":\"Bearer\",\"expires_in\":3600}")));
  }

  private void stubRuns(String json) {
    wireMock.stubFor(
        get(urlPathEqualTo("/result"))
            .willReturn(aResponse().withHeader("Content-Type", "application/json").withBody(json)));
  }

  private RvfBuildStatusClient client() {
    return client(wireMock.baseUrl(), "id", "secret");
  }

  private RvfBuildStatusClient client(String apiUrl, String clientId, String clientSecret) {
    return client(apiUrl, wireMock.baseUrl() + "/token", clientId, clientSecret);
  }

  private RvfBuildStatusClient client(
      String apiUrl, String tokenUri, String clientId, String clientSecret) {
    return client(apiUrl, "", tokenUri, clientId, clientSecret);
  }

  /** Both servers are the same WireMock instance here; which one answers is what is under test. */
  private RvfBuildStatusClient client(
      String apiUrl, String siUrl, String tokenUri, String clientId, String clientSecret) {
    return client(apiUrl, siUrl, tokenUri, clientId, clientSecret, "");
  }

  private RvfBuildStatusClient client(
      String apiUrl,
      String siUrl,
      String tokenUri,
      String clientId,
      String clientSecret,
      String projectKey) {
    return new RvfBuildStatusClient(
        snowstormClient,
        "MAIN/SNOMEDCT-AU/AUAMT",
        WebClient.builder().baseUrl(wireMock.baseUrl()).build(),
        WebClient.builder().baseUrl(wireMock.baseUrl() + "/token").build(),
        WebClient.builder().baseUrl(wireMock.baseUrl()).build(),
        WebClient.builder().baseUrl(wireMock.baseUrl()).build(),
        apiUrl,
        siUrl,
        projectKey,
        tokenUri,
        clientId,
        clientSecret,
        30,
        72,
        30,
        35,
        50,
        5,
        30,
        20,
        "DAILYBUILD",
        "PRODUCTION",
        "daily",
        "prod,production",
        "custom",
        // Unset, so availableSources() reports whatever the addresses support. The tests that
        // care about the deployment-specific list pass their own through the overload below.
        "");
  }

  /** A client whose deployment has been told which sources to offer. */
  private RvfBuildStatusClient clientWithSources(String apiUrl, String siUrl, String sources) {
    return clientWithSources(apiUrl, siUrl, sources, "AU");
  }

  /** As above, validating the given projects at SNOMED International. */
  private RvfBuildStatusClient clientWithSources(
      String apiUrl, String siUrl, String sources, String projects) {
    return new RvfBuildStatusClient(
        snowstormClient,
        "MAIN/SNOMEDCT-AU/AUAMT",
        WebClient.builder().baseUrl(wireMock.baseUrl()).build(),
        WebClient.builder().baseUrl(wireMock.baseUrl() + "/token").build(),
        WebClient.builder().baseUrl(wireMock.baseUrl()).build(),
        WebClient.builder().baseUrl(wireMock.baseUrl()).build(),
        apiUrl,
        siUrl,
        projects,
        apiUrl.isEmpty() ? "" : wireMock.baseUrl() + "/token",
        apiUrl.isEmpty() ? "" : "id",
        apiUrl.isEmpty() ? "" : "secret",
        30,
        72,
        30,
        35,
        50,
        5,
        30,
        20,
        "DAILYBUILD",
        "PRODUCTION",
        "daily",
        "prod,production",
        "custom",
        sources);
  }

  private static final String DAILY_FILE =
      "SnomedCT_ManagedServiceAU_DAILYBUILD_BETA_AU1000036_20261130T120000Z.zip";
  private static final String RELEASE_FILE =
      "SnomedCT_ManagedServiceAU_PRODUCTION_AU1000036_20261031T120000Z.zip";

  /** One run, in the shape the live server returns. */
  private String run(String state, int failures, Instant finishedAt) {
    return run(DAILY_FILE, state, failures, finishedAt);
  }

  private String run(String file, String state, int failures, Instant finishedAt) {
    return String.format(
        "{\"runId\":1794860347522,\"state\":\"%s\",\"storageLocation\":\"ncts-20261130-17412-rvf17417\","
            + "\"testFileName\":\"%s\","
            + "\"totalTestsRun\":1511,\"totalFailures\":%d,\"totalWarnings\":10,"
            + "\"startTime\":\"Nov 16, 2026, 8:19:50 PM\",\"endTime\":\"Nov 16, 2026, 8:28:17 PM\","
            + "\"submitted\":null,\"lastModified\":%d}",
        state, file, failures, finishedAt.toEpochMilli());
  }

  /** The daily build of the newest run list, which is what most of these assert on. */
  private RvfBuild daily() {
    return client().getStatus().getDaily();
  }

  /** Truncated to milliseconds, because that is all an epoch-millisecond field can carry back. */
  private Instant hoursAgo(int hours) {
    return Instant.now().truncatedTo(ChronoUnit.MILLIS).minus(Duration.ofHours(hours));
  }

  @Test
  void aCompletedRunWithFailuresIsAmberRatherThanRed() {
    // Every recent daily build looks like this. Red here would be permanently on.
    stubRuns("[" + run("COMPLETE", 9, hoursAgo(10)) + "]");

    RvfBuild status = daily();

    assertThat(status.getOutcome()).isEqualTo(Outcome.FAILURES);
    assertThat(status.getTotalFailures()).isEqualTo(9);
    assertThat(status.getTotalTestsRun()).isEqualTo(1511);
    assertThat(status.getTotalWarnings()).isEqualTo(10);
    assertThat(client().getStatus().isReachable()).isTrue();
    assertThat(client().getStatus().isConfigured()).isTrue();
  }

  @Test
  void aCompletedRunWithNoFailuresIsGreen() {
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(10)) + "]");

    assertThat(daily().getOutcome()).isEqualTo(Outcome.SUCCESS);
  }

  @Test
  void aRunThatDidNotFinishIsRed() {
    stubRuns("[" + run("RUNNING", 0, hoursAgo(1)) + "]");

    RvfBuild status = daily();

    assertThat(status.getOutcome()).isEqualTo(Outcome.NO_RESULT);
    assertThat(status.getState()).isEqualTo("RUNNING");
  }

  @Test
  void aBuildThatHasNotRunForLongerThanTheThresholdIsStale() {
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(24 * 5)) + "]");

    RvfBuild status = daily();

    assertThat(status.getSeverity())
        .as("age decides when it is worse than the result")
        .isEqualTo(Severity.RED);
    assertThat(status.getHoursSinceLastRun()).isEqualTo(120L);
  }

  @Test
  void staleBeatsFailuresWhenBoth() {
    stubRuns("[" + run("COMPLETE", 9, hoursAgo(24 * 5)) + "]");

    assertThat(daily().getSeverity()).isEqualTo(Severity.RED);
  }

  @Test
  void reportsTheReleasePackageThatWasValidated() {
    stubRuns("[" + run("COMPLETE", 9, hoursAgo(10)) + "]");

    assertThat(daily().getReleaseFile())
        .isEqualTo("SnomedCT_ManagedServiceAU_DAILYBUILD_BETA_AU1000036_20261130T120000Z.zip");
  }

  @Test
  void takesTheTimeFromLastModifiedRatherThanTheUnzonedEndTime() {
    Instant finished = hoursAgo(10);
    stubRuns("[" + run("COMPLETE", 0, finished) + "]");

    assertThat(daily().getLastRunAt())
        .as("endTime is a locale string with no timezone; lastModified is an instant")
        .isEqualTo(finished.toString());
  }

  @Test
  void findsTheLastSuccessfulRunBehindTheFailingOnes() {
    Instant good = hoursAgo(24 * 3);
    stubRuns(
        "["
            + run("COMPLETE", 9, hoursAgo(10))
            + ","
            + run("COMPLETE", 17, hoursAgo(24 * 2))
            + ","
            + run("COMPLETE", 0, good)
            + "]");

    RvfBuild status = daily();

    assertThat(status.getOutcome()).isEqualTo(Outcome.FAILURES);
    assertThat(status.getLastSuccessfulRunAt()).isEqualTo(good.toString());
  }

  @Test
  void leavesLastSuccessfulEmptyWhenNoRunPassed() {
    // The live server's recent window looks exactly like this - nothing with zero failures.
    stubRuns(
        "[" + run("COMPLETE", 9, hoursAgo(10)) + "," + run("COMPLETE", 21, hoursAgo(34)) + "]");

    assertThat(daily().getLastSuccessfulRunAt()).isNull();
  }

  @Test
  void anEmptyRunListLeavesBothBuildsAbsentRatherThanFailed() {
    stubRuns("[]");

    RvfBuildStatus status = client().getStatus();

    assertThat(status.isReachable()).isTrue();
    assertThat(status.getDaily()).isNull();
    assertThat(status.getRelease()).isNull();
  }

  @Test
  void separatesTheDailyBuildFromTheReleaseBuild() {
    // Both kinds sit in the same run list, told apart by the package name.
    stubRuns(
        "["
            + run(DAILY_FILE, "COMPLETE", 9, hoursAgo(10))
            + ","
            + run(RELEASE_FILE, "COMPLETE", 0, hoursAgo(30))
            + "]");

    RvfBuildStatus status = client().getStatus();

    assertThat(status.getDaily().getReleaseFile()).isEqualTo(DAILY_FILE);
    assertThat(status.getDaily().getOutcome()).isEqualTo(Outcome.FAILURES);
    assertThat(status.getRelease().getReleaseFile()).isEqualTo(RELEASE_FILE);
    assertThat(status.getRelease().getOutcome()).isEqualTo(Outcome.SUCCESS);
  }

  @Test
  void ignoresRunsThatAreNeitherADailyNorARelease() {
    // The live server's list holds one-off and test runs. Treating a years-old
    // SnomedCT_test1_INT_20140131.zip as "the release build" turned the whole indicator red.
    stubRuns(
        "["
            + run(DAILY_FILE, "COMPLETE", 9, hoursAgo(10))
            + ","
            + run("SnomedCT_test1_INT_20140131.zip", "COMPLETE", 1, hoursAgo(24 * 60))
            + "]");

    RvfBuildStatus status = client().getStatus();

    assertThat(status.getDaily().getOutcome()).isEqualTo(Outcome.FAILURES);
    assertThat(status.getRelease())
        .as("a test package is not a release build, and must not drag the indicator red")
        .isNull();
  }

  @Test
  void aRunListOfOnlyDailiesLeavesTheReleaseBuildAbsent() {
    // What the live server actually returns in its newest runs.
    stubRuns("[" + run("COMPLETE", 9, hoursAgo(10)) + "]");

    RvfBuildStatus status = client().getStatus();

    assertThat(status.getDaily()).isNotNull();
    assertThat(status.getRelease())
        .as("absent is not the same as failing - the indicator says so rather than going red")
        .isNull();
  }

  @Test
  void eachKindGetsItsOwnLastSuccessfulRun() {
    Instant goodDaily = hoursAgo(24 * 2);
    Instant goodRelease = hoursAgo(24 * 4);
    stubRuns(
        "["
            + run(DAILY_FILE, "COMPLETE", 9, hoursAgo(5))
            + ","
            + run(RELEASE_FILE, "COMPLETE", 3, hoursAgo(20))
            + ","
            + run(DAILY_FILE, "COMPLETE", 0, goodDaily)
            + ","
            + run(RELEASE_FILE, "COMPLETE", 0, goodRelease)
            + "]");

    RvfBuildStatus status = client().getStatus();

    assertThat(status.getDaily().getLastSuccessfulRunAt()).isEqualTo(goodDaily.toString());
    assertThat(status.getRelease().getLastSuccessfulRunAt()).isEqualTo(goodRelease.toString());
  }

  @Test
  void anUnreachableServerIsReportedRatherThanThrowing() {
    wireMock.stubFor(get(urlPathEqualTo("/result")).willReturn(aResponse().withStatus(503)));

    RvfBuildStatus status = client().getStatus();

    assertThat(status.isConfigured()).isTrue();
    assertThat(status.isReachable()).isFalse();
    assertThat(status.getDaily()).isNull();
  }

  @Test
  void aRejectedTokenLeavesTheBuildUnreachableRatherThanBroken() {
    wireMock.resetAll();
    wireMock.stubFor(post(urlEqualTo("/token")).willReturn(aResponse().withStatus(401)));
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(1)) + "]");

    RvfBuildStatus status = client().getStatus();

    assertThat(status.isReachable()).isFalse();
    assertThat(status.getDaily()).isNull();
  }

  @Test
  void reportsHowTheFailureCountMovedAgainstThePreviousRun() {
    stubRuns("[" + run("COMPLETE", 9, hoursAgo(10)) + "," + run("COMPLETE", 7, hoursAgo(34)) + "]");

    RvfBuild build = daily();

    assertThat(build.getPreviousTotalFailures()).isEqualTo(7);
    assertThat(build.getFailuresChange()).isEqualTo(2);
  }

  @Test
  void aFallingFailureCountIsNegative() {
    stubRuns("[" + run("COMPLETE", 7, hoursAgo(10)) + "," + run("COMPLETE", 9, hoursAgo(34)) + "]");

    assertThat(daily().getFailuresChange()).isEqualTo(-2);
  }

  @Test
  void comparesAgainstTheSameKindOnly() {
    // A release run sitting between two dailies must not be read as the daily's previous run.
    stubRuns(
        "["
            + run(DAILY_FILE, "COMPLETE", 9, hoursAgo(5))
            + ","
            + run(RELEASE_FILE, "COMPLETE", 100, hoursAgo(20))
            + ","
            + run(DAILY_FILE, "COMPLETE", 7, hoursAgo(30))
            + "]");

    assertThat(daily().getFailuresChange())
        .as("9 against the previous daily's 7, not against the release run's 100")
        .isEqualTo(2);
  }

  @Test
  void leavesTheComparisonEmptyWhenThereIsNoEarlierRun() {
    stubRuns("[" + run("COMPLETE", 9, hoursAgo(10)) + "]");

    RvfBuild build = daily();

    assertThat(build.getPreviousTotalFailures()).isNull();
    assertThat(build.getFailuresChange()).isNull();
  }

  @Test
  void buildsALinkToTheRunsReportOnTheServer() {
    stubRuns("[" + run("COMPLETE", 9, hoursAgo(10)) + "]");

    assertThat(daily().getReportUrl())
        .isEqualTo(
            wireMock.baseUrl()
                + "/result/1794860347522?storageLocation=ncts-20261130-17412-rvf17417");
  }

  /** The shape the Authoring Platform returns, with the RVF report embedded. */
  private String projectValidation(String executionStatus, int failures, Instant finishedAt) {
    return String.format(
        "{\"startTimestamp\":%d,\"endTimestamp\":%d,\"executionStatus\":\"%s\","
            + "\"rvfUrl\":\"https://uat-rvf.ihtsdotools.org/api/result/1793874122773?storageLocation=RVF_TS/x\","
            + "\"report\":{\"status\":\"COMPLETE\",\"rvfValidationResult\":{"
            + "\"validationConfig\":{\"testFileName\":\"MAIN_SNOMEDCT-AU_AU_20261105.zip\"},"
            + "\"TestResult\":{\"totalTestsRun\":713,\"totalFailures\":%d,\"totalWarnings\":4}}}}",
        finishedAt.toEpochMilli() - 1000, finishedAt.toEpochMilli(), executionStatus, failures);
  }

  private void stubProjectValidation(String body) {
    stubProjectValidation("AU", body);
  }

  private void stubProjectValidation(String project, String body) {
    wireMock.stubFor(
        get(urlPathEqualTo("/projects/" + project + "/validation"))
            .willReturn(aResponse().withHeader("Content-Type", "application/json").withBody(body)));
  }

  /** A project validation whose report is the given run. */
  private String projectValidation(String runId, int failures) {
    return projectValidation("COMPLETED", failures, hoursAgo(10))
        .replace("/result/1793874122773", "/result/" + runId);
  }

  @Test
  void eachConfiguredProjectIsARunInConfiguredOrder() {
    stubProjectValidation("AU", projectValidation("1111", 0));
    stubProjectValidation("AUAMT", projectValidation("2222", 3));

    List<RvfRun> runs =
        clientWithSources("", wireMock.baseUrl(), "SI_VALIDATION", "AU, AU/AUAMT")
            .listRuns(10, RvfSource.SI_VALIDATION);

    assertThat(runs).extracting(RvfRun::runId).containsExactly("1111", "2222");
    assertThat(runs)
        .as("an entry written as a path is asked for by its last part, the AP project key")
        .extracting(RvfRun::groups)
        .containsExactly("AU", "AUAMT");
    assertThat(runs.get(1).totalFailures()).isEqualTo(3);
  }

  @Test
  void aProjectTheApDoesNotHaveIsLeftOut() {
    stubProjectValidation("AU", projectValidation("1111", 0));
    wireMock.stubFor(
        get(urlPathEqualTo("/projects/AUAMT/validation")).willReturn(aResponse().withStatus(404)));

    assertThat(
            clientWithSources("", wireMock.baseUrl(), "SI_VALIDATION", "AU,AU/AUAMT")
                .listRuns(10, RvfSource.SI_VALIDATION))
        .as("so listing a project before it is set up leaves the tab as it was")
        .extracting(RvfRun::runId)
        .containsExactly("1111");
  }

  @Test
  void aProjectNeverValidatedIsLeftOut() {
    stubProjectValidation("AU", projectValidation("1111", 0));
    stubProjectValidation("AUAMT", "{\"executionStatus\":\"NOT_TRIGGERED\"}");

    assertThat(
            clientWithSources("", wireMock.baseUrl(), "SI_VALIDATION", "AU,AU/AUAMT")
                .listRuns(10, RvfSource.SI_VALIDATION))
        .extracting(RvfRun::runId)
        .containsExactly("1111");
  }

  @Test
  void twoProjectsOnTheSameRunShowItOnce() {
    stubProjectValidation("AU", projectValidation("1111", 0));
    stubProjectValidation("AUAMT", projectValidation("1111", 0));

    assertThat(
            clientWithSources("", wireMock.baseUrl(), "SI_VALIDATION", "AU,AUAMT")
                .listRuns(10, RvfSource.SI_VALIDATION))
        .extracting(RvfRun::groups)
        .containsExactly("AU");
  }

  @Test
  void theIndicatorFallsToTheNextProjectWhenTheFirstHasNoValidation() {
    wireMock.stubFor(get(urlPathEqualTo("/result")).willReturn(aResponse().withStatus(404)));
    wireMock.stubFor(
        get(urlPathEqualTo("/projects/AUAMT/validation")).willReturn(aResponse().withStatus(404)));
    stubProjectValidation("AU", projectValidation("1111", 2));

    RvfBuildStatus status = client("", wireMock.baseUrl(), "", "", "", "AUAMT,AU").getStatus();

    assertThat(status.getProjectKey()).isEqualTo("AU");
    assertThat(status.getProject().getTotalFailures()).isEqualTo(2);
  }

  /** A server with no run list, so the AP is asked instead. */
  private RvfBuildStatus fallbackOnly() {
    wireMock.stubFor(get(urlPathEqualTo("/result")).willReturn(aResponse().withStatus(404)));
    return client("", wireMock.baseUrl(), "", "", "", "AU").getStatus();
  }

  @Test
  void readsProjectValidationFromTheApWhenTheServerHasNoRunList() {
    // SNOMED International's RVF will not list runs, but the AP knows the id of the run it
    // started, so the report is reachable after all.
    stubProjectValidation(projectValidation("COMPLETED", 23, hoursAgo(10)));

    RvfBuildStatus status = fallbackOnly();

    assertThat(status.getProjectKey()).isEqualTo("AU");
    assertThat(status.getProject().getOutcome()).isEqualTo(Outcome.FAILURES);
    assertThat(status.getProject().getTotalFailures()).isEqualTo(23);
    assertThat(status.getProject().getTotalTestsRun()).isEqualTo(713);
    assertThat(status.getProject().getReleaseFile()).isEqualTo("MAIN_SNOMEDCT-AU_AU_20261105.zip");
    assertThat(status.getProject().getReportUrl()).contains("/result/1793874122773");
  }

  @Test
  void aCompletedProjectValidationWithNoFailuresIsGreen() {
    stubProjectValidation(projectValidation("COMPLETED", 0, hoursAgo(10)));

    assertThat(fallbackOnly().getProject().getOutcome()).isEqualTo(Outcome.SUCCESS);
  }

  @Test
  void projectValidationTimesComeFromTheApTimestamps() {
    Instant finished = hoursAgo(10);
    stubProjectValidation(projectValidation("COMPLETED", 0, finished));

    assertThat(fallbackOnly().getProject().getLastRunAt()).isEqualTo(finished.toString());
  }

  @Test
  void validationThatHasNeverRunIsNotReportedAsAFailure() {
    stubProjectValidation("{\"executionStatus\":\"NOT_TRIGGERED\"}");

    RvfBuildStatus status = fallbackOnly();

    assertThat(status.getProject())
        .as("never triggered is ordinary, not a fault, and there is nothing to show for it")
        .isNull();
  }

  @Test
  void anApThatCannotBeReachedLeavesTheProjectValidationAbsent() {
    wireMock.stubFor(
        get(urlPathEqualTo("/projects/AU/validation")).willReturn(aResponse().withStatus(503)));

    assertThat(fallbackOnly().getProject()).isNull();
  }

  @Test
  void noProjectConfiguredMeansTheApIsNotAsked() {
    wireMock.stubFor(get(urlPathEqualTo("/result")).willReturn(aResponse().withStatus(404)));

    assertThat(client("", wireMock.baseUrl(), "", "", "", "").getStatus().getProject()).isNull();

    wireMock.verify(
        0,
        com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor(
            urlPathEqualTo("/projects/AU/validation")));
  }

  @Test
  void failingAssertionsAreRed() {
    stubRuns("[" + run("COMPLETE", 9, hoursAgo(1)) + "]");

    RvfBuild build = daily();

    assertThat(build.getOutcome()).isEqualTo(Outcome.FAILURES);
    assertThat(build.getResultSeverity()).isEqualTo(Severity.RED);
    assertThat(build.getSeverity()).isEqualTo(Severity.RED);
  }

  @Test
  void aRunThatProducedNoResultIsAmberRatherThanRed() {
    // RVF reported FAILED, or it stopped part way: no figures at all, which is a different
    // problem from a run that finished with assertions failing.
    stubRuns("[" + run("FAILED", 0, hoursAgo(1)) + "]");

    RvfBuild build = daily();

    assertThat(build.getOutcome()).isEqualTo(Outcome.NO_RESULT);
    assertThat(build.getSeverity()).isEqualTo(Severity.AMBER);
  }

  @Test
  void aDailyBuildGoesAmberAfterThirtyHoursAndRedAfterSeventyTwo() {
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(29)) + "]");
    assertThat(daily().getAgeSeverity()).as("within the night's run").isEqualTo(Severity.GREEN);

    wireMock.resetAll();
    stubToken();
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(31)) + "]");
    assertThat(daily().getAgeSeverity()).as("missed a night").isEqualTo(Severity.AMBER);

    wireMock.resetAll();
    stubToken();
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(73)) + "]");
    assertThat(daily().getAgeSeverity()).as("missed three").isEqualTo(Severity.RED);
  }

  @Test
  void ageIsCountedInHoursSoAMissedNightIsNotRoundedAway() {
    // Whole days would call this 1, inside a 2-day limit, and say nothing was wrong.
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(40)) + "]");

    RvfBuild build = daily();

    assertThat(build.getHoursSinceLastRun()).isEqualTo(40L);
    assertThat(build.getAgeSeverity()).isEqualTo(Severity.AMBER);
  }

  @Test
  void aReleaseRunIsJudgedOnItsOwnFarLongerLimits() {
    // A release that passed last week is normal; on the daily's limits it would read as red.
    stubRuns("[" + run(RELEASE_FILE, "COMPLETE", 0, hoursAgo(24 * 7)) + "]");

    RvfBuildStatus status = client().getStatus();

    assertThat(status.getRelease().getAgeSeverity()).isEqualTo(Severity.GREEN);
    assertThat(status.getRelease().getSeverity()).isEqualTo(Severity.GREEN);
  }

  @Test
  void aBuildTakesTheWorseOfItsResultAndItsAge() {
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(80)) + "]");

    RvfBuild build = daily();

    assertThat(build.getResultSeverity()).isEqualTo(Severity.GREEN);
    assertThat(build.getAgeSeverity()).isEqualTo(Severity.RED);
    assertThat(build.getSeverity()).as("age is the worse of the two here").isEqualTo(Severity.RED);
  }

  @Test
  void aRunStillGoingDoesNotDecideTheColour() {
    // Otherwise the badge changes every night for as long as the build takes.
    stubRuns(
        "["
            + run(DAILY_FILE, "RUNNING", 0, hoursAgo(1))
            + ","
            + run(DAILY_FILE, "COMPLETE", 0, hoursAgo(10))
            + "]");

    RvfBuild build = daily();

    assertThat(build.getOutcome()).isEqualTo(Outcome.SUCCESS);
    assertThat(build.isNewerRunInProgress()).isTrue();
    assertThat(build.getTotalFailures()).as("the last completed figures").isEqualTo(0);
  }

  @Test
  void theFailureComparisonSkipsRunsThatProducedNoCount() {
    // runs.get(1) is FAILED and has no count, so the comparison must reach past it.
    stubRuns(
        "["
            + run(DAILY_FILE, "COMPLETE", 9, hoursAgo(1))
            + ","
            + run(DAILY_FILE, "FAILED", 0, hoursAgo(25))
            + ","
            + run(DAILY_FILE, "COMPLETE", 7, hoursAgo(49))
            + "]");

    assertThat(daily().getFailuresChange()).isEqualTo(2);
  }

  @Test
  void theRunListIsOrderedHereRatherThanTrustingTheServer() {
    stubRuns(
        "["
            + run(DAILY_FILE, "COMPLETE", 7, hoursAgo(40))
            + ","
            + run(DAILY_FILE, "COMPLETE", 9, hoursAgo(2))
            + "]");

    RvfBuild build = daily();

    assertThat(build.getTotalFailures())
        .as("the newest by lastModified, not by position")
        .isEqualTo(9);
    assertThat(build.getFailuresChange()).isEqualTo(2);
  }

  @Test
  void aKindThatIsLookedForAndNotFoundMakesTheIndicatorAmber() {
    // Only dailies here, all clean. The release build is absent, which must not read as green.
    stubRuns("[" + run(DAILY_FILE, "COMPLETE", 0, hoursAgo(1)) + "]");

    RvfBuildStatus status = client().getStatus();

    assertThat(status.getDaily().getSeverity()).isEqualTo(Severity.GREEN);
    assertThat(status.getRelease()).isNull();
    assertThat(status.getSeverity())
        .as("a badge cannot be green on the strength of having found nothing")
        .isEqualTo(Severity.AMBER);
  }

  @Test
  void theIndicatorTakesTheWorseOfTheTwoBuilds() {
    stubRuns(
        "["
            + run(DAILY_FILE, "COMPLETE", 9, hoursAgo(1))
            + ","
            + run(RELEASE_FILE, "COMPLETE", 0, hoursAgo(24))
            + "]");

    assertThat(client().getStatus().getSeverity()).isEqualTo(Severity.RED);
  }

  @Test
  void aRejectedTokenIsDroppedSoTheNextReadFetchesAFreshOne() {
    wireMock.stubFor(get(urlPathEqualTo("/result")).willReturn(aResponse().withStatus(401)));

    RvfBuildStatusClient client = client();
    client.getStatus();
    client.getStatus();

    // Two reads, two tokens: the rejected one was not kept and reused.
    wireMock.verify(
        2, com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor(urlEqualTo("/token")));
  }

  @Test
  void noConfiguredServerMeansNothingToReport() {
    RvfBuildStatus status = client("", "id", "secret").getStatus();

    assertThat(status.isConfigured())
        .as("the indicator is not rendered at all rather than reporting a build nobody set up")
        .isFalse();
  }

  @Test
  void aBlankUrlIsNotConfiguredEvenWithCredentials() {
    assertThat(client("   ", "id", "secret").getStatus().isConfigured()).isFalse();
  }

  @Test
  void aHalfFilledOauth2SetLeavesThePrimaryUnusable() {
    // Started filling them in means meaning to use OAuth2, so a missing piece is reported as
    // misconfiguration rather than silently falling back to a cookie the server will not take.
    assertThat(client(wireMock.baseUrl(), "", "id", "secret").getStatus().isConfigured()).isFalse();
    assertThat(client(wireMock.baseUrl(), "   ", "id", "secret").getStatus().isConfigured())
        .isFalse();
  }

  @Test
  void aFallbackAddressOnItsOwnIsACompleteConfiguration() {
    // The non-AMT case: SNOMED International's RVF takes the IMS cookie, which the WebClient
    // carries already, so an address is all it needs.
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(1)) + "]");

    assertThat(client("", wireMock.baseUrl(), "", "", "").getStatus().isConfigured()).isTrue();
  }

  @Test
  void theFallbackAsksForNoToken() {
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(1)) + "]");

    client("", wireMock.baseUrl(), "", "", "").getStatus();

    wireMock.verify(
        0, com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor(urlEqualTo("/token")));
    wireMock.verify(
        1,
        com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor(urlPathEqualTo("/result")));
  }

  @Test
  void thePrimaryIsUsedWhenBothAreConfigured() {
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(1)) + "]");

    client(wireMock.baseUrl(), wireMock.baseUrl(), wireMock.baseUrl() + "/token", "id", "secret")
        .getStatus();

    // One read only: the primary answered, so the fallback was never asked.
    wireMock.verify(
        1,
        com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor(urlPathEqualTo("/result")));
  }

  @Test
  void theFallbackAnswersWhenThePrimaryIsNotConfigured() {
    stubRuns("[" + run("COMPLETE", 9, hoursAgo(1)) + "]");

    RvfBuildStatus status = client("", wireMock.baseUrl(), "", "", "").getStatus();

    assertThat(status.isReachable()).isTrue();
    assertThat(status.getDaily().getTotalFailures()).isEqualTo(9);
  }

  @Test
  void aServerWithNoRunListIsNotReportedAsBroken() {
    // SNOMED International's RVF has no endpoint that lists runs. It is healthy and the
    // credentials are right; it simply cannot answer, which the UI uses to show nothing at all.
    wireMock.stubFor(get(urlPathEqualTo("/result")).willReturn(aResponse().withStatus(404)));

    RvfBuildStatus status = client("", wireMock.baseUrl(), "", "", "").getStatus();

    assertThat(status.isConfigured()).isTrue();
    assertThat(status.isReachable()).as("404 on /result is not the server being down").isTrue();
    assertThat(status.isRunListSupported()).isFalse();
  }

  @Test
  void aMethodNotAllowedOnTheRunListAlsoReadsAsUnsupported() {
    wireMock.stubFor(get(urlPathEqualTo("/result")).willReturn(aResponse().withStatus(405)));

    assertThat(client("", wireMock.baseUrl(), "", "", "").getStatus().isRunListSupported())
        .isFalse();
  }

  @Test
  void aServerThatIsActuallyDownIsStillReportedUnreachable() {
    wireMock.stubFor(get(urlPathEqualTo("/result")).willReturn(aResponse().withStatus(503)));

    RvfBuildStatus status = client("", wireMock.baseUrl(), "", "", "").getStatus();

    assertThat(status.isReachable()).isFalse();
    assertThat(status.isRunListSupported())
        .as("a server that did not answer has not told us it cannot list runs")
        .isFalse();
  }

  @Test
  void aHalfConfiguredDeploymentMakesNoRequestsAtAll() {
    client(wireMock.baseUrl(), "", "id", "secret").getStatus();

    wireMock.verify(
        0, com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor(urlEqualTo("/token")));
    wireMock.verify(
        0,
        com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor(urlPathEqualTo("/result")));
  }

  @Test
  void missingCredentialsCountAsNotConfigured() {
    // The address has a working default, so checking it alone would leave any deployment that has
    // not been issued credentials showing a red "unreachable" icon for ever.
    assertThat(client(wireMock.baseUrl(), "", "secret").getStatus().isConfigured()).isFalse();
    assertThat(client(wireMock.baseUrl(), "id", "").getStatus().isConfigured()).isFalse();
    assertThat(client(wireMock.baseUrl(), "   ", "   ").getStatus().isConfigured()).isFalse();
  }

  @Test
  void anUnconfiguredDeploymentMakesNoRequestsAtAll() {
    client("", "", "").getStatus();

    wireMock.verify(
        0, com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor(urlEqualTo("/token")));
    wireMock.verify(
        0,
        com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor(urlPathEqualTo("/result")));
  }

  @Test
  void sendsTheBearerTokenAndTheRunLimit() {
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(1)) + "]");

    client().getStatus();

    wireMock.verify(
        com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor(urlPathEqualTo("/result"))
            .withHeader("Authorization", equalTo("Bearer test-token"))
            .withQueryParam("limit", equalTo("50")));
  }

  @Test
  void asksForATokenOnlyOnceAcrossSeveralReads() {
    stubRuns("[" + run("COMPLETE", 0, hoursAgo(1)) + "]");

    RvfBuildStatusClient client = client();
    client.getStatus();
    client.getStatus();

    wireMock.verify(
        1, com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor(urlEqualTo("/token")));
  }

  /**
   * Whether Release Validation is offered at all, which the menu reads through /config.
   *
   * <p>Either server is enough. A deployment with only SNOMED International's address configured
   * still has a working page, so gating on the NCTS address alone would hide it from them.
   */
  @Test
  void theFallbackAddressAloneIsEnoughToOfferTheMenuItem() {
    assertThat(client("", wireMock.baseUrl(), "", "", "").isConfigured()).isTrue();
  }

  @Test
  void thePrimaryWithItsCredentialsIsEnoughToOfferTheMenuItem() {
    assertThat(client().isConfigured()).isTrue();
  }

  @Test
  void neitherAddressMeansTheMenuItemIsNotOffered() {
    assertThat(client("", "", "", "", "").isConfigured()).isFalse();
  }

  @Test
  void aPrimaryAddressMissingItsCredentialsDoesNotOfferTheMenuItem() {
    // Half-configured is not configured: the page would open and never be able to load a run.
    assertThat(client(wireMock.baseUrl(), "", "", "", "").isConfigured()).isFalse();
  }

  // ---- which sources a deployment offers -------------------------------------------------

  @Test
  void anAmtStyleDeploymentOffersAllThree() {
    assertThat(
            clientWithSources(
                    wireMock.baseUrl(),
                    wireMock.baseUrl(),
                    "DAILY_BUILD,PRODUCTION_BUILD,SI_VALIDATION")
                .availableSources())
        .containsExactly(
            RvfSource.DAILY_BUILD, RvfSource.PRODUCTION_BUILD, RvfSource.SI_VALIDATION);
  }

  @Test
  void anNmpcStyleDeploymentOffersOnlyTheInternationalOne() {
    // The whole point of the property: the same build, told it has no daily of its own.
    assertThat(clientWithSources("", wireMock.baseUrl(), "SI_VALIDATION").availableSources())
        .containsExactly(RvfSource.SI_VALIDATION);
  }

  @Test
  void theConfiguredOrderIsThePresentationOrder() {
    assertThat(
            clientWithSources(wireMock.baseUrl(), wireMock.baseUrl(), "SI_VALIDATION,DAILY_BUILD")
                .availableSources())
        .containsExactly(RvfSource.SI_VALIDATION, RvfSource.DAILY_BUILD);
  }

  @Test
  void aSourceWithNoServerBehindItIsNotOffered() {
    // Naming it would put a tab on the page that can only ever be empty.
    assertThat(
            clientWithSources("", wireMock.baseUrl(), "DAILY_BUILD,PRODUCTION_BUILD,SI_VALIDATION")
                .availableSources())
        .containsExactly(RvfSource.SI_VALIDATION);
  }

  @Test
  void sayingNothingOffersWhatTheAddressesSupport() {
    // So a deployment that predates the property keeps the behaviour it had.
    assertThat(clientWithSources(wireMock.baseUrl(), "", "").availableSources())
        .containsExactly(RvfSource.DAILY_BUILD, RvfSource.PRODUCTION_BUILD, RvfSource.CUSTOM_BUILD);
  }

  @Test
  void anUnreadableSourceNameFallsBackToTheDailyBuild() {
    assertThat(RvfSource.of("nonsense")).isEqualTo(RvfSource.DAILY_BUILD);
    assertThat(RvfSource.of(null)).isEqualTo(RvfSource.DAILY_BUILD);
    assertThat(RvfSource.of("  si_validation  ")).isEqualTo(RvfSource.SI_VALIDATION);
  }

  // ---- what each source lists ------------------------------------------------------------

  /** One daily and one release run, which is what the server returns in a single list. */
  private void stubBothKinds() {
    stubToken();
    stubRuns(
        "["
            + run(DAILY_FILE, "COMPLETE", 9, hoursAgo(5))
            + ","
            + run(RELEASE_FILE, "COMPLETE", 3, hoursAgo(50))
            + "]");
  }

  @Test
  void theDailySourceListsOnlyDailyBuilds() {
    stubBothKinds();

    assertThat(client().listRuns(10, RvfSource.DAILY_BUILD))
        .extracting(RvfRun::testFileName)
        .containsExactly(DAILY_FILE);
  }

  @Test
  void theProductionSourceListsOnlyReleaseBuilds() {
    // Previously the page mixed the two, because one list was all it asked for.
    stubBothKinds();

    assertThat(client().listRuns(10, RvfSource.PRODUCTION_BUILD))
        .extracting(RvfRun::testFileName)
        .containsExactly(RELEASE_FILE);
  }

  // ---- run channels ----------------------------------------------------------------------

  /** A run labelled with a run channel, as RVF has returned them since channels were added. */
  private String channelRun(
      long runId, String channel, String file, int failures, Instant finishedAt) {
    return String.format(
        "{\"runId\":%d,\"state\":\"COMPLETE\",\"storageLocation\":\"loc-%d\","
            + "\"testFileName\":\"%s\",\"runChannel\":\"%s\",\"totalTestsRun\":1511,"
            + "\"totalFailures\":%d,\"totalWarnings\":0,\"lastModified\":%d}",
        runId, runId, file, channel, failures, finishedAt.toEpochMilli());
  }

  /**
   * The live server's mix: a custom run against the daily package, a daily run, a production run,
   * and an older daily from before channels.
   */
  private void stubChannelledRuns() {
    stubToken();
    stubRuns(
        "["
            + channelRun(301, "custom", DAILY_FILE, 7, hoursAgo(2))
            + ","
            + channelRun(302, "daily", DAILY_FILE, 19, hoursAgo(5))
            + ","
            + channelRun(303, "prod", RELEASE_FILE, 7, hoursAgo(8))
            + ","
            + dailyRun(304, "COMPLETE", hoursAgo(30))
            + "]");
  }

  @Test
  void aCustomRunAgainstTheDailyPackageIsNotADailyBuild() {
    // The reason channels are read at all: by package name this run passes for a nightly build.
    stubChannelledRuns();

    assertThat(client().listRuns(10, RvfSource.DAILY_BUILD))
        .extracting(RvfRun::runId)
        .containsExactly("302", "304");
  }

  @Test
  void theCustomSourceListsOnlyRunsOnTheCustomChannel() {
    stubChannelledRuns();

    List<RvfRun> custom = client().listRuns(10, RvfSource.CUSTOM_BUILD);

    assertThat(custom).extracting(RvfRun::runId).containsExactly("301");
    assertThat(custom.get(0).kind()).isEqualTo("CUSTOM");
    assertThat(custom.get(0).runChannel()).isEqualTo("custom");
  }

  @Test
  void theProdChannelIsTheProductionBuild() {
    stubChannelledRuns();

    assertThat(client().listRuns(10, RvfSource.PRODUCTION_BUILD))
        .extracting(RvfRun::runId, RvfRun::runChannel)
        .containsExactly(tuple("303", "prod"));
  }

  @Test
  void aRunWithNoChannelIsStillSortedByItsPackageName() {
    stubChannelledRuns();

    RvfRun older = client().listRuns(10, RvfSource.DAILY_BUILD).get(1);

    assertThat(older.runId()).isEqualTo("304");
    assertThat(older.runChannel()).isNull();
    assertThat(older.kind()).isEqualTo("DAILY");
  }

  @Test
  void aChannelOutsideTheConfiguredOnesIsShownNowhere() {
    // The submitter said it is something else, so the package name does not overrule that.
    stubToken();
    stubRuns("[" + channelRun(401, "experiment", DAILY_FILE, 3, hoursAgo(1)) + "]");

    for (RvfSource source :
        List.of(RvfSource.DAILY_BUILD, RvfSource.PRODUCTION_BUILD, RvfSource.CUSTOM_BUILD)) {
      assertThat(client().listRuns(10, source)).as(source.name()).isEmpty();
    }
  }

  @Test
  void channelsAreMatchedWhateverTheirCase() {
    stubToken();
    stubRuns("[" + channelRun(402, "Custom", DAILY_FILE, 3, hoursAgo(1)) + "]");

    assertThat(client().listRuns(10, RvfSource.CUSTOM_BUILD))
        .extracting(RvfRun::runId)
        .containsExactly("402");
  }

  @Test
  void aCustomRunDoesNotDecideTheDailyBuildStatus() {
    // Before channels, a hand-run custom validation was the newest "daily" and set the badge.
    stubChannelledRuns();

    RvfBuild daily = client().getStatus().getDaily();

    assertThat(daily.getTotalFailures()).isEqualTo(19);
  }

  @Test
  void customRunsAreNotCountedBackThrough() {
    // Each custom run validates whatever package someone chose, so the run before it is not an
    // earlier version of the same thing, and a streak across them would mean nothing.
    stubToken();
    stubRuns(
        "["
            + channelRun(501, "custom", DAILY_FILE, 3, hoursAgo(1))
            + ","
            + channelRun(502, "custom", RELEASE_FILE, 3, hoursAgo(30))
            + "]");

    assertThat(client().failingSince("501", 10, RvfSource.CUSTOM_BUILD)).isEmpty();
    assertThat(client().failingSince("501", 10, RvfSource.CUSTOM_BUILD, true)).isEmpty();
    wireMock.verify(0, getRequestedFor(urlPathMatching("/result/.+")));
  }

  @Test
  void onlyTheDailyAndProductionBuildsAreSeries() {
    assertThat(RvfSource.DAILY_BUILD.isSeries()).isTrue();
    assertThat(RvfSource.PRODUCTION_BUILD.isSeries()).isTrue();
    assertThat(RvfSource.CUSTOM_BUILD.isSeries()).isFalse();
    assertThat(RvfSource.SI_VALIDATION.isSeries()).isFalse();
  }

  @Test
  void anOldCustomRunIsColouredByItsResultNotItsAge() {
    // Custom runs are made on demand, so a month without one is not a fault.
    stubToken();
    stubRuns("[" + channelRun(403, "custom", DAILY_FILE, 0, hoursAgo(24 * 60)) + "]");

    assertThat(client().listRuns(10, RvfSource.CUSTOM_BUILD).get(0).severity())
        .isEqualTo(Severity.GREEN);
  }

  private static final Instant NIGHT_1 = Instant.parse("2026-11-20T10:00:00Z");
  private static final Instant NIGHT_2 = Instant.parse("2026-11-21T10:00:00Z");
  private static final Instant NIGHT_3 = Instant.parse("2026-11-22T10:00:00Z");
  private static final Instant NIGHT_4 = Instant.parse("2026-11-23T10:00:00Z");

  /** A daily run with its own id, so several can sit in one list. */
  private String dailyRun(long runId, String state, Instant finishedAt) {
    return String.format(
        "{\"runId\":%d,\"state\":\"%s\",\"storageLocation\":\"loc-%d\",\"testFileName\":\"%s\","
            + "\"totalTestsRun\":1511,\"totalFailures\":2,\"totalWarnings\":0,\"lastModified\":%d}",
        runId, state, runId, DAILY_FILE, finishedAt.toEpochMilli());
  }

  /** A report failing exactly these assertions, in RVF's shape. */
  private void stubReport(long runId, String... failingUuids) {
    StringBuilder failed = new StringBuilder();
    for (String uuid : failingUuids) {
      if (failed.length() > 0) {
        failed.append(',');
      }
      failed.append("{\"assertionUuid\":\"").append(uuid).append("\",\"failureCount\":1}");
    }
    wireMock.stubFor(
        get(urlPathEqualTo("/result/" + runId))
            .willReturn(
                aResponse()
                    .withHeader("Content-Type", "application/json")
                    .withBody(
                        "{\"rvfValidationResult\":{\"TestResult\":{\"assertionsFailed\":["
                            + failed
                            + "]}}}")));
  }

  /** A report failing one list of assertions and warning on another. */
  private void stubReport(long runId, List<String> failing, List<String> warning) {
    wireMock.stubFor(
        get(urlPathEqualTo("/result/" + runId))
            .willReturn(
                aResponse()
                    .withHeader("Content-Type", "application/json")
                    .withBody(
                        "{\"rvfValidationResult\":{\"TestResult\":{\"assertionsFailed\":["
                            + assertionsJson(failing)
                            + "],\"assertionsWarning\":["
                            + assertionsJson(warning)
                            + "]}}}")));
  }

  private static String assertionsJson(List<String> uuids) {
    return String.join(
        ",",
        uuids.stream()
            .map(uuid -> "{\"assertionUuid\":\"" + uuid + "\",\"failureCount\":1}")
            .toList());
  }

  /** Four nightly runs, newest first, the oldest of which passed both assertions. */
  private void stubFourNights() {
    stubRuns(
        "["
            + dailyRun(104, "COMPLETE", NIGHT_4)
            + ","
            + dailyRun(103, "COMPLETE", NIGHT_3)
            + ","
            + dailyRun(102, "COMPLETE", NIGHT_2)
            + ","
            + dailyRun(101, "COMPLETE", NIGHT_1)
            + "]");
    stubReport(104, "a", "b");
    stubReport(103, "a", "b");
    stubReport(102, "a");
    stubReport(101);
  }

  @Test
  void failingSinceCountsBackToTheRunWhereTheFailureStarted() {
    stubFourNights();

    Map<String, RvfFailingSince> since = client().failingSince("104", 10, RvfSource.DAILY_BUILD);

    assertThat(since.get("a"))
        .isEqualTo(
            new RvfFailingSince(
                "102", NIGHT_2.toString(), 3, false, List.of(true, true, true, false)));
    assertThat(since.get("b"))
        .isEqualTo(
            new RvfFailingSince(
                "103", NIGHT_3.toString(), 2, false, List.of(true, true, false, false)));
  }

  @Test
  void theHistoryGoesOnPastTheStreakSoABreakShowsAsOne() {
    // Failed, passed for a night, failed again: one run in the streak, but the strip has to show
    // the earlier failure too, or a grey box would claim a history that did not happen.
    stubRuns(
        "["
            + dailyRun(104, "COMPLETE", NIGHT_4)
            + ","
            + dailyRun(103, "COMPLETE", NIGHT_3)
            + ","
            + dailyRun(102, "COMPLETE", NIGHT_2)
            + "]");
    stubReport(104, "a");
    stubReport(103);
    stubReport(102, "a");

    RvfFailingSince a = client().failingSince("104", 10, RvfSource.DAILY_BUILD).get("a");

    assertThat(a.runs()).isEqualTo(1);
    assertThat(a.history()).containsExactly(true, false, true);
  }

  @Test
  void aStreakThatReachesTheDepthIsALowerBound() {
    stubFourNights();

    RvfFailingSince a = client().failingSince("104", 2, RvfSource.DAILY_BUILD).get("a");

    assertThat(a.runs()).isEqualTo(2);
    assertThat(a.sinceRunId()).isEqualTo("103");
    assertThat(a.atLeast()).isTrue();
  }

  @Test
  void anUnreadableEarlierReportEndsTheStreakRatherThanBeingSkipped() {
    // Skipping it would join two separate streaks into one.
    stubFourNights();
    wireMock.stubFor(get(urlPathEqualTo("/result/102")).willReturn(aResponse().withStatus(404)));

    RvfFailingSince a = client().failingSince("104", 10, RvfSource.DAILY_BUILD).get("a");

    assertThat(a.runs()).isEqualTo(2);
    assertThat(a.atLeast()).isTrue();
    // Unknown rather than passed: the page must not draw it as a night it was fixed.
    assertThat(a.history()).containsExactly(true, true, null, false);
  }

  @Test
  void aRunThatDidNotFinishIsNotCountedInTheStreak() {
    stubRuns(
        "["
            + dailyRun(104, "COMPLETE", NIGHT_4)
            + ","
            + dailyRun(103, "RUNNING", NIGHT_3)
            + ","
            + dailyRun(102, "COMPLETE", NIGHT_2)
            + "]");
    stubReport(104, "a");
    stubReport(103);
    stubReport(102, "a");

    RvfFailingSince a = client().failingSince("104", 10, RvfSource.DAILY_BUILD).get("a");

    assertThat(a.runs()).isEqualTo(2);
    assertThat(a.sinceRunId()).isEqualTo("102");
  }

  @Test
  void eachFinishedRunsReportIsReadOnlyOnce() {
    stubFourNights();
    RvfBuildStatusClient client = client();

    client.failingSince("104", 10, RvfSource.DAILY_BUILD);
    client.failingSince("104", 10, RvfSource.DAILY_BUILD);

    wireMock.verify(1, getRequestedFor(urlPathEqualTo("/result/103")));
  }

  @Test
  void theReportsAreReadSideBySideRatherThanInTurn() {
    // Read in turn, four slow reports kept the page waiting for the sum of them.
    stubFourNights();
    for (long runId = 101; runId <= 104; runId++) {
      wireMock.stubFor(
          get(urlPathEqualTo("/result/" + runId))
              .willReturn(
                  aResponse()
                      .withFixedDelay(600)
                      .withHeader("Content-Type", "application/json")
                      .withBody(
                          "{\"rvfValidationResult\":{\"TestResult\":{\"assertionsFailed\":["
                              + "{\"assertionUuid\":\"a\",\"failureCount\":1}]}}}")));
    }

    Instant start = Instant.now();
    RvfFailingSince a = client().failingSince("104", 10, RvfSource.DAILY_BUILD).get("a");
    Duration took = Duration.between(start, Instant.now());

    assertThat(a.runs()).isEqualTo(4);
    // In turn would be 2.4 seconds; side by side is a little over one delay.
    assertThat(took).isLessThan(Duration.ofMillis(1800));
  }

  @Test
  void theReportsReadSideBySideStillCarryTheSignedInUser() {
    // The real RVF clients carry the IMS cookie filter, which reads the signed-in user from a
    // ThreadLocal. Reading on other threads without passing that across failed every read, and
    // no tag ever showed. This filter fails the same way the real one did.
    stubFourNights();
    ExchangeFilterFunction needsUser =
        (request, next) -> {
          if (SecurityContextHolder.getContext().getAuthentication() == null) {
            return Mono.error(new IllegalStateException("no signed-in user on this thread"));
          }
          return next.exchange(request);
        };
    RvfBuildStatusClient client =
        new RvfBuildStatusClient(
            snowstormClient,
            "MAIN/SNOMEDCT-AU/AUAMT",
            WebClient.builder().baseUrl(wireMock.baseUrl()).filter(needsUser).build(),
            WebClient.builder().baseUrl(wireMock.baseUrl() + "/token").build(),
            WebClient.builder().baseUrl(wireMock.baseUrl()).filter(needsUser).build(),
            WebClient.builder().baseUrl(wireMock.baseUrl()).build(),
            wireMock.baseUrl(),
            "",
            "",
            wireMock.baseUrl() + "/token",
            "id",
            "secret",
            30,
            72,
            30,
            35,
            50,
            5,
            30,
            20,
            "DAILYBUILD",
            "PRODUCTION",
            "daily",
            "prod,production",
            "custom",
            "");

    SecurityContextHolder.getContext()
        .setAuthentication(new TestingAuthenticationToken("author", "cookie"));
    try {
      RvfFailingSince a = client.failingSince("104", 10, RvfSource.DAILY_BUILD).get("a");

      assertThat(a).isNotNull();
      assertThat(a.runs()).isEqualTo(3);
    } finally {
      SecurityContextHolder.clearContext();
    }
  }

  @Test
  void warmingAheadMeansOpeningABuildReadsNothingMoreAndNoReportTwice() {
    stubFourNights();
    RvfBuildStatusClient client = client();

    // As the run list endpoint does, then the page opening the newest build straight after,
    // while the warm-up may still be reading.
    client.warmFailingSince(client.listRuns(10, RvfSource.DAILY_BUILD), RvfSource.DAILY_BUILD);
    RvfFailingSince a = client.failingSince("104", 10, RvfSource.DAILY_BUILD).get("a");

    assertThat(a.runs()).isEqualTo(3);
    for (long runId = 101; runId <= 104; runId++) {
      wireMock.verify(1, getRequestedFor(urlPathEqualTo("/result/" + runId)));
    }
  }

  @Test
  void warningsHaveTheirOwnHistoryFromTheSameReports() {
    stubRuns(
        "["
            + dailyRun(104, "COMPLETE", NIGHT_4)
            + ","
            + dailyRun(103, "COMPLETE", NIGHT_3)
            + ","
            + dailyRun(102, "COMPLETE", NIGHT_2)
            + "]");
    stubReport(104, List.of("a"), List.of("w"));
    stubReport(103, List.of(), List.of("w"));
    stubReport(102, List.of(), List.of());
    RvfBuildStatusClient client = client();

    Map<String, RvfFailingSince> errors = client.failingSince("104", 10, RvfSource.DAILY_BUILD);
    Map<String, RvfFailingSince> warnings =
        client.failingSince("104", 10, RvfSource.DAILY_BUILD, true);

    assertThat(errors).containsOnlyKeys("a");
    assertThat(warnings).containsOnlyKeys("w");
    assertThat(warnings.get("w").runs()).isEqualTo(2);
    assertThat(warnings.get("w").history()).containsExactly(true, true, false);
    // The warnings tab costs no reads beyond the errors tab's.
    for (long runId = 102; runId <= 104; runId++) {
      wireMock.verify(1, getRequestedFor(urlPathEqualTo("/result/" + runId)));
    }
  }

  @Test
  void theRunListIsReadOnceForEveryoneAskingWithinAMinute() {
    // The page's list, each source tab's count and failingSince's walk all ask at once.
    stubFourNights();
    RvfBuildStatusClient client = client();

    client.listRuns(10, RvfSource.DAILY_BUILD);
    client.listRuns(10, RvfSource.PRODUCTION_BUILD);
    client.failingSince("104", 10, RvfSource.DAILY_BUILD);

    wireMock.verify(1, getRequestedFor(urlPathEqualTo("/result")));
  }

  @Test
  void aReportIsFetchedOnceThoughAskedForAgain() {
    // The warm-up reads it, then the page asks for it as the build it opens.
    stubReport(104, "a");
    RvfBuildStatusClient client = client();

    client.getReport("104", "loc-104", RvfSource.DAILY_BUILD);
    client.getReport("104", "loc-104", RvfSource.DAILY_BUILD);

    wireMock.verify(1, getRequestedFor(urlPathEqualTo("/result/104")));
  }

  @Test
  void aReportThatCouldNotBeReadIsAskedForAgainRatherThanRemembered() {
    wireMock.stubFor(get(urlPathEqualTo("/result/104")).willReturn(aResponse().withStatus(503)));
    RvfBuildStatusClient client = client();

    assertThat(client.getReport("104", "loc-104", RvfSource.DAILY_BUILD)).isNull();
    stubReport(104, "a");

    assertThat(client.getReport("104", "loc-104", RvfSource.DAILY_BUILD)).isNotNull();
  }

  @Test
  void aRunNotInTheListHasNoHistory() {
    stubFourNights();

    assertThat(client().failingSince("999", 10, RvfSource.DAILY_BUILD)).isEmpty();
  }

  @Test
  void projectValidationHasNoHistoryToCountBack() {
    assertThat(
            clientWithSources("", wireMock.baseUrl(), "SI_VALIDATION")
                .failingSince("1", 10, RvfSource.SI_VALIDATION))
        .isEmpty();
  }

  @Test
  void aSourceThisDeploymentDoesNotOfferListsNothing() {
    // A stale link rather than a fault, so an empty tab says it better than a failure would.
    assertThat(
            clientWithSources("", wireMock.baseUrl(), "SI_VALIDATION")
                .listRuns(10, RvfSource.DAILY_BUILD))
        .isEmpty();
  }
}
