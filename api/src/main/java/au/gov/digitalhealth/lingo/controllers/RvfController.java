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
package au.gov.digitalhealth.lingo.controllers;

import au.gov.digitalhealth.lingo.service.RvfBuildStatusClient;
import au.gov.digitalhealth.lingo.service.RvfFailingSince;
import au.gov.digitalhealth.lingo.service.RvfRun;
import au.gov.digitalhealth.lingo.service.RvfSource;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Release validation runs and reports.
 *
 * <p>Mostly a way through to RVF rather than a layer over it. The browser cannot call that server
 * itself - the NCTS token never leaves this one - so reports and failing rows are fetched here and
 * passed on as they arrive, for the page to read. Two things are not passthrough: the run list,
 * which is summarised because the header indicator needs the same shape, and concept names, which
 * come from Snowstorm.
 */
@RestController
@RequestMapping("/api/rvf")
public class RvfController {

  private final RvfBuildStatusClient rvfBuildStatusClient;

  RvfController(RvfBuildStatusClient rvfBuildStatusClient) {
    this.rvfBuildStatusClient = rvfBuildStatusClient;
  }

  /**
   * Which bodies of runs this deployment offers, in the order to present them.
   *
   * <p>Deployment-specific: AMT has a daily build, a production package, custom runs and the
   * project at SNOMED International; NMPC has only the last. An empty list means Release Validation
   * has nothing to show, which is how the page knows not to draw itself.
   */
  @GetMapping(value = "/sources", produces = MediaType.APPLICATION_JSON_VALUE)
  public List<RvfSource> sources() {
    return rvfBuildStatusClient.availableSources();
  }

  /**
   * Recent runs for one source, newest first.
   *
   * <p>Empty when no RVF server is configured, and equally when this deployment does not offer the
   * source asked for - a stale link rather than a fault.
   */
  @GetMapping(value = "/runs", produces = MediaType.APPLICATION_JSON_VALUE)
  public List<RvfRun> runs(
      @RequestParam(defaultValue = "20") int limit, @RequestParam(required = false) String source) {
    RvfSource which = RvfSource.of(source);
    List<RvfRun> runs = rvfBuildStatusClient.listRuns(limit, which);
    // Start on the failing-since history now rather than when a build is opened: the page holds a
    // build back until that history is in, and by then it has usually already been read.
    rvfBuildStatusClient.warmFailingSince(runs, which);
    return runs;
  }

  /**
   * One run's report, as RVF returns it.
   *
   * <p>{@code storageLocation} is required because RVF will not answer without it - the run id
   * alone is not enough. It comes back on each run in the list, so the page already has it.
   */
  @GetMapping(value = "/runs/{runId}/report", produces = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<String> report(
      @PathVariable String runId,
      @RequestParam String storageLocation,
      @RequestParam(required = false) String source) {
    String report = rvfBuildStatusClient.getReport(runId, storageLocation, RvfSource.of(source));
    return report == null ? ResponseEntity.notFound().build() : ResponseEntity.ok(report);
  }

  /** Every failing row for a run, or for one assertion, as RVF returns it. */
  @GetMapping(value = "/runs/{runId}/failures", produces = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<String> failures(
      @PathVariable String runId,
      @RequestParam String storageLocation,
      @RequestParam(required = false) String assertionId,
      @RequestParam(required = false) String source) {
    String failures =
        rvfBuildStatusClient.getFailuresRaw(
            runId, storageLocation, assertionId, RvfSource.of(source));
    return failures == null ? ResponseEntity.notFound().build() : ResponseEntity.ok(failures);
  }

  /**
   * How long each assertion failing in a run has been failing, by assertion UUID.
   *
   * <p>Counted back through earlier completed runs of the same source, at most {@code depth} runs
   * including this one. Asked for separately from the report because the first answer for a build
   * may take several report reads, and the page should not wait on it to draw the findings.
   */
  @GetMapping(value = "/runs/{runId}/failing-since", produces = MediaType.APPLICATION_JSON_VALUE)
  public Map<String, RvfFailingSince> failingSince(
      @PathVariable String runId,
      @RequestParam(defaultValue = "10") int depth,
      @RequestParam(required = false) String source,
      @RequestParam(defaultValue = "errors") String kind) {
    // "warnings" for the warnings tab; anything else is the errors tab, as before.
    return rvfBuildStatusClient.failingSince(
        runId, depth, RvfSource.of(source), "warnings".equalsIgnoreCase(kind));
  }

  /**
   * Fully specified names for the concepts a run failed on.
   *
   * <p>The one thing the page cannot work out for itself. These are names as the authoring branch
   * has them now, not as the validated build had them: a concept added since the build is absent
   * here, and one renamed since comes back under its current name.
   */
  @GetMapping(value = "/concept-names", produces = MediaType.APPLICATION_JSON_VALUE)
  public Map<String, String> conceptNames(@RequestParam Set<String> conceptIds) {
    return rvfBuildStatusClient.getConceptNames(conceptIds);
  }

  /**
   * Which assertion groups each assertion belongs to, keyed by lower-case UUID.
   *
   * <p>A report does not carry this; it is resolved from the assertion corpus. An empty map is a
   * normal answer and leaves findings unlabelled rather than failing the page.
   */
  @GetMapping(value = "/assertion-groups", produces = MediaType.APPLICATION_JSON_VALUE)
  public Map<String, List<String>> assertionGroups() {
    return rvfBuildStatusClient.getAssertionGroups();
  }

  /**
   * The same failures as a CSV, generated by RVF and passed straight through.
   *
   * <p>Separate from the JSON because this is every row rather than a page of them, and because a
   * browser downloading a file wants a file, not a string to turn into one.
   */
  @GetMapping(value = "/runs/{runId}/failures.csv", produces = "text/csv")
  public ResponseEntity<byte[]> failuresCsv(
      @PathVariable String runId,
      @RequestParam String storageLocation,
      @RequestParam(required = false) String assertionId,
      @RequestParam(required = false) String source) {
    String name = assertionId == null ? "rvf-" + runId : "rvf-" + runId + "-" + assertionId;
    return rvfBuildStatusClient
        .getFailuresCsv(runId, storageLocation, assertionId, RvfSource.of(source))
        .map(
            csv ->
                ResponseEntity.ok()
                    .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"" + name + ".csv\"")
                    .body(csv))
        .orElseGet(() -> ResponseEntity.notFound().build());
  }
}
