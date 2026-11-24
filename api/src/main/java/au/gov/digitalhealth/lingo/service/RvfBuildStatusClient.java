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

import au.csiro.snowstorm_client.model.SnowstormConceptMini;
import au.gov.digitalhealth.lingo.service.ServiceStatus.RvfBuild;
import au.gov.digitalhealth.lingo.service.ServiceStatus.RvfBuild.Outcome;
import au.gov.digitalhealth.lingo.service.ServiceStatus.RvfBuildStatus;
import au.gov.digitalhealth.lingo.service.ServiceStatus.Severity;
import au.gov.digitalhealth.lingo.util.CacheConstants;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import lombok.extern.java.Log;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.reactive.function.BodyInserters;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;

/**
 * Reads how the daily RVF build is going from the validation server's run list.
 *
 * <p>{@code GET /result} returns the runs newest first, each with its state, the release package it
 * validated and its failure counts, so one call answers the whole question. That endpoint is
 * particular to the NCTS build of RVF - SNOMED International's has no way to list runs at all, and
 * a report there can only be fetched by a run id that nothing hands out.
 *
 * <p>Access is an OAuth2 client credentials grant against Keycloak rather than the IMS cookie every
 * other client here carries. The server sits behind an oauth2-proxy that accepts a bearer token, so
 * no browser session is involved.
 */
@Log
@Service
public class RvfBuildStatusClient {

  /**
   * Applied to each call, and two can run in sequence - a token then a run list - so the worst a
   * cache miss costs {@code /api/status} is twice this.
   */
  private final Duration timeout;

  /** Reports are far larger than the run list, so they get their own, longer allowance. */
  private final Duration reportTimeout;

  private final int instancesPerAssertion;

  /** Re-fetched a little before it expires, so a request is never made with a dead token. */
  private static final Duration TOKEN_EXPIRY_MARGIN = Duration.ofSeconds(30);

  /**
   * Pulls the run id and storage location out of the report URL the Authoring Platform gives.
   *
   * <p>They appear nowhere else: the validation response does not break them out, and RVF will not
   * return a report without both.
   */
  private static final Pattern REPORT_URL =
      Pattern.compile("/result/(\\d+)\\?storageLocation=([^&]+)");

  private final SnowstormClient snowstormClient;
  private final String defaultBranch;
  private final WebClient rvfApiClient;
  private final WebClient rvfFallbackApiClient;
  private final WebClient authoringPlatformApiClient;
  private final WebClient rvfTokenClient;
  private final String rvfApiUrl;
  private final String rvfFallbackApiUrl;
  private final String fallbackProjectKey;
  private final String tokenUri;
  private final String clientId;
  private final String clientSecret;
  private final long dailyAmberAfterHours;
  private final long dailyRedAfterHours;
  private final long releaseAmberAfterDays;
  private final long releaseRedAfterDays;
  private final int runsToScan;
  private final String dailyBuildMarker;
  private final String releaseBuildMarker;

  /** Set when the server answered that it has no run list, as distinct from not answering. */
  private volatile boolean runListUnsupported;

  private String cachedToken;
  private Instant cachedTokenExpiry = Instant.EPOCH;

  RvfBuildStatusClient(
      SnowstormClient snowstormClient,
      @Value("${ihtsdo.ap.defaultBranch}") String defaultBranch,
      @Qualifier("rvfApiClient") WebClient rvfApiClient,
      @Qualifier("rvfTokenClient") WebClient rvfTokenClient,
      @Qualifier("rvfFallbackApiClient") WebClient rvfFallbackApiClient,
      @Qualifier("authoringPlatformApiClient") WebClient authoringPlatformApiClient,
      @Value("${ihtsdo.rvf.api.url:}") String rvfApiUrl,
      @Value("${ihtsdo.rvf.fallback.api.url:}") String rvfFallbackApiUrl,
      @Value("${ihtsdo.rvf.fallback.project:${ihtsdo.ap.projectKey:}}") String fallbackProjectKey,
      @Value("${ihtsdo.rvf.oauth2.token-uri:}") String tokenUri,
      @Value("${ihtsdo.rvf.oauth2.client-id:}") String clientId,
      @Value("${ihtsdo.rvf.oauth2.client-secret:}") String clientSecret,
      @Value("${ihtsdo.rvf.daily-amber-after-hours:30}") long dailyAmberAfterHours,
      @Value("${ihtsdo.rvf.daily-red-after-hours:72}") long dailyRedAfterHours,
      @Value("${ihtsdo.rvf.release-amber-after-days:30}") long releaseAmberAfterDays,
      @Value("${ihtsdo.rvf.release-red-after-days:35}") long releaseRedAfterDays,
      @Value("${ihtsdo.rvf.runs-to-scan:50}") int runsToScan,
      @Value("${ihtsdo.rvf.timeout-seconds:5}") long timeoutSeconds,
      @Value("${ihtsdo.rvf.report-timeout-seconds:30}") long reportTimeoutSeconds,
      @Value("${ihtsdo.rvf.instances-per-assertion:20}") int instancesPerAssertion,
      @Value("${ihtsdo.rvf.daily-build-marker:DAILYBUILD}") String dailyBuildMarker,
      @Value("${ihtsdo.rvf.release-build-marker:PRODUCTION}") String releaseBuildMarker) {
    this.snowstormClient = snowstormClient;
    this.defaultBranch = defaultBranch;
    this.rvfApiClient = rvfApiClient;
    this.rvfFallbackApiClient = rvfFallbackApiClient;
    this.authoringPlatformApiClient = authoringPlatformApiClient;
    this.rvfTokenClient = rvfTokenClient;
    this.rvfApiUrl = rvfApiUrl;
    this.rvfFallbackApiUrl = rvfFallbackApiUrl;
    this.fallbackProjectKey = fallbackProjectKey;
    this.tokenUri = tokenUri;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.dailyAmberAfterHours = dailyAmberAfterHours;
    this.dailyRedAfterHours = dailyRedAfterHours;
    this.releaseAmberAfterDays = releaseAmberAfterDays;
    this.releaseRedAfterDays = releaseRedAfterDays;
    this.runsToScan = runsToScan;
    this.timeout = Duration.ofSeconds(timeoutSeconds);
    this.reportTimeout = Duration.ofSeconds(reportTimeoutSeconds);
    this.instancesPerAssertion = instancesPerAssertion;
    this.dailyBuildMarker = dailyBuildMarker;
    this.releaseBuildMarker = releaseBuildMarker;
  }

  @Cacheable(CacheConstants.RVF_BUILD_STATUS_CACHE)
  public RvfBuildStatus getStatus() {
    if (!isConfigured()) {
      // Nothing set up, so there is nothing to report as good or bad, and the UI shows no
      // indicator at all.
      return RvfBuildStatus.builder().configured(false).build();
    }

    List<Map<String, Object>> runs = getRuns();
    if (runs == null) {
      // A server that said it has no run list did answer, so it is reachable - it simply cannot
      // report this. Anything else means we got nothing back at all.
      boolean answered = runListUnsupported;

      // SNOMED International's RVF is in that position, and the Authoring Platform is the way
      // round it: having started the run itself, the AP knows the run id, so it can hand over a
      // report the server would otherwise never give up.
      RvfBuild projectValidation = answered ? getProjectValidation() : null;

      return RvfBuildStatus.builder()
          .configured(true)
          .reachable(answered)
          .runListSupported(false)
          .project(projectValidation)
          .projectKey(projectValidation == null ? null : fallbackProjectKey)
          .severity(overallSeverity(projectValidation))
          .build();
    }

    // The two kinds are reported separately because they say different things: the daily is about
    // content as it stands tonight, a release run is about a package being prepared to publish.
    List<Map<String, Object>> daily = runs.stream().filter(this::isDailyBuild).toList();
    List<Map<String, Object>> release = runs.stream().filter(this::isReleaseBuild).toList();

    RvfBuild dailyBuild = newestOf(daily, true);
    RvfBuild releaseBuild = newestOf(release, false);

    return RvfBuildStatus.builder()
        .configured(true)
        .reachable(true)
        .runListSupported(true)
        .daily(dailyBuild)
        .release(releaseBuild)
        .severity(overallSeverity(dailyBuild, releaseBuild))
        .build();
  }

  /**
   * The configured project's validation, read from the Authoring Platform.
   *
   * <p>Returns null when no project is configured, the AP cannot be reached, or validation has
   * never been triggered - the last of which is ordinary rather than a fault, and must not read as
   * one. The AP embeds the whole RVF report, so the counts come back without a second call.
   */
  private RvfBuild getProjectValidation() {
    if (isBlank(fallbackProjectKey)) {
      return null;
    }

    Map<String, Object> validation;
    try {
      validation =
          authoringPlatformApiClient
              .get()
              .uri("/projects/{project}/validation", fallbackProjectKey)
              .retrieve()
              .bodyToMono(new ParameterizedTypeReference<Map<String, Object>>() {})
              .timeout(timeout)
              .block();
    } catch (Exception e) {
      log.warning(
          "Could not read validation for project " + fallbackProjectKey + ": " + e.getMessage());
      return null;
    }

    if (validation == null) {
      return null;
    }

    String executionStatus = string(validation.get("executionStatus"));
    if (executionStatus == null || "NOT_TRIGGERED".equalsIgnoreCase(executionStatus)) {
      // Never run is not a failure, and there is nothing to show for it.
      return null;
    }

    Instant finishedAt = epochMillis(validation.get("endTimestamp"));
    Long hoursSince =
        finishedAt == null ? null : ChronoUnit.HOURS.between(finishedAt, Instant.now());

    Map<String, Object> testResult = testResultOf(validation);
    Integer failures = testResult == null ? null : integer(testResult.get("totalFailures"));

    // Project validation is occasional rather than nightly, so it is aged on the release limits.
    Outcome outcome =
        "COMPLETED".equalsIgnoreCase(executionStatus) ? outcomeOf(failures) : Outcome.NO_RESULT;
    Severity resultSeverity = severityOfResult(outcome);
    Severity ageSeverity = severityOfAge(hoursSince, false);

    return RvfBuild.builder()
        .outcome(outcome)
        .resultSeverity(resultSeverity)
        .ageSeverity(ageSeverity)
        .severity(worse(resultSeverity, ageSeverity))
        .state(executionStatus)
        .releaseFile(testFileNameOf(validation))
        .totalTestsRun(testResult == null ? null : integer(testResult.get("totalTestsRun")))
        .totalFailures(failures)
        .totalWarnings(testResult == null ? null : integer(testResult.get("totalWarnings")))
        .reportUrl(string(validation.get("rvfUrl")))
        .lastRunAt(finishedAt == null ? null : finishedAt.toString())
        .hoursSinceLastRun(hoursSince)
        .build();
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> testResultOf(Map<String, Object> validation) {
    Object report = validation.get("report");
    if (!(report instanceof Map<?, ?> reportMap)) {
      return null;
    }
    Object result = ((Map<String, Object>) reportMap).get("rvfValidationResult");
    if (!(result instanceof Map<?, ?> resultMap)) {
      return null;
    }
    Object testResult = ((Map<String, Object>) resultMap).get("TestResult");
    return testResult instanceof Map<?, ?> m ? (Map<String, Object>) m : null;
  }

  @SuppressWarnings("unchecked")
  private String testFileNameOf(Map<String, Object> validation) {
    Object report = validation.get("report");
    if (!(report instanceof Map<?, ?> reportMap)) {
      return null;
    }
    Object result = ((Map<String, Object>) reportMap).get("rvfValidationResult");
    if (!(result instanceof Map<?, ?> resultMap)) {
      return null;
    }
    Object config = ((Map<String, Object>) resultMap).get("validationConfig");
    return config instanceof Map<?, ?> c
        ? string(((Map<String, Object>) c).get("testFileName"))
        : null;
  }

  private Instant epochMillis(Object value) {
    return value instanceof Number millis ? Instant.ofEpochMilli(millis.longValue()) : null;
  }

  /**
   * Where a run's report lives on the RVF server. Both the id and the storage location are needed -
   * the report endpoint will not answer without them.
   */
  private String reportUrl(Map<String, Object> run) {
    String runId = string(run.get("runId"));
    String storageLocation = string(run.get("storageLocation"));
    if (runId == null || storageLocation == null) {
      return null;
    }
    return rvfApiUrl
        + "/result/"
        + runId
        + "?storageLocation="
        + URLEncoder.encode(storageLocation, StandardCharsets.UTF_8);
  }

  /**
   * Whether either RVF server is usable.
   *
   * <p>The primary is the NCTS one, which AMT deployments use: it is behind an oauth2-proxy and
   * needs a complete set of Keycloak client credentials. The fallback is SNOMED International's,
   * which takes the IMS cookie every other client here already carries, so an address is all it
   * needs.
   *
   * <p>A half-filled credential set leaves the primary unusable rather than silently falling back,
   * so a typo is reported as misconfiguration instead of quietly changing which server answers.
   */
  public boolean isConfigured() {
    return primaryIsConfigured() || fallbackIsConfigured();
  }

  private boolean primaryIsConfigured() {
    return !isBlank(rvfApiUrl)
        && Stream.of(tokenUri, clientId, clientSecret).noneMatch(RvfBuildStatusClient::isBlank);
  }

  private boolean fallbackIsConfigured() {
    return !isBlank(rvfFallbackApiUrl);
  }

  private static boolean isBlank(String value) {
    return value == null || value.isBlank();
  }

  /**
   * Whether a run is one of the nightly builds, by the marker in the package name - the daily is
   * {@code ..._DAILYBUILD_BETA_...} where a release run is {@code ..._PRODUCTION_...}. A property
   * rather than a constant so a change in the naming does not need a release of Lingo.
   */
  private boolean isDailyBuild(Map<String, Object> run) {
    return packageNameContains(run, dailyBuildMarker);
  }

  /**
   * Whether a run is against a release package.
   *
   * <p>Matched on its own marker rather than as "anything that is not a daily". The server's run
   * list also holds one-off and test runs - a {@code SnomedCT_test1_INT_20140131.zip} sits in there
   * - and treating those as the release build let a years-old test turn the whole indicator red. A
   * run matching neither marker is now ignored rather than reported as something it is not.
   */
  private boolean isReleaseBuild(Map<String, Object> run) {
    return packageNameContains(run, releaseBuildMarker);
  }

  private boolean packageNameContains(Map<String, Object> run, String marker) {
    String file = string(run.get("testFileName"));
    return file != null && !marker.isBlank() && file.toUpperCase().contains(marker.toUpperCase());
  }

  /**
   * The newest run of one kind, or null when there are none of that kind in the window read.
   *
   * <p>Judged on the newest run that actually completed, not simply the newest. A run still going
   * has no counts to report, and letting it decide the colour would change the badge every night
   * for as long as the build took - so one in flight is flagged alongside the last finished figures
   * rather than replacing them.
   */
  private RvfBuild newestOf(List<Map<String, Object>> runs, boolean daily) {
    if (runs.isEmpty()) {
      return null;
    }

    // Ordered here rather than trusting the server to return newest first.
    List<Map<String, Object>> ordered =
        runs.stream()
            .sorted(
                Comparator.comparingLong(
                        (Map<String, Object> run) -> epochMillisOrZero(run.get("lastModified")))
                    .reversed())
            .toList();

    List<Map<String, Object>> completed = ordered.stream().filter(this::hasCompleted).toList();
    boolean newerRunInProgress = !completed.isEmpty() && completed.get(0) != ordered.get(0);
    boolean nothingCompleted = completed.isEmpty();
    Map<String, Object> newest = nothingCompleted ? ordered.get(0) : completed.get(0);

    Instant lastRunAt = finishedAt(newest);
    Long hoursSince = lastRunAt == null ? null : ChronoUnit.HOURS.between(lastRunAt, Instant.now());

    Integer failures = nothingCompleted ? null : integer(newest.get("totalFailures"));
    // The previous *completed* run: one that failed or is still going carries no count to compare.
    Integer previousFailures =
        completed.size() > 1 ? integer(completed.get(1).get("totalFailures")) : null;

    Outcome outcome = nothingCompleted ? Outcome.NO_RESULT : outcomeOf(failures);
    Severity resultSeverity = severityOfResult(outcome);
    Severity ageSeverity = severityOfAge(hoursSince, daily);

    return RvfBuild.builder()
        .outcome(outcome)
        .resultSeverity(resultSeverity)
        .ageSeverity(ageSeverity)
        .severity(worse(resultSeverity, ageSeverity))
        .state(string(newest.get("state")))
        .newerRunInProgress(newerRunInProgress)
        .releaseFile(string(newest.get("testFileName")))
        .totalTestsRun(nothingCompleted ? null : integer(newest.get("totalTestsRun")))
        .totalFailures(failures)
        .totalWarnings(nothingCompleted ? null : integer(newest.get("totalWarnings")))
        .previousTotalFailures(previousFailures)
        .failuresChange(
            failures == null || previousFailures == null ? null : failures - previousFailures)
        .reportUrl(reportUrl(newest))
        .lastRunAt(lastRunAt == null ? null : lastRunAt.toString())
        .lastSuccessfulRunAt(lastSuccessfulRunAt(completed))
        .hoursSinceLastRun(hoursSince)
        .build();
  }

  /**
   * One run's report, exactly as RVF returns it.
   *
   * <p>Passed through rather than parsed here. The browser cannot fetch it itself - the NCTS token
   * never leaves the server - but it can read it perfectly well once it arrives, and keeping the
   * shape knowledge in the page that draws it means a change to what is displayed does not need a
   * change to a Java record, a DTO and a TypeScript interface in step.
   */
  public String getReport(String runId, String storageLocation) {
    if (!isConfigured()) {
      return null;
    }
    return readRaw("/result/{runId}", runId, storageLocation, null);
  }

  /**
   * Every failing row for a run or one assertion, as RVF returns it.
   *
   * <p>Also passed through. Naming the affected concepts is the one thing the browser cannot do for
   * itself, and that has its own endpoint rather than being folded in here.
   */
  public String getFailuresRaw(String runId, String storageLocation, String assertionId) {
    if (!isConfigured()) {
      return null;
    }
    return readRaw("/result/{runId}/failures", runId, storageLocation, assertionId);
  }

  private String readRaw(String path, String runId, String storageLocation, String assertionId) {
    boolean usePrimary = primaryIsConfigured();
    WebClient client = usePrimary ? rvfApiClient : rvfFallbackApiClient;
    String url = usePrimary ? rvfApiUrl : rvfFallbackApiUrl;

    WebClient.RequestHeadersSpec<?> request =
        client
            .get()
            .uri(
                uriBuilder -> {
                  uriBuilder.path(path).queryParam("storageLocation", storageLocation);
                  if (assertionId != null && !assertionId.isBlank()) {
                    uriBuilder.queryParam("assertionId", assertionId);
                  }
                  return uriBuilder.build(runId);
                });

    if (usePrimary) {
      String token = token();
      if (token == null) {
        return null;
      }
      request = request.header("Authorization", "Bearer " + token);
    }

    try {
      return request.retrieve().bodyToMono(String.class).timeout(reportTimeout).block();
    } catch (Exception e) {
      log.warning("Could not read " + path + " for run " + runId + " from " + url + ": " + e);
      return null;
    }
  }

  /**
   * Which assertion groups each assertion belongs to, keyed by lower-case UUID.
   *
   * <p>A report never says. It carries an assertion's UUID, type and category, and RVF's results
   * are keyed on the UUID alone, so group membership has to be resolved from the corpus. {@code GET
   * /assertions} is the only endpoint that carries it - the group listing omits its members - so
   * this is one call for the whole corpus rather than one per group.
   *
   * <p>Membership is fixed when a corpus is published, so this describes the corpus as it stands
   * now and not necessarily the one an older run executed. A label here is derived, never reported.
   * An empty map is a normal answer: an unlabelled failure is still a failure worth reading, and a
   * corpus that could not be fetched must not turn a report into an error.
   */
  @Cacheable(CacheConstants.RVF_ASSERTION_GROUPS_CACHE)
  public Map<String, List<String>> getAssertionGroups() {
    if (!isConfigured()) {
      return Map.of();
    }

    boolean usePrimary = primaryIsConfigured();
    WebClient client = usePrimary ? rvfApiClient : rvfFallbackApiClient;

    WebClient.RequestHeadersSpec<?> request = client.get().uri("/assertions");
    if (usePrimary) {
      String token = token();
      if (token == null) {
        return Map.of();
      }
      request = request.header("Authorization", "Bearer " + token);
    }

    try {
      List<Map<String, Object>> assertions =
          request
              .retrieve()
              .bodyToMono(new ParameterizedTypeReference<List<Map<String, Object>>>() {})
              .timeout(reportTimeout)
              .block();

      if (assertions == null) {
        return Map.of();
      }

      Map<String, List<String>> groups = new java.util.LinkedHashMap<>();
      for (Map<String, Object> assertion : assertions) {
        String uuid = string(assertion.get("uuid"));
        if (uuid == null || uuid.isBlank()) {
          continue;
        }
        // An assertion in no group is kept with an empty list: "in no group" and "not in the
        // corpus we fetched" are different facts, and only the second is a reason to doubt the map.
        groups.put(
            uuid.trim().toLowerCase(),
            assertion.get("groups") instanceof List<?> list
                ? list.stream().filter(java.util.Objects::nonNull).map(Object::toString).toList()
                : List.of());
      }
      return groups;
    } catch (Exception e) {
      log.warning("Could not read the RVF assertion corpus: " + e.getMessage());
      return Map.of();
    }
  }

  /**
   * Fully specified names for concepts, from the authoring branch.
   *
   * <p>The one thing the page cannot do for itself: RVF names a concept only on its Drools and MRCM
   * rows and never in the failure archive, and the browser has no route to Snowstorm that carries
   * the right branch and caching.
   *
   * <p>These are names as the authoring branch has them now, not as the validated build had them. A
   * concept added since the build comes back absent, and one renamed since comes back under its
   * current name - which matters most where an assertion is about the name itself.
   */
  public Map<String, String> getConceptNames(Set<String> conceptIds) {
    if (conceptIds == null || conceptIds.isEmpty()) {
      return Map.of();
    }
    try {
      return snowstormClient.getConceptsById(defaultBranch, conceptIds).stream()
          .filter(concept -> concept.getConceptId() != null && concept.getFsn() != null)
          .collect(
              java.util.stream.Collectors.toMap(
                  SnowstormConceptMini::getConceptId,
                  concept -> concept.getFsn().getTerm(),
                  (first, second) -> first));
    } catch (Exception e) {
      log.warning("Could not name the affected concepts: " + e.getMessage());
      return Map.of();
    }
  }

  /**
   * The CSV of every failing row, as RVF generates it.
   *
   * <p>Passed through rather than built here: RVF already writes this format, and an export can run
   * to hundreds of megabytes, which is not worth assembling in memory on the way past. The concept
   * names are missing from it for the same reason they are missing from the rows - but this is the
   * complete list, which is what a download is for.
   */
  public byte[] getFailuresCsv(String runId, String storageLocation, String assertionId) {
    if (!isConfigured()) {
      return null;
    }

    boolean usePrimary = primaryIsConfigured();
    WebClient client = usePrimary ? rvfApiClient : rvfFallbackApiClient;

    WebClient.RequestHeadersSpec<?> request =
        client
            .get()
            .uri(
                uriBuilder -> {
                  uriBuilder
                      .path("/result/{runId}/failures")
                      .queryParam("storageLocation", storageLocation)
                      .queryParam("format", "csv");
                  if (assertionId != null && !assertionId.isBlank()) {
                    uriBuilder.queryParam("assertionId", assertionId);
                  }
                  return uriBuilder.build(runId);
                });

    if (usePrimary) {
      String token = token();
      if (token == null) {
        return null;
      }
      request = request.header("Authorization", "Bearer " + token);
    }

    try {
      return request.retrieve().bodyToMono(byte[].class).timeout(reportTimeout).block();
    } catch (Exception e) {
      log.warning("Could not export failures for run " + runId + ": " + e.getMessage());
      return null;
    }
  }

  /**
   * Recent runs, newest first, for the build list on the report page.
   *
   * <p>Not cached: the page is opened deliberately and a stale list there is more annoying than a
   * second's wait, where the header indicator is polled constantly and must not be.
   */
  public List<RvfRun> listRuns(int limit) {
    if (!isConfigured()) {
      return List.of();
    }

    List<Map<String, Object>> runs = getRuns();
    if (runs == null) {
      // A server that cannot list its runs still has one worth showing: the Authoring Platform
      // knows the id of the validation it started, which is the only route to a report on
      // SNOMED International's RVF. Without this the page is empty while the header indicator,
      // reading the same validation, shows a result - which reads as the page being broken.
      return runListUnsupported ? projectValidationAsRun() : List.of();
    }

    return runs.stream()
        .sorted(
            Comparator.comparingLong(
                    (Map<String, Object> run) -> epochMillisOrZero(run.get("lastModified")))
                .reversed())
        .limit(Math.max(1, limit))
        .map(this::toRun)
        .toList();
  }

  /**
   * The configured project's validation, shaped as a run so the page can show it.
   *
   * <p>The id and storage location come out of the {@code rvfUrl} the Authoring Platform supplies,
   * because that is the only place they appear - the validation response itself does not break them
   * out, and RVF will not return a report without both.
   */
  private List<RvfRun> projectValidationAsRun() {
    RvfBuild validation = getProjectValidation();
    if (validation == null || validation.getReportUrl() == null) {
      return List.of();
    }

    Matcher matcher = REPORT_URL.matcher(validation.getReportUrl());
    if (!matcher.find()) {
      log.info("Could not read a run id from the validation report URL for " + fallbackProjectKey);
      return List.of();
    }

    return List.of(
        new RvfRun(
            matcher.group(1),
            java.net.URLDecoder.decode(matcher.group(2), StandardCharsets.UTF_8),
            validation.getReleaseFile(),
            validation.getState(),
            "PROJECT",
            fallbackProjectKey,
            null,
            validation.getLastRunAt(),
            validation.getTotalTestsRun(),
            validation.getTotalFailures(),
            validation.getTotalWarnings(),
            validation.getSeverity()));
  }

  private RvfRun toRun(Map<String, Object> run) {
    Instant finishedAt = finishedAt(run);
    Long hoursSince =
        finishedAt == null ? null : ChronoUnit.HOURS.between(finishedAt, Instant.now());
    boolean daily = isDailyBuild(run);
    Integer failures = hasCompleted(run) ? integer(run.get("totalFailures")) : null;

    Outcome outcome = hasCompleted(run) ? outcomeOf(failures) : Outcome.NO_RESULT;

    return new RvfRun(
        string(run.get("runId")),
        string(run.get("storageLocation")),
        string(run.get("testFileName")),
        string(run.get("state")),
        daily ? "DAILY" : isReleaseBuild(run) ? "RELEASE" : "OTHER",
        string(run.get("groups")),
        string(run.get("startTime")),
        finishedAt == null ? null : finishedAt.toString(),
        integer(run.get("totalTestsRun")),
        failures,
        integer(run.get("totalWarnings")),
        worse(severityOfResult(outcome), severityOfAge(hoursSince, daily)));
  }

  /**
   * Colour for the indicator as a whole - the worst of the builds reported.
   *
   * <p>A build that was looked for and not found counts as amber. Leaving it out would let the
   * badge go green on the strength of having found nothing, which is exactly the state a server
   * whose packages are named differently lands in.
   */
  private Severity overallSeverity(RvfBuild... builds) {
    Severity worst = Severity.GREEN;
    for (RvfBuild build : builds) {
      worst = worse(worst, build == null ? Severity.AMBER : build.getSeverity());
    }
    return worst;
  }

  /** Whether a run finished and so has figures to read. */
  private boolean hasCompleted(Map<String, Object> run) {
    return "COMPLETE".equalsIgnoreCase(string(run.get("state")))
        && integer(run.get("totalFailures")) != null;
  }

  private Outcome outcomeOf(Integer failures) {
    if (failures == null) {
      return Outcome.UNKNOWN;
    }
    return failures == 0 ? Outcome.SUCCESS : Outcome.FAILURES;
  }

  /** Failing assertions are red; a run that produced no result at all is amber. */
  private Severity severityOfResult(Outcome outcome) {
    return switch (outcome) {
      case SUCCESS -> Severity.GREEN;
      case FAILURES -> Severity.RED;
      case NO_RESULT, UNKNOWN -> Severity.AMBER;
    };
  }

  /**
   * How old a run may get before it stops describing current content.
   *
   * <p>Measured in hours rather than whole days, which rounds a missed night away: a daily build at
   * 30 hours has already skipped one. Release runs get their own, far longer limits - sharing the
   * daily's would leave the indicator red for most of the gap between releases.
   */
  private Severity severityOfAge(Long hoursSince, boolean daily) {
    if (hoursSince == null) {
      return Severity.AMBER;
    }
    long amberAfter = daily ? dailyAmberAfterHours : releaseAmberAfterDays * 24;
    long redAfter = daily ? dailyRedAfterHours : releaseRedAfterDays * 24;
    if (hoursSince >= redAfter) {
      return Severity.RED;
    }
    return hoursSince >= amberAfter ? Severity.AMBER : Severity.GREEN;
  }

  private static Severity worse(Severity a, Severity b) {
    return a.ordinal() >= b.ordinal() ? a : b;
  }

  private long epochMillisOrZero(Object value) {
    return value instanceof Number millis ? millis.longValue() : 0L;
  }

  /** The newest completed run with nothing failing, or null if none did in the window read. */
  private String lastSuccessfulRunAt(List<Map<String, Object>> completed) {
    return completed.stream()
        .filter(run -> Integer.valueOf(0).equals(integer(run.get("totalFailures"))))
        .map(this::finishedAt)
        .filter(java.util.Objects::nonNull)
        .findFirst()
        .map(Instant::toString)
        .orElse(null);
  }

  /**
   * When a run finished, from {@code lastModified}.
   *
   * <p>Deliberately not {@code endTime}: that is a locale-formatted string - "Nov 16, 2026, 8:19:50
   * PM" - with no timezone in it. It is UTC, but nothing in the value says so, and anything parsing
   * it has to guess. {@code lastModified} is epoch milliseconds and needs no guessing.
   */
  private Instant finishedAt(Map<String, Object> run) {
    Object lastModified = run.get("lastModified");
    if (lastModified instanceof Number millis) {
      return Instant.ofEpochMilli(millis.longValue());
    }
    return null;
  }

  /**
   * The run list, or null when neither server could give one.
   *
   * <p>The primary is tried first and the fallback only if it yields nothing, so a deployment that
   * has both configured keeps using the NCTS server while it is up.
   *
   * <p>{@code GET /result} is particular to the NCTS build of RVF. SNOMED International's has no
   * endpoint that lists runs at all - a report there can only be fetched by a run id that nothing
   * hands out - so it answers 404 or 405. That is recorded in {@link #runListUnsupported} rather
   * than treated as a failure, so the UI can stay silent about a server that is perfectly healthy
   * and simply cannot answer the question.
   */
  private List<Map<String, Object>> getRuns() {
    runListUnsupported = false;

    if (primaryIsConfigured()) {
      List<Map<String, Object>> runs = readRuns(rvfApiClient, rvfApiUrl, true);
      if (runs != null) {
        return runs;
      }
    }

    if (fallbackIsConfigured()) {
      // A fresh attempt, so whatever the primary said about itself does not describe the fallback.
      runListUnsupported = false;
      return readRuns(rvfFallbackApiClient, rvfFallbackApiUrl, false);
    }

    return null;
  }

  private List<Map<String, Object>> readRuns(WebClient client, String url, boolean useBearerToken) {
    WebClient.RequestHeadersSpec<?> request =
        client
            .get()
            .uri(uriBuilder -> uriBuilder.path("/result").queryParam("limit", runsToScan).build());

    if (useBearerToken) {
      String token = token();
      if (token == null) {
        return null;
      }
      request = request.header("Authorization", "Bearer " + token);
    }

    try {
      return request
          .retrieve()
          .bodyToMono(new ParameterizedTypeReference<List<Map<String, Object>>>() {})
          .timeout(timeout)
          .block();
    } catch (WebClientResponseException e) {
      if (e.getStatusCode() == HttpStatus.UNAUTHORIZED
          || e.getStatusCode() == HttpStatus.FORBIDDEN) {
        // Revoked or rejected. Dropping it means the next read fetches a fresh one, rather than
        // reporting "unreachable" until the one in hand would have expired anyway.
        clearCachedToken();
        log.warning("RVF rejected the token for " + url + "; it will be fetched again next time");
        return null;
      }
      if (e.getStatusCode() == HttpStatus.NOT_FOUND
          || e.getStatusCode() == HttpStatus.METHOD_NOT_ALLOWED) {
        log.info(
            "RVF server does not list validation runs, so build status is unavailable: " + url);
        runListUnsupported = true;
        return null;
      }
      log.warning("Could not read the RVF run list from " + url + ": " + e.getMessage());
      return null;
    } catch (Exception e) {
      log.warning("Could not read the RVF run list from " + url + ": " + e.getMessage());
      return null;
    }
  }

  private synchronized void clearCachedToken() {
    cachedToken = null;
    cachedTokenExpiry = Instant.EPOCH;
  }

  /** The bearer token, re-fetched only once the one in hand is close to expiring. */
  private synchronized String token() {
    if (cachedToken != null && Instant.now().isBefore(cachedTokenExpiry)) {
      return cachedToken;
    }
    MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
    form.add("grant_type", "client_credentials");
    form.add("client_id", clientId);
    form.add("client_secret", clientSecret);

    try {
      Map<String, Object> response =
          rvfTokenClient
              .post()
              .contentType(MediaType.APPLICATION_FORM_URLENCODED)
              .body(BodyInserters.fromFormData(form))
              .retrieve()
              .bodyToMono(new ParameterizedTypeReference<Map<String, Object>>() {})
              .timeout(timeout)
              .block();

      if (response == null || response.get("access_token") == null) {
        log.warning("RVF token request returned no access token");
        return null;
      }

      cachedToken = string(response.get("access_token"));
      Integer expiresIn = integer(response.get("expires_in"));
      cachedTokenExpiry =
          Instant.now().plusSeconds(expiresIn == null ? 60 : expiresIn).minus(TOKEN_EXPIRY_MARGIN);
      return cachedToken;
    } catch (Exception e) {
      log.warning("Could not get an RVF token: " + e.getMessage());
      return null;
    }
  }

  private static String string(Object value) {
    return value == null ? null : value.toString();
  }

  private static Integer integer(Object value) {
    return value instanceof Number number ? number.intValue() : null;
  }
}
