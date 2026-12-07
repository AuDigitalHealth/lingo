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
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Expiry;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.extern.java.Log;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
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

  /** The furthest back {@link #failingSince} will count, whatever depth it is asked for. */
  private static final int MAX_FAILING_SINCE_RUNS = 30;

  /** How many runs' failing assertions are remembered: a few weeks of nightly and release runs. */
  private static final int FAILING_BY_RUN_ENTRIES = 200;

  /** Reports read at once, across the whole client. */
  private static final int PARALLEL_REPORT_READS = 4;

  /**
   * Newest runs {@link #warmFailingSince} reads ahead - the strip's ten, plus one so the oldest of
   * them still has the run before it for its history.
   */
  private static final int WARM_RUNS = 11;

  /**
   * Runs {@link #failingAssertionsAsync} reads on; never closed, as the client lives for the app.
   */
  private final ExecutorService reportReader = Executors.newVirtualThreadPerTaskExecutor();

  private final Semaphore reportReads = new Semaphore(PARALLEL_REPORT_READS);

  private static final String RUN_LIST_KEY = "runs";

  /**
   * How long the run list and reports are kept. RVF builds once a day, so these are long: an hour
   * for the run list, a day for a finished run's report, which never changes. A report fetched
   * while its run is still going is kept only two minutes, because it does.
   */
  private static final Duration RUN_LIST_TTL = Duration.ofHours(1);

  private static final Duration FINISHED_REPORT_TTL = Duration.ofHours(24);
  private static final Duration RUNNING_REPORT_TTL = Duration.ofMinutes(2);

  /**
   * How much report text is kept, in characters - about a dozen typical reports, the strip's worth.
   * Bounded by size rather than count because one report can run to a few megabytes.
   */
  private static final long REPORT_CACHE_CHARACTERS = 64L * 1024 * 1024;

  /** The server's run list - see {@link #getRuns()}. */
  private final Cache<String, List<Map<String, Object>>> runListCache =
      Caffeine.newBuilder().expireAfterWrite(RUN_LIST_TTL).maximumSize(1).build();

  /** Whole reports - see {@link #getReport}. */
  private final Cache<String, CachedReport> reportCache =
      Caffeine.newBuilder()
          .expireAfter(
              Expiry.<String, CachedReport>creating(
                  (key, report) -> report.finished() ? FINISHED_REPORT_TTL : RUNNING_REPORT_TTL))
          .maximumWeight(REPORT_CACHE_CHARACTERS)
          .weigher((String key, CachedReport report) -> report.body().length())
          .build();

  /** A report as kept, with whether its run had finished, which decides how long it is kept. */
  private record CachedReport(String body, boolean finished) {}

  /** Reads under way, by the same key as {@link #failingByRun}, so none is started twice. */
  private final Map<String, CompletableFuture<Optional<RunFindings>>> reading =
      new ConcurrentHashMap<>();

  private static final ObjectMapper JSON = new ObjectMapper();

  /** The UUIDs each completed run failed, by source, run id and storage location. */
  private final Map<String, RunFindings> failingByRun =
      Collections.synchronizedMap(
          new LinkedHashMap<>(64, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, RunFindings> eldest) {
              return size() > FAILING_BY_RUN_ENTRIES;
            }
          });

  private static final String AUTHORIZATION = "Authorization";
  private static final String BEARER_PREFIX = "Bearer ";

  // Field names in RVF's run and report JSON.
  private static final String TOTAL_FAILURES = "totalFailures";
  private static final String TOTAL_TESTS_RUN = "totalTestsRun";
  private static final String TOTAL_WARNINGS = "totalWarnings";
  private static final String TEST_FILE_NAME = "testFileName";
  private static final String STORAGE_LOCATION = "storageLocation";
  private static final String LAST_MODIFIED = "lastModified";
  private static final String STATE = "state";
  private static final String RUN_CHANNEL = "runChannel";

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
  private final WebClient rvfSiApiClient;
  private final WebClient authoringPlatformApiClient;
  private final WebClient rvfTokenClient;
  private final String rvfApiUrl;
  private final String rvfSiApiUrl;

  /**
   * The Authoring Platform projects whose validation the SI tab shows, in the order it shows them.
   *
   * <p>Read from {@code ihtsdo.rvf.si.project} as a comma-separated list. An entry may be written
   * as a path - {@code AU/AUAMT} - to say where the project sits; the AP knows a project only by
   * its own key, which is the last part. A project that has no validation on the AP is left out, so
   * listing one that is not there yet leaves the tab as it was.
   */
  private final List<String> siProjectKeys;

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

  /**
   * The run channels that mark each kind of run, lower case. A run that carries a channel is sorted
   * by it alone; the package-name markers above are only for runs submitted before RVF had them.
   */
  private final Set<String> dailyChannels;

  private final Set<String> releaseChannels;
  private final Set<String> customChannels;

  /**
   * Which sources this deployment offers, in the order the page should present them.
   *
   * <p>Deployment-specific rather than derived: AMT validates a daily build, a production package,
   * custom runs and the project at SNOMED International, where NMPC has only the last of those.
   * Left empty it falls back to everything the addresses support, so a deployment that has not been
   * told about this property keeps working.
   */
  private final List<RvfSource> configuredSources;

  /** Set when the server answered that it has no run list, as distinct from not answering. */
  private volatile boolean runListUnsupported;

  private String cachedToken;
  private Instant cachedTokenExpiry = Instant.EPOCH;

  RvfBuildStatusClient(
      SnowstormClient snowstormClient,
      @Value("${ihtsdo.ap.defaultBranch}") String defaultBranch,
      @Qualifier("rvfApiClient") WebClient rvfApiClient,
      @Qualifier("rvfTokenClient") WebClient rvfTokenClient,
      @Qualifier("rvfSiApiClient") WebClient rvfSiApiClient,
      @Qualifier("authoringPlatformApiClient") WebClient authoringPlatformApiClient,
      @Value("${ihtsdo.rvf.api.url:}") String rvfApiUrl,
      @Value("${ihtsdo.rvf.si.api.url:${ihtsdo.rvf.fallback.api.url:}}") String rvfSiApiUrl,
      @Value("${ihtsdo.rvf.si.project:${ihtsdo.rvf.fallback.project:${ihtsdo.ap.projectKey:}}}")
          String siProjectKey,
      @Value("${ihtsdo.rvf.oauth2.token-uri:}") String tokenUri,
      @Value("${ihtsdo.rvf.oauth2.client-id:}") String clientId,
      @Value("${ihtsdo.rvf.oauth2.client-secret:}") String clientSecret,
      @Value("${ihtsdo.rvf.daily-amber-after-hours:30}") long dailyAmberAfterHours,
      @Value("${ihtsdo.rvf.daily-red-after-hours:72}") long dailyRedAfterHours,
      @Value("${ihtsdo.rvf.release-amber-after-days:30}") long releaseAmberAfterDays,
      @Value("${ihtsdo.rvf.release-red-after-days:35}") long releaseRedAfterDays,
      @Value("${ihtsdo.rvf.runs-to-scan:50}") int runsToScan,
      @Value("${ihtsdo.rvf.timeout-seconds:15}") long timeoutSeconds,
      @Value("${ihtsdo.rvf.report-timeout-seconds:30}") long reportTimeoutSeconds,
      @Value("${ihtsdo.rvf.instances-per-assertion:20}") int instancesPerAssertion,
      @Value("${ihtsdo.rvf.daily-build-marker:DAILYBUILD}") String dailyBuildMarker,
      @Value("${ihtsdo.rvf.release-build-marker:PRODUCTION}") String releaseBuildMarker,
      @Value("${ihtsdo.rvf.daily-channels:daily}") String dailyChannels,
      @Value("${ihtsdo.rvf.release-channels:prod,production}") String releaseChannels,
      @Value("${ihtsdo.rvf.custom-channels:custom}") String customChannels,
      @Value("${ihtsdo.rvf.sources:}") String sources) {
    this.snowstormClient = snowstormClient;
    this.defaultBranch = defaultBranch;
    this.rvfApiClient = rvfApiClient;
    this.rvfSiApiClient = rvfSiApiClient;
    this.authoringPlatformApiClient = authoringPlatformApiClient;
    this.rvfTokenClient = rvfTokenClient;
    this.rvfApiUrl = rvfApiUrl;
    this.rvfSiApiUrl = rvfSiApiUrl;
    this.siProjectKeys =
        isBlank(siProjectKey)
            ? List.of()
            : Stream.of(siProjectKey.split(","))
                .map(RvfBuildStatusClient::projectKeyOf)
                .filter(key -> !key.isEmpty())
                .distinct()
                .toList();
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
    this.dailyChannels = channelSet(dailyChannels);
    this.releaseChannels = channelSet(releaseChannels);
    this.customChannels = channelSet(customChannels);
    this.configuredSources =
        isBlank(sources)
            ? List.of()
            : Stream.of(sources.split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .map(RvfBuildStatusClient::configuredSource)
                .flatMap(Optional::stream)
                .distinct()
                .toList();
  }

  /** A comma-separated list of run channels, trimmed and lower-cased for matching. */
  private static Set<String> channelSet(String channels) {
    return isBlank(channels)
        ? Set.of()
        : Stream.of(channels.split(","))
            .map(value -> value.trim().toLowerCase(Locale.ROOT))
            .filter(value -> !value.isEmpty())
            .collect(Collectors.toUnmodifiableSet());
  }

  /** The AP project key in one {@code ihtsdo.rvf.si.project} entry: its last path segment. */
  private static String projectKeyOf(String entry) {
    String trimmed = entry.trim();
    while (trimmed.endsWith("/")) {
      trimmed = trimmed.substring(0, trimmed.length() - 1);
    }
    return trimmed.substring(trimmed.lastIndexOf('/') + 1).trim();
  }

  /**
   * One name from {@code ihtsdo.rvf.sources}, read strictly.
   *
   * <p>Not {@link RvfSource#of}, which turns anything it does not know into the daily build - right
   * for a request parameter, wrong here, where a misspelt name would quietly swap the tab the
   * deployment asked for for a daily build tab.
   */
  private static Optional<RvfSource> configuredSource(String name) {
    try {
      return Optional.of(RvfSource.valueOf(name.toUpperCase()));
    } catch (IllegalArgumentException e) {
      log.warning("Ignoring unknown source '" + name + "' in ihtsdo.rvf.sources");
      return Optional.empty();
    }
  }

  /**
   * The sources this deployment can actually show, in presentation order.
   *
   * <p>What is configured, narrowed to what the addresses support: naming a source that has no
   * server behind it would put a tab on the page that can only ever be empty. An empty answer means
   * Release Validation has nothing to show at all.
   */
  public List<RvfSource> availableSources() {
    List<RvfSource> wanted =
        configuredSources.isEmpty() ? List.of(RvfSource.values()) : configuredSources;
    return wanted.stream().filter(this::supports).toList();
  }

  /**
   * DAILY_BUILD, PRODUCTION_BUILD and CUSTOM_BUILD are the NCTS server's run list, so they need its
   * address and credentials. SI_VALIDATION is reached through the SI address, which is the only one
   * that serves its reports.
   */
  private boolean supports(RvfSource source) {
    return source.isSiServer() ? siIsConfigured() : primaryIsConfigured();
  }

  @Cacheable(CacheConstants.RVF_BUILD_STATUS_CACHE)
  public RvfBuildStatus getStatus() {
    if (!isConfigured()) {
      // Nothing set up, so there is nothing to report as good or bad, and the UI shows no
      // indicator at all.
      return RvfBuildStatus.builder().configured(false).build();
    }

    Optional<List<Map<String, Object>>> readable = getRuns();
    if (readable.isEmpty()) {
      // A server that said it has no run list did answer, so it is reachable - it simply cannot
      // report this. Anything else means we got nothing back at all.
      boolean answered = runListUnsupported;

      // SNOMED International's RVF is in that position, and the Authoring Platform is the way
      // round it: having started the run itself, the AP knows the run id, so it can hand over a
      // report the server would otherwise never give up.
      // The indicator has room for one, so it is the first configured project that has one.
      Map.Entry<String, RvfBuild> projectValidation = answered ? firstProjectValidation() : null;
      RvfBuild project = projectValidation == null ? null : projectValidation.getValue();

      return RvfBuildStatus.builder()
          .configured(true)
          .reachable(answered)
          .runListSupported(false)
          .project(project)
          .projectKey(projectValidation == null ? null : projectValidation.getKey())
          .severity(overallSeverity(project))
          .build();
    }
    List<Map<String, Object>> runs = readable.get();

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

  /** The first configured project, in configured order, that has a validation to show. */
  private Map.Entry<String, RvfBuild> firstProjectValidation() {
    for (String key : siProjectKeys) {
      RvfBuild validation = getProjectValidation(key);
      if (validation != null) {
        return Map.entry(key, validation);
      }
    }
    return null;
  }

  /**
   * One project's validation, read from the Authoring Platform.
   *
   * <p>Returns null when the AP cannot be reached, does not know the project, or validation has
   * never been triggered - the last of which is ordinary rather than a fault, and must not read as
   * one. The AP embeds the whole RVF report, so the counts come back without a second call.
   */
  private RvfBuild getProjectValidation(String siProjectKey) {

    Map<String, Object> validation;
    try {
      validation =
          authoringPlatformApiClient
              .get()
              .uri("/projects/{project}/validation", siProjectKey)
              .retrieve()
              .bodyToMono(new ParameterizedTypeReference<Map<String, Object>>() {})
              .timeout(timeout)
              .block();
    } catch (WebClientResponseException.NotFound e) {
      // A project this AP does not have. Listing one ahead of its being set up is allowed, so this
      // is not worth a warning on every page load.
      log.fine("No project " + siProjectKey + " on the Authoring Platform");
      return null;
    } catch (Exception e) {
      log.warning("Could not read validation for project " + siProjectKey + ": " + e.getMessage());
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
    Integer failures = integer(testResult.get(TOTAL_FAILURES));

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
        .totalTestsRun(integer(testResult.get(TOTAL_TESTS_RUN)))
        .totalFailures(failures)
        .totalWarnings(integer(testResult.get(TOTAL_WARNINGS)))
        .reportUrl(string(validation.get("rvfUrl")))
        .lastRunAt(finishedAt == null ? null : finishedAt.toString())
        .hoursSinceLastRun(hoursSince)
        .build();
  }

  /** Empty where the validation carries no test result yet; every count then reads as null. */
  @SuppressWarnings("unchecked")
  private Map<String, Object> testResultOf(Map<String, Object> validation) {
    Object report = validation.get("report");
    if (!(report instanceof Map<?, ?> reportMap)) {
      return Map.of();
    }
    Object result = ((Map<String, Object>) reportMap).get("rvfValidationResult");
    if (!(result instanceof Map<?, ?> resultMap)) {
      return Map.of();
    }
    Object testResult = ((Map<String, Object>) resultMap).get("TestResult");
    return testResult instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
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
        ? string(((Map<String, Object>) c).get(TEST_FILE_NAME))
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
    String storageLocation = string(run.get(STORAGE_LOCATION));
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
   * needs a complete set of Keycloak client credentials. The other is SNOMED International's, which
   * takes the IMS cookie every other client here already carries, so an address is all it needs.
   *
   * <p>A half-filled credential set leaves the primary unusable rather than silently falling back,
   * so a typo is reported as misconfiguration instead of quietly changing which server answers.
   */
  public boolean isConfigured() {
    return primaryIsConfigured() || siIsConfigured();
  }

  private boolean primaryIsConfigured() {
    return !isBlank(rvfApiUrl)
        && Stream.of(tokenUri, clientId, clientSecret).noneMatch(RvfBuildStatusClient::isBlank);
  }

  private boolean siIsConfigured() {
    return !isBlank(rvfSiApiUrl);
  }

  private static boolean isBlank(String value) {
    return value == null || value.isBlank();
  }

  /** Which body of runs on the NCTS server a run belongs to. */
  private enum RunKind {
    DAILY,
    RELEASE,
    CUSTOM,
    /** One-off and test runs that fit none of the others, which are not shown anywhere. */
    OTHER
  }

  /**
   * Sorts a run by the channel its submitter gave it, or by its package name where it has none.
   *
   * <p>The channel wins because it says what the run was for, where the package name only says what
   * was validated: a custom run is usually against the daily build's package, so by name it passes
   * for a nightly run, and it moved the daily build's status with it. A channel that is none of the
   * configured ones is OTHER, whatever the package - the submitter said it is something else.
   *
   * <p>Runs submitted before RVF had channels carry none, so the package-name markers still sort
   * those: the daily is {@code ..._DAILYBUILD_BETA_...} where a release run is {@code
   * ..._PRODUCTION_...}. Matched on each marker rather than as "anything that is not a daily": the
   * run list also holds one-off and test runs - a {@code SnomedCT_test1_INT_20140131.zip} sits in
   * there - and treating those as the release build let a years-old test turn the whole indicator
   * red. Nothing in a package name says custom, so only a channel makes a run one.
   */
  private RunKind kindOf(Map<String, Object> run) {
    String channel = string(run.get(RUN_CHANNEL));
    if (!isBlank(channel)) {
      String normalised = channel.trim().toLowerCase(Locale.ROOT);
      if (dailyChannels.contains(normalised)) {
        return RunKind.DAILY;
      }
      if (releaseChannels.contains(normalised)) {
        return RunKind.RELEASE;
      }
      return customChannels.contains(normalised) ? RunKind.CUSTOM : RunKind.OTHER;
    }
    if (packageNameContains(run, dailyBuildMarker)) {
      return RunKind.DAILY;
    }
    return packageNameContains(run, releaseBuildMarker) ? RunKind.RELEASE : RunKind.OTHER;
  }

  private boolean isDailyBuild(Map<String, Object> run) {
    return kindOf(run) == RunKind.DAILY;
  }

  private boolean isReleaseBuild(Map<String, Object> run) {
    return kindOf(run) == RunKind.RELEASE;
  }

  /** Whether a run belongs to one of the NCTS server's sources. */
  private boolean belongsTo(Map<String, Object> run, RvfSource source) {
    RunKind kind = kindOf(run);
    return switch (source) {
      case DAILY_BUILD -> kind == RunKind.DAILY;
      case PRODUCTION_BUILD -> kind == RunKind.RELEASE;
      case CUSTOM_BUILD -> kind == RunKind.CUSTOM;
      case SI_VALIDATION -> false;
    };
  }

  private boolean packageNameContains(Map<String, Object> run, String marker) {
    String file = string(run.get(TEST_FILE_NAME));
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
                        (Map<String, Object> run) -> epochMillisOrZero(run.get(LAST_MODIFIED)))
                    .reversed())
            .toList();

    List<Map<String, Object>> completed = ordered.stream().filter(this::hasCompleted).toList();
    boolean newerRunInProgress = !completed.isEmpty() && completed.get(0) != ordered.get(0);
    boolean nothingCompleted = completed.isEmpty();
    Map<String, Object> newest = nothingCompleted ? ordered.get(0) : completed.get(0);

    Instant lastRunAt = finishedAt(newest);
    Long hoursSince = lastRunAt == null ? null : ChronoUnit.HOURS.between(lastRunAt, Instant.now());

    Integer failures = nothingCompleted ? null : integer(newest.get(TOTAL_FAILURES));
    // The previous *completed* run: one that failed or is still going carries no count to compare.
    Integer previousFailures =
        completed.size() > 1 ? integer(completed.get(1).get(TOTAL_FAILURES)) : null;

    Outcome outcome = nothingCompleted ? Outcome.NO_RESULT : outcomeOf(failures);
    Severity resultSeverity = severityOfResult(outcome);
    Severity ageSeverity = severityOfAge(hoursSince, daily);

    return RvfBuild.builder()
        .outcome(outcome)
        .resultSeverity(resultSeverity)
        .ageSeverity(ageSeverity)
        .severity(worse(resultSeverity, ageSeverity))
        .state(string(newest.get(STATE)))
        .newerRunInProgress(newerRunInProgress)
        .releaseFile(string(newest.get(TEST_FILE_NAME)))
        .totalTestsRun(nothingCompleted ? null : integer(newest.get(TOTAL_TESTS_RUN)))
        .totalFailures(failures)
        .totalWarnings(nothingCompleted ? null : integer(newest.get(TOTAL_WARNINGS)))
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
  public String getReport(String runId, String storageLocation, RvfSource source) {
    if (!isConfigured()) {
      return null;
    }
    // Kept, because the same report is asked for several times in a few seconds: the failing-since
    // warm-up reads it, then the page asks for it as the build it is opening, and again as the
    // previous build behind the next one. Caffeine's get also makes a request that arrives while
    // the same report is being read wait for that read rather than start another. Keyed by server
    // as well as run, since the two servers' run ids are separate numbering. A read that failed
    // answers null, which is not kept, so the next asking tries again.
    //
    // How long is decided by whether the run had finished, as the run list says - a finished run's
    // report never changes. A run the list does not show finished, SI's included, is kept briefly.
    String key = (source.isSiServer() ? "si" : "ncts") + "|" + runId + "|" + storageLocation;
    CachedReport report =
        reportCache.get(
            key,
            k -> {
              String body = readRaw("/result/{runId}", runId, storageLocation, null, source);
              return body == null ? null : new CachedReport(body, isFinished(runId));
            });
    return report == null ? null : report.body();
  }

  /** Whether the run list, as last read, shows this run finished. Never asks RVF itself. */
  private boolean isFinished(String runId) {
    List<Map<String, Object>> runs = runListCache.getIfPresent(RUN_LIST_KEY);
    return runs != null
        && runs.stream()
            .anyMatch(run -> runId.equals(string(run.get("runId"))) && hasCompleted(run));
  }

  /**
   * Every failing row for a run or one assertion, as RVF returns it.
   *
   * <p>Also passed through. Naming the affected concepts is the one thing the browser cannot do for
   * itself, and that has its own endpoint rather than being folded in here.
   */
  public String getFailuresRaw(
      String runId, String storageLocation, String assertionId, RvfSource source) {
    if (!isConfigured()) {
      return null;
    }
    return readRaw("/result/{runId}/failures", runId, storageLocation, assertionId, source);
  }

  private String readRaw(
      String path, String runId, String storageLocation, String assertionId, RvfSource source) {
    // The source decides the server, not which happens to be configured. A deployment can have
    // both, and an SI run id fetched from the NCTS server is a 404 at best.
    boolean usePrimary = !source.isSiServer() && primaryIsConfigured();
    WebClient client = usePrimary ? rvfApiClient : rvfSiApiClient;
    String url = usePrimary ? rvfApiUrl : rvfSiApiUrl;

    WebClient.RequestHeadersSpec<?> request =
        client
            .get()
            .uri(
                uriBuilder -> {
                  uriBuilder.path(path).queryParam(STORAGE_LOCATION, storageLocation);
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
      request = request.header(AUTHORIZATION, BEARER_PREFIX + token);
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
    WebClient client = usePrimary ? rvfApiClient : rvfSiApiClient;

    WebClient.RequestHeadersSpec<?> request = client.get().uri("/assertions");
    if (usePrimary) {
      String token = token();
      if (token == null) {
        return Map.of();
      }
      request = request.header(AUTHORIZATION, BEARER_PREFIX + token);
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
   *
   * <p>Empty where it could not be read at all, which is not the same as an export with no rows.
   */
  public Optional<byte[]> getFailuresCsv(
      String runId, String storageLocation, String assertionId, RvfSource source) {
    if (!isConfigured()) {
      return Optional.empty();
    }

    // As above: the source names the server, because both can be configured at once.
    boolean usePrimary = !source.isSiServer() && primaryIsConfigured();
    WebClient client = usePrimary ? rvfApiClient : rvfSiApiClient;

    WebClient.RequestHeadersSpec<?> request =
        client
            .get()
            .uri(
                uriBuilder -> {
                  uriBuilder
                      .path("/result/{runId}/failures")
                      .queryParam(STORAGE_LOCATION, storageLocation)
                      .queryParam("format", "csv");
                  if (assertionId != null && !assertionId.isBlank()) {
                    uriBuilder.queryParam("assertionId", assertionId);
                  }
                  return uriBuilder.build(runId);
                });

    if (usePrimary) {
      String token = token();
      if (token == null) {
        return Optional.empty();
      }
      request = request.header(AUTHORIZATION, BEARER_PREFIX + token);
    }

    try {
      return Optional.ofNullable(
          request.retrieve().bodyToMono(byte[].class).timeout(reportTimeout).block());
    } catch (Exception e) {
      log.warning("Could not export failures for run " + runId + ": " + e.getMessage());
      return Optional.empty();
    }
  }

  /**
   * Recent runs, newest first, for the build list on the report page.
   *
   * <p>Not cached: the page is opened deliberately and a stale list there is more annoying than a
   * second's wait, where the header indicator is polled constantly and must not be.
   *
   * <p>Kept for callers that only want the daily build, which is what the page opens on.
   */
  public List<RvfRun> listRuns(int limit) {
    return listRuns(limit, RvfSource.DAILY_BUILD);
  }

  /**
   * Recent runs for one source, newest first.
   *
   * <p>DAILY_BUILD, PRODUCTION_BUILD and CUSTOM_BUILD are the same run list told apart by each
   * run's channel - see {@link #kindOf} - so all three are a filter over one call. SI has no run
   * list at all - the Authoring Platform's record of the validation it started is the only route to
   * it - so it answers with one run per configured project that has been validated, and no history
   * behind any of them.
   *
   * <p>A source this deployment does not offer is an empty list rather than an error: the page only
   * shows tabs for what {@link #availableSources()} reports, so asking for another means a stale
   * link or a changed configuration, and an empty tab says that better than a failure.
   */
  public List<RvfRun> listRuns(int limit, RvfSource source) {
    if (!availableSources().contains(source)) {
      return List.of();
    }

    if (source.isSiServer()) {
      return projectValidationsAsRuns();
    }

    return getRuns().orElse(List.of()).stream()
        .filter(run -> belongsTo(run, source))
        .sorted(
            Comparator.comparingLong(
                    (Map<String, Object> run) -> epochMillisOrZero(run.get(LAST_MODIFIED)))
                .reversed())
        .limit(Math.max(1, limit))
        .map(this::toRun)
        .toList();
  }

  /**
   * For each assertion failing in a run, how long it has been failing.
   *
   * <p>RVF has no history of a failure, so this reads back through the earlier completed runs of
   * the same source, one report at a time, until every assertion has been found passing or {@code
   * depth} runs have been counted. A run that cannot be read ends the walk rather than being
   * skipped: skipping it would join two separate streaks into one.
   *
   * <p>What is kept of each report is only the set of assertion UUIDs that failed, cached because a
   * finished run never changes. So the first visit to a build costs up to {@code depth} report
   * reads, and every later one, including the next night's, costs one.
   *
   * <p>Only for a source whose runs form a series - see {@link RvfSource#isSeries()}. SI_VALIDATION
   * has one run per project and nothing to count back through, and custom runs are each against a
   * package of their own, so both answer empty.
   */
  public Map<String, RvfFailingSince> failingSince(String runId, int depth, RvfSource source) {
    return failingSince(runId, depth, source, false);
  }

  /**
   * As {@link #failingSince(String, int, RvfSource)}, for the assertions a run failed or, with
   * {@code warnings}, for the ones it warned on - "failing" then meaning still warning. Both come
   * from the same cached read of each report, so asking for one after the other reads nothing more.
   */
  public Map<String, RvfFailingSince> failingSince(
      String runId, int depth, RvfSource source, boolean warnings) {
    if (!source.isSeries() || !availableSources().contains(source)) {
      return Map.of();
    }

    List<RvfRun> runs = listRuns(runsToScan, source);
    int index = -1;
    for (int i = 0; i < runs.size(); i++) {
      if (runs.get(i).runId().equals(runId)) {
        index = i;
        break;
      }
    }
    if (index < 0) {
      return Map.of();
    }

    RvfRun current = runs.get(index);
    List<RvfRun> earlier =
        runs.subList(index + 1, runs.size()).stream()
            .filter(RvfBuildStatusClient::isCompleted)
            .limit(Math.max(0, Math.min(depth, MAX_FAILING_SINCE_RUNS) - 1L))
            .toList();

    // Every report read up front and side by side, this run's included, rather than one at a time
    // as the walk reaches them. Each is a whole report, seconds apiece, and read in turn they kept
    // the page waiting the sum of them. A failure standing for weeks - most of them - needs every
    // one anyway, so reading a few the walk then stops short of costs little next to that.
    List<RvfRun> toRead = new ArrayList<>(earlier.size() + 1);
    toRead.add(current);
    toRead.addAll(earlier);
    Map<String, Optional<Set<String>>> failedIn = new HashMap<>();
    readFailingAssertions(toRead, source)
        .forEach(
            (id, findings) ->
                failedIn.put(
                    id, findings.map(found -> warnings ? found.warned() : found.failed())));

    Optional<Set<String>> failingNow = failedIn.getOrDefault(current.runId(), Optional.empty());
    if (failingNow.isEmpty()) {
      return Map.of();
    }

    Map<String, RvfRun> since = new HashMap<>();
    Map<String, Integer> count = new HashMap<>();
    Set<String> open = new HashSet<>(failingNow.get());
    for (String uuid : open) {
      since.put(uuid, current);
      count.put(uuid, 1);
    }

    for (RvfRun older : earlier) {
      if (open.isEmpty()) {
        break;
      }
      // Absent only if the read threw outright; either way it could not be read.
      Optional<Set<String>> failedThen = failedIn.getOrDefault(older.runId(), Optional.empty());
      if (failedThen.isEmpty()) {
        break;
      }
      Set<String> failed = failedThen.get();
      open.removeIf(
          uuid -> {
            if (!failed.contains(uuid)) {
              return true;
            }
            since.put(uuid, older);
            count.merge(uuid, 1, Integer::sum);
            return false;
          });
    }

    // Whatever is still open ran into the oldest run looked at, or one that could not be read, so
    // its streak is a lower bound rather than where it started.
    Map<String, RvfFailingSince> result = new HashMap<>();
    for (String uuid : failingNow.get()) {
      RvfRun first = since.get(uuid);
      List<Boolean> history = new ArrayList<>(toRead.size());
      for (RvfRun run : toRead) {
        Optional<Set<String>> failed = failedIn.getOrDefault(run.runId(), Optional.empty());
        history.add(failed.map(set -> set.contains(uuid)).orElse(null));
      }
      result.put(
          uuid,
          new RvfFailingSince(
              first.runId(), first.endTime(), count.get(uuid), open.contains(uuid), history));
    }
    return result;
  }

  private static boolean isCompleted(RvfRun run) {
    return "COMPLETE".equalsIgnoreCase(run.state()) && run.totalFailures() != null;
  }

  /**
   * The UUIDs of the assertions a run failed, or empty where its report could not be read.
   *
   * <p>Only a completed run's answer is cached: one still running can gain failures.
   */
  /**
   * Starts reading the failing assertions of the newest runs in a list, without waiting for them.
   *
   * <p>Called when the page asks for its run list, so the history {@link #failingSince} needs is
   * usually read by the time a build is opened - the page waits for that history before drawing the
   * build, and this is what keeps that wait short. Runs already cached or already being read cost
   * nothing, so asking again as the list refreshes does not read anything twice.
   */
  public void warmFailingSince(List<RvfRun> runs, RvfSource source) {
    if (!source.isSeries() || !availableSources().contains(source)) {
      return;
    }
    SecurityContext context = SecurityContextHolder.getContext();
    runs.stream()
        .filter(RvfBuildStatusClient::isCompleted)
        .limit(WARM_RUNS)
        .forEach(run -> failingAssertionsAsync(run, source, context));
  }

  private Map<String, Optional<RunFindings>> readFailingAssertions(
      List<RvfRun> runs, RvfSource source) {
    SecurityContext context = SecurityContextHolder.getContext();
    Map<String, CompletableFuture<Optional<RunFindings>>> pending = new HashMap<>();
    for (RvfRun run : runs) {
      pending.put(run.runId(), failingAssertionsAsync(run, source, context));
    }
    Map<String, Optional<RunFindings>> answers = new HashMap<>();
    pending.forEach(
        (runId, future) -> answers.put(runId, future.exceptionally(e -> Optional.empty()).join()));
    return answers;
  }

  /**
   * One run's failing assertions, read on a virtual thread - or the read already under way for it.
   *
   * <p>Virtual threads, so waiting on RVF holds no platform thread; one semaphore for the whole
   * client keeps it to a few reports at once however many pages are open, so RVF never sees a
   * burst. A run being read is shared through {@link #reading}, so a page asking while the warm-up
   * is still on it waits for that read rather than starting a second.
   *
   * <p>Each task is handed the caller's security context and clears it after. Every RVF client -
   * the NCTS one included, which also sends a bearer token - carries the IMS cookie filter, and
   * that reads the signed-in user from SecurityContextHolder, a ThreadLocal. Without it every read
   * on these threads failed on a null authentication. .block() runs the filter on the thread that
   * calls it, so setting the context here is enough.
   */
  private CompletableFuture<Optional<RunFindings>> failingAssertionsAsync(
      RvfRun run, RvfSource source, SecurityContext context) {
    String key = failingKey(run, source);
    RunFindings cached = failingByRun.get(key);
    if (cached != null) {
      return CompletableFuture.completedFuture(Optional.of(cached));
    }
    CompletableFuture<Optional<RunFindings>> future =
        reading.computeIfAbsent(
            key,
            k ->
                CompletableFuture.supplyAsync(
                    () -> {
                      reportReads.acquireUninterruptibly();
                      SecurityContextHolder.setContext(context);
                      try {
                        return failingAssertions(run, source);
                      } finally {
                        SecurityContextHolder.clearContext();
                        reportReads.release();
                      }
                    },
                    reportReader));
    future.whenComplete((answer, error) -> reading.remove(key, future));
    return future;
  }

  private static String failingKey(RvfRun run, RvfSource source) {
    return source + "|" + run.runId() + "|" + run.storageLocation();
  }

  private Optional<RunFindings> failingAssertions(RvfRun run, RvfSource source) {
    String key = failingKey(run, source);
    RunFindings cached = failingByRun.get(key);
    if (cached != null) {
      return Optional.of(cached);
    }
    if (run.storageLocation() == null) {
      return Optional.empty();
    }

    String raw = getReport(run.runId(), run.storageLocation(), source);
    if (raw == null) {
      return Optional.empty();
    }

    JsonNode testResult;
    try {
      testResult = JSON.readTree(raw).path("rvfValidationResult").path("TestResult");
      if (testResult.isMissingNode()) {
        return Optional.empty();
      }
    } catch (JsonProcessingException e) {
      log.warning("Could not read the report for run " + run.runId() + ": " + e.getMessage());
      return Optional.empty();
    }

    // Both from the one read: the warnings tab's history costs nothing beyond the errors tab's.
    RunFindings answer =
        new RunFindings(
            uuidsOf(testResult.path("assertionsFailed")),
            uuidsOf(testResult.path("assertionsWarning")));
    if (isCompleted(run)) {
      failingByRun.put(key, answer);
    }
    return Optional.of(answer);
  }

  private static Set<String> uuidsOf(JsonNode assertions) {
    Set<String> uuids = new HashSet<>();
    for (JsonNode assertion : assertions) {
      String uuid = assertion.path("assertionUuid").asText("");
      if (!uuid.isEmpty()) {
        uuids.add(uuid);
      }
    }
    return Set.copyOf(uuids);
  }

  /**
   * What one run's report said, as assertion UUIDs: the ones that failed and the ones that warned.
   */
  private record RunFindings(Set<String> failed, Set<String> warned) {}

  /**
   * Each configured project's validation, shaped as a run so the page can show it, in configured
   * order.
   *
   * <p>A project with nothing to show is left out rather than shown empty, so a project that has
   * not been validated yet, or does not exist on this AP, costs the page nothing. Two projects
   * whose validations point at the same run show it once.
   */
  private List<RvfRun> projectValidationsAsRuns() {
    Map<String, RvfRun> byRunId = new LinkedHashMap<>();
    for (String key : siProjectKeys) {
      projectValidationAsRun(key).ifPresent(run -> byRunId.putIfAbsent(run.runId(), run));
    }
    return List.copyOf(byRunId.values());
  }

  /**
   * One project's validation, shaped as a run.
   *
   * <p>The id and storage location come out of the {@code rvfUrl} the Authoring Platform supplies,
   * because that is the only place they appear - the validation response itself does not break them
   * out, and RVF will not return a report without both. The project key goes where a run's groups
   * would, which is what the page labels the run with.
   */
  private Optional<RvfRun> projectValidationAsRun(String siProjectKey) {
    RvfBuild validation = getProjectValidation(siProjectKey);
    if (validation == null || validation.getReportUrl() == null) {
      return Optional.empty();
    }

    Matcher matcher = REPORT_URL.matcher(validation.getReportUrl());
    if (!matcher.find()) {
      log.info("Could not read a run id from the validation report URL for " + siProjectKey);
      return Optional.empty();
    }

    return Optional.of(
        new RvfRun(
            matcher.group(1),
            java.net.URLDecoder.decode(matcher.group(2), StandardCharsets.UTF_8),
            validation.getReleaseFile(),
            validation.getState(),
            "PROJECT",
            null,
            siProjectKey,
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
    RunKind kind = kindOf(run);
    Integer failures = hasCompleted(run) ? integer(run.get(TOTAL_FAILURES)) : null;

    Outcome outcome = hasCompleted(run) ? outcomeOf(failures) : Outcome.NO_RESULT;
    // A custom run is made when someone wants one, so how long ago it ran says nothing is wrong:
    // only its result colours it. The daily and release runs are expected on a schedule, so a gap
    // is itself a finding.
    Severity severity =
        kind == RunKind.CUSTOM
            ? severityOfResult(outcome)
            : worse(severityOfResult(outcome), severityOfAge(hoursSince, kind == RunKind.DAILY));

    return new RvfRun(
        string(run.get("runId")),
        string(run.get(STORAGE_LOCATION)),
        string(run.get(TEST_FILE_NAME)),
        string(run.get(STATE)),
        kind.name(),
        string(run.get(RUN_CHANNEL)),
        string(run.get("groups")),
        string(run.get("startTime")),
        finishedAt == null ? null : finishedAt.toString(),
        integer(run.get(TOTAL_TESTS_RUN)),
        failures,
        integer(run.get(TOTAL_WARNINGS)),
        severity);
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
    return "COMPLETE".equalsIgnoreCase(string(run.get(STATE)))
        && integer(run.get(TOTAL_FAILURES)) != null;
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
        .filter(run -> Integer.valueOf(0).equals(integer(run.get(TOTAL_FAILURES))))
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
    Object lastModified = run.get(LAST_MODIFIED);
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
  private Optional<List<Map<String, Object>>> getRuns() {
    // One read serves every caller for a minute: the page's list, each source tab's count, and the
    // run list failingSince walks all ask within moments of each other, and the list only changes
    // when a build finishes. Only a list actually read is kept, so a failure is retried next time.
    List<Map<String, Object>> cached = runListCache.getIfPresent(RUN_LIST_KEY);
    if (cached != null) {
      runListUnsupported = false;
      return Optional.of(cached);
    }
    Optional<List<Map<String, Object>>> read = readRunList();
    read.ifPresent(list -> runListCache.put(RUN_LIST_KEY, list));
    return read;
  }

  private Optional<List<Map<String, Object>>> readRunList() {
    runListUnsupported = false;

    if (primaryIsConfigured()) {
      Optional<List<Map<String, Object>>> runs = readRuns(rvfApiClient, rvfApiUrl, true);
      if (runs.isPresent()) {
        return runs;
      }
    }

    if (siIsConfigured()) {
      // A fresh attempt, so whatever the primary said about itself does not describe the fallback.
      runListUnsupported = false;
      return readRuns(rvfSiApiClient, rvfSiApiUrl, false);
    }

    return Optional.empty();
  }

  /**
   * One server's run list. Empty where nothing could be read, which is not the same as a server
   * that answered with no runs: the first is a failure to report, the second a quiet night.
   */
  private Optional<List<Map<String, Object>>> readRuns(
      WebClient client, String url, boolean useBearerToken) {
    WebClient.RequestHeadersSpec<?> request =
        client
            .get()
            .uri(uriBuilder -> uriBuilder.path("/result").queryParam("limit", runsToScan).build());

    if (useBearerToken) {
      String token = token();
      if (token == null) {
        return Optional.empty();
      }
      request = request.header(AUTHORIZATION, BEARER_PREFIX + token);
    }

    try {
      return Optional.ofNullable(
          request
              .retrieve()
              .bodyToMono(new ParameterizedTypeReference<List<Map<String, Object>>>() {})
              .timeout(timeout)
              .block());
    } catch (WebClientResponseException e) {
      if (e.getStatusCode() == HttpStatus.UNAUTHORIZED
          || e.getStatusCode() == HttpStatus.FORBIDDEN) {
        // Revoked or rejected. Dropping it means the next read fetches a fresh one, rather than
        // reporting "unreachable" until the one in hand would have expired anyway.
        clearCachedToken();
        log.warning("RVF rejected the token for " + url + "; it will be fetched again next time");
        return Optional.empty();
      }
      if (e.getStatusCode() == HttpStatus.NOT_FOUND
          || e.getStatusCode() == HttpStatus.METHOD_NOT_ALLOWED) {
        log.info(
            "RVF server does not list validation runs, so build status is unavailable: " + url);
        runListUnsupported = true;
        return Optional.empty();
      }
      log.warning("Could not read the RVF run list from " + url + ": " + e.getMessage());
      return Optional.empty();
    } catch (Exception e) {
      log.warning("Could not read the RVF run list from " + url + ": " + e.getMessage());
      return Optional.empty();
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
