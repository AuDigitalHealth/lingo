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

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import au.gov.digitalhealth.lingo.service.RvfBuildStatusClient;
import au.gov.digitalhealth.lingo.service.RvfFailingSince;
import au.gov.digitalhealth.lingo.service.RvfRun;
import au.gov.digitalhealth.lingo.service.RvfSource;
import au.gov.digitalhealth.lingo.service.ServiceStatus.Severity;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/**
 * The RVF endpoints, which are mostly a way through to the validation server.
 *
 * <p>Standalone rather than a full context: the controller holds no logic beyond deciding what an
 * absent answer means, and booting the application to check that would say less and take longer.
 */
class RvfControllerTest {

  private RvfBuildStatusClient client;
  private MockMvc mockMvc;

  @BeforeEach
  void setUp() {
    client = mock(RvfBuildStatusClient.class);
    mockMvc = MockMvcBuilders.standaloneSetup(new RvfController(client)).build();
  }

  private RvfRun run() {
    return new RvfRun(
        "1795119535906",
        "ncts-20261130-17460-rvf17464",
        "SnomedCT_ManagedServiceAU_DAILYBUILD_BETA_AU1000036_20261130T120000Z.zip",
        "COMPLETE",
        "DAILY",
        "daily",
        "amtv4, AustralianEdition",
        "Nov 16, 2026, 8:19:50 PM",
        "2026-11-16T20:28:17Z",
        1511,
        8,
        10,
        Severity.RED);
  }

  @Test
  void listsRuns() throws Exception {
    when(client.listRuns(anyInt(), any())).thenReturn(List.of(run()));

    mockMvc
        .perform(get("/api/rvf/runs").param("limit", "5"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].runId").value("1795119535906"))
        .andExpect(jsonPath("$[0].kind").value("DAILY"))
        .andExpect(jsonPath("$[0].totalFailures").value(8));

    verify(client).listRuns(5, RvfSource.DAILY_BUILD);
  }

  @Test
  void anUnconfiguredDeploymentListsNoRuns() throws Exception {
    when(client.listRuns(anyInt(), any())).thenReturn(List.of());

    mockMvc
        .perform(get("/api/rvf/runs"))
        .andExpect(status().isOk())
        .andExpect(content().json("[]"));
  }

  @Test
  void passesTheReportThroughUntouched() throws Exception {
    // The point of the endpoint: what RVF said, not a reshaping of it.
    String raw = "{\"status\":\"COMPLETE\",\"rvfValidationResult\":{\"TestResult\":{}}}";
    when(client.getReport("1795119535906", "ncts-20261130", RvfSource.DAILY_BUILD)).thenReturn(raw);

    mockMvc
        .perform(
            get("/api/rvf/runs/1795119535906/report").param("storageLocation", "ncts-20261130"))
        .andExpect(status().isOk())
        .andExpect(content().json(raw));
  }

  @Test
  void aReportThatCouldNotBeReadIsNotFoundRatherThanEmpty() throws Exception {
    when(client.getReport(any(), any(), any())).thenReturn(null);

    mockMvc
        .perform(get("/api/rvf/runs/1/report").param("storageLocation", "x"))
        .andExpect(status().isNotFound());
  }

  @Test
  void theReportNeedsItsStorageLocation() throws Exception {
    // RVF will not answer without one, so a request missing it is rejected here rather than
    // turned into a call that cannot succeed.
    mockMvc.perform(get("/api/rvf/runs/1/report")).andExpect(status().isBadRequest());
  }

  @Test
  void passesFailingRowsThrough() throws Exception {
    when(client.getFailuresRaw("1", "loc", "assert-1", RvfSource.DAILY_BUILD))
        .thenReturn("[{\"componentId\":\"733354000\"}]");

    mockMvc
        .perform(
            get("/api/rvf/runs/1/failures")
                .param("storageLocation", "loc")
                .param("assertionId", "assert-1"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].componentId").value("733354000"));
  }

  @Test
  void failingRowsForAWholeRunNeedNoAssertion() throws Exception {
    when(client.getFailuresRaw("1", "loc", null, RvfSource.DAILY_BUILD)).thenReturn("[]");

    mockMvc
        .perform(get("/api/rvf/runs/1/failures").param("storageLocation", "loc"))
        .andExpect(status().isOk());

    verify(client).getFailuresRaw("1", "loc", null, RvfSource.DAILY_BUILD);
  }

  @Test
  void offersTheCsvAsADownloadNamedForItsRun() throws Exception {
    when(client.getFailuresCsv("1", "loc", "assert-1", RvfSource.DAILY_BUILD))
        .thenReturn(Optional.of("componentId\n733354000\n".getBytes(StandardCharsets.UTF_8)));

    mockMvc
        .perform(
            get("/api/rvf/runs/1/failures.csv")
                .param("storageLocation", "loc")
                .param("assertionId", "assert-1"))
        .andExpect(status().isOk())
        .andExpect(
            header -> {
              String disposition = header.getResponse().getHeader(HttpHeaders.CONTENT_DISPOSITION);
              if (disposition == null || !disposition.contains("rvf-1-assert-1.csv")) {
                throw new AssertionError("expected a named attachment, got: " + disposition);
              }
            });
  }

  @Test
  void aCsvThatCouldNotBeBuiltIsNotFound() throws Exception {
    when(client.getFailuresCsv(any(), any(), any(), any())).thenReturn(Optional.empty());

    mockMvc
        .perform(get("/api/rvf/runs/1/failures.csv").param("storageLocation", "loc"))
        .andExpect(status().isNotFound());
  }

  @Test
  void servesAssertionGroupMembership() throws Exception {
    when(client.getAssertionGroups())
        .thenReturn(Map.of("d1c0e34d", List.of("amtv4", "AustralianEdition")));

    mockMvc
        .perform(get("/api/rvf/assertion-groups"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.d1c0e34d[0]").value("amtv4"));
  }

  @Test
  void anAbsentCorpusIsAnEmptyMapRatherThanAnError() throws Exception {
    // An unlabelled failure is still a failure worth reading, so this must not fail the page.
    when(client.getAssertionGroups()).thenReturn(Map.of());

    mockMvc
        .perform(get("/api/rvf/assertion-groups"))
        .andExpect(status().isOk())
        .andExpect(content().json("{}"));
  }

  @Test
  void namesConceptsForTheIdsAsked() throws Exception {
    when(client.getConceptNames(Set.of("1539751000168107")))
        .thenReturn(Map.of("1539751000168107", "Zolgensma (clinical drug)"));

    mockMvc
        .perform(get("/api/rvf/concept-names").param("conceptIds", "1539751000168107"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.1539751000168107").value("Zolgensma (clinical drug)"));
  }

  @Test
  void namingConceptsAcceptsSeveralIdsAtOnce() throws Exception {
    when(client.getConceptNames(any())).thenReturn(Map.of());

    mockMvc
        .perform(get("/api/rvf/concept-names").param("conceptIds", "111,222,333"))
        .andExpect(status().isOk());

    verify(client).getConceptNames(Set.of("111", "222", "333"));
  }

  @Test
  void namingNoConceptsIsAnEmptyMapRatherThanAFailure() throws Exception {
    when(client.getConceptNames(any())).thenReturn(Map.of());

    mockMvc
        .perform(get("/api/rvf/concept-names").param("conceptIds", ""))
        .andExpect(status().isOk())
        .andExpect(content().json("{}"));
  }

  @Test
  void theRunLimitDefaultsWhenNotGiven() throws Exception {
    when(client.listRuns(anyInt(), any())).thenReturn(List.of());

    mockMvc.perform(get("/api/rvf/runs")).andExpect(status().isOk());

    verify(client).listRuns(20, RvfSource.DAILY_BUILD);
  }

  @Test
  void theRunListStartsReadingTheFailingSinceHistory() throws Exception {
    List<RvfRun> runs = List.of(run());
    when(client.listRuns(10, RvfSource.PRODUCTION_BUILD)).thenReturn(runs);

    mockMvc
        .perform(get("/api/rvf/runs").param("limit", "10").param("source", "PRODUCTION_BUILD"))
        .andExpect(status().isOk());

    verify(client).warmFailingSince(runs, RvfSource.PRODUCTION_BUILD);
  }

  @Test
  void failingSinceIsKeyedByAssertionAndDefaultsToTenRuns() throws Exception {
    when(client.failingSince("104", 10, RvfSource.PRODUCTION_BUILD, false))
        .thenReturn(
            Map.of(
                "a",
                new RvfFailingSince(
                    "102", "2026-11-21T10:00:00Z", 3, false, List.of(true, true, true))));

    mockMvc
        .perform(get("/api/rvf/runs/104/failing-since").param("source", "PRODUCTION_BUILD"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.a.sinceRunId").value("102"))
        .andExpect(jsonPath("$.a.runs").value(3))
        .andExpect(jsonPath("$.a.atLeast").value(false));
  }

  @Test
  void theWarningsTabAsksForTheWarningsHistory() throws Exception {
    when(client.failingSince(any(), anyInt(), any(), anyBoolean())).thenReturn(Map.of());

    mockMvc
        .perform(
            get("/api/rvf/runs/104/failing-since")
                .param("source", "DAILY_BUILD")
                .param("kind", "warnings"))
        .andExpect(status().isOk());

    verify(client).failingSince("104", 10, RvfSource.DAILY_BUILD, true);
  }
}
