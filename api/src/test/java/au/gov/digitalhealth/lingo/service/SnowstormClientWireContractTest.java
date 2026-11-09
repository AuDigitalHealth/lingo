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
import static com.github.tomakehurst.wiremock.client.WireMock.any;
import static com.github.tomakehurst.wiremock.client.WireMock.anyRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.anyUrl;
import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.urlMatching;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import au.csiro.snowstorm_client.model.SnowstormConceptView;
import au.csiro.snowstorm_client.model.SnowstormReferenceSetMember;
import au.csiro.snowstorm_client.model.SnowstormRelationship;
import au.gov.digitalhealth.lingo.exception.BatchSnowstormRequestFailedProblem;
import au.gov.digitalhealth.lingo.exception.BranchLockedProblem;
import au.gov.digitalhealth.lingo.log.SnowstormLogger;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.github.tomakehurst.wiremock.verification.LoggedRequest;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.mockito.Mockito;
import org.springframework.web.reactive.function.client.WebClient;

/**
 * Wire-contract tests for SnowstormClient. Boots a real WireMock server and exercises the methods
 * end-to-end at the HTTP level so any mismatch between what the client sends and what Snowstorm
 * actually accepts is caught — the unit tests in {@link DanglingReferenceServiceTest} mock
 * SnowstormClient and therefore cannot catch wire-format errors (e.g. passing a SCTID where
 * Snowstorm expects an enum name for a query parameter).
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SnowstormClientWireContractTest {

  // Wire-contract tests focus on the URL/body format the SnowstormClient sends. The branch path
  // here is irrelevant to the wire shape — any string round-trips identically.
  private static final String BRANCH = "MAIN/TEST/TEST-1";

  private WireMockServer wireMock;
  private SnowstormClient client;
  private SnowstormClient self;
  private String baseUrl;

  @BeforeAll
  void startWireMock() throws ReflectiveOperationException {
    wireMock =
        new WireMockServer(
            WireMockConfiguration.wireMockConfig().dynamicPort().bindAddress("127.0.0.1"));
    wireMock.start();
    String url = "http://127.0.0.1:" + wireMock.port();
    baseUrl = url;
    WebClient webClient = WebClient.builder().baseUrl(url).build();
    // SnowstormClient caches the OpenAPI ApiClient in static ThreadLocals. If a previous
    // test class on this JVM thread (e.g. SnowstormClientDanglingReferenceIntegrationTest)
    // already populated those caches, our new SnowstormClient instance below would receive
    // the stale ApiClient — pointing at a *different* baseUrl (the Snowstorm Testcontainer)
    // and so every wire-contract assertion would silently exercise the real container.
    // Clear the caches before constructing our client so getApiClient() rebuilds with our
    // WireMock URL.
    clearSnowstormClientStaticCaches();
    client =
        new SnowstormClient(
            webClient,
            url,
            new ObjectMapper(),
            Mockito.mock(SnowstormLogger.class),
            self = Mockito.mock(SnowstormClient.class));
    // @Value-injected fields default to their Java defaults (0) outside Spring; set them so
    // waitForBranchLock loops at least once and reads the stubbed branch metadata.
    setField("maxBranchLockChecks", 5);
    setField("delayBetweenBranchLockChecks", 1L);
  }

  private static void clearSnowstormClientStaticCaches() throws ReflectiveOperationException {
    for (String name : new String[] {"apiClient", "conceptsApi"}) {
      java.lang.reflect.Field f = SnowstormClient.class.getDeclaredField(name);
      f.setAccessible(true);
      ((ThreadLocal<?>) f.get(null)).remove();
    }
  }

  private void setField(String name, Object value) throws ReflectiveOperationException {
    java.lang.reflect.Field f = SnowstormClient.class.getDeclaredField(name);
    f.setAccessible(true);
    f.set(client, value);
  }

  @AfterAll
  void stopWireMock() {
    wireMock.stop();
  }

  @BeforeEach
  void resetStubs() {
    wireMock.resetAll();
    // WireMock matches stubs by priority (lower number = higher priority); ties fall back to
    // registration order. Setting priorities explicitly removes any JVM-dependent ordering: the
    // catch-all sits at priority 10 and the specific stubs override it at priority 1. Without
    // this, CI runs were observed to fall through to a default 404 because the more-specific
    // /branches/ matcher lost to the anyUrl() catch-all under some JVM orderings.
    wireMock.stubFor(
        any(anyUrl())
            .atPriority(10)
            .willReturn(
                aResponse()
                    .withStatus(200)
                    .withHeader("Content-Type", "application/json")
                    .withBody("{\"items\":[],\"total\":0,\"limit\":10000,\"offset\":0}")));
    // Branch metadata: returned by waitForBranchLock — must report locked=false to let
    // mutating endpoints (updateConcept, etc.) proceed.
    wireMock.stubFor(
        any(urlMatching(".*/branches/.*"))
            .atPriority(1)
            .willReturn(
                aResponse()
                    .withStatus(200)
                    .withHeader("Content-Type", "application/json")
                    .withBody("{\"path\":\"" + BRANCH + "\",\"locked\":false}")));
  }

  /**
   * A Snowstorm bulk change that fails because the branch was locked must surface as 423 LOCKED,
   * not 500. waitForBranchLock waits out a lock that is already present when the request starts,
   * but the branch can be locked in the window between that check passing and Snowstorm beginning
   * the batch - a classification or promotion starting on the task is enough - and that reached
   * production as a fatal, unhandled 500 (IEDC-9351). 423 is a 4xx, so ClientErrorNoiseFilter also
   * stops it being reported to Sentry at all.
   */
  @Test
  void createUpdateBulkConcepts_batchFailedOnBranchLock_reportsLockedNotServerError()
      throws Exception {
    stubBulkChange(
        "{\"id\":\"a944cf6f\",\"status\":\"FAILED\",\"message\":\"Branch "
            + BRANCH
            + " is already locked\"}");

    List<SnowstormConceptView> concepts = List.of(conceptView());
    assertThatThrownBy(() -> client.createUpdateBulkConcepts(BRANCH, concepts))
        .as("a locked branch is transient and actionable, not a server fault")
        .isInstanceOf(BranchLockedProblem.class)
        .hasMessageContaining(BRANCH)
        .hasMessageContaining("already locked")
        .hasMessageContaining("this batch applied nothing");
  }

  /**
   * Any other batch failure is still a server fault and must keep reporting as one - and must not
   * be replaced by an NPE when the failed batch carries no concept ids, which is exactly the shape
   * a batch that failed before doing any work returns.
   */
  @Test
  void createUpdateBulkConcepts_batchFailedForOtherReason_stillReportsBatchFailure()
      throws Exception {
    stubBulkChange("{\"id\":\"b1\",\"status\":\"FAILED\",\"message\":\"Something broke\"}");

    List<SnowstormConceptView> concepts = List.of(conceptView());
    assertThatThrownBy(() -> client.createUpdateBulkConcepts(BRANCH, concepts))
        .as("non-lock failures are genuine faults and must not be downgraded")
        .isInstanceOf(BatchSnowstormRequestFailedProblem.class)
        .hasMessageContaining("Something broke");
  }

  private SnowstormConceptView conceptView() {
    SnowstormConceptView concept = new SnowstormConceptView();
    concept.setConceptId("100");
    return concept;
  }

  /** Stubs the bulk POST and the batch-status poll it redirects to with the given status body. */
  private void stubBulkChange(String statusBody) throws ReflectiveOperationException {
    setField("maxBatchChecks", 3);
    setField("delayBetweenBatchChecks", 1);
    String statusPath = "/batch-status/1";
    wireMock.stubFor(
        post(urlMatching(".*/concepts/bulk.*"))
            .atPriority(1)
            .willReturn(aResponse().withStatus(201).withHeader("Location", baseUrl + statusPath)));
    wireMock.stubFor(
        get(urlMatching(".*" + statusPath))
            .atPriority(1)
            .willReturn(
                aResponse()
                    .withStatus(200)
                    .withHeader("Content-Type", "application/json")
                    .withBody(statusBody)));
  }

  @Test
  void findActiveNonDefiningRelationshipsForConcepts_usesEnumNameNotSctid() {
    // Snowstorm rejects SCTIDs for the characteristicType query param — it expects the
    // CharacteristicType enum name (ADDITIONAL_RELATIONSHIP). This test pins that contract:
    // it issues the call and verifies the outgoing request carried the enum name.
    client.findActiveNonDefiningRelationshipsForConcepts(BRANCH, java.util.Set.of("100")).block();

    List<LoggedRequest> requests =
        wireMock.findAll(anyRequestedFor(urlMatching(".*/relationships.*")));
    assertThat(requests).as("relationships endpoint should have been called").isNotEmpty();
    LoggedRequest req = requests.get(0);
    assertThat(req.queryParameter("characteristicType").firstValue())
        .as("characteristicType must be the enum name, not the SCTID")
        .isEqualTo("ADDITIONAL_RELATIONSHIP");
    assertThat(req.queryParameter("active").firstValue()).isEqualTo("true");
  }

  @Test
  void findActiveRefsetMembersForConcepts_sendsActiveAndReferencedComponentIds() {
    client.findActiveRefsetMembersForConcepts(BRANCH, java.util.Set.of("100")).block();

    List<LoggedRequest> requests =
        wireMock.findAll(anyRequestedFor(urlMatching(".*/members/search.*")));
    assertThat(requests).as("members search endpoint should have been called").isNotEmpty();
    String body = requests.get(0).getBodyAsString();
    assertThat(body).contains("\"active\":true");
    assertThat(body).contains("\"referencedComponentIds\":[\"100\"]");
  }

  /**
   * Removing a released reference set member deactivates it rather than deleting it. A caller
   * deciding whether a concept is already in a reference set must therefore be able to see inactive
   * members - otherwise the concept looks absent and adding it back creates a second member for the
   * same reference set and referenced component, which is what produced the duplicate BTS members
   * behind the RVF 1:1 assertion (#2073).
   */
  @Test
  void getRefsetMembers_includingInactive_doesNotFilterOnActive() {
    client
        .getRefsetMembers(BRANCH, java.util.Set.of("100"), java.util.Set.of("900"), 0, 100, true)
        .block();

    List<LoggedRequest> requests =
        wireMock.findAll(anyRequestedFor(urlMatching(".*/members/search.*")));
    assertThat(requests).as("members search endpoint should have been called").isNotEmpty();
    String body = requests.get(requests.size() - 1).getBodyAsString();
    assertThat(body)
        .as("an active filter would hide the deactivated member we need to find")
        .contains("\"active\":null");
    assertThat(body).contains("\"referencedComponentIds\":[\"100\"]");
  }

  @Test
  void getRefsetMembers_activeOnly_filtersOnActive() {
    client
        .getRefsetMembers(BRANCH, java.util.Set.of("100"), java.util.Set.of("900"), 0, 100, false)
        .block();

    List<LoggedRequest> requests =
        wireMock.findAll(anyRequestedFor(urlMatching(".*/members/search.*")));
    String body = requests.get(requests.size() - 1).getBodyAsString();
    assertThat(body).contains("\"active\":true");
  }

  @Test
  void getRefsetMembers_withoutIncludeInactive_defaultsToActiveOnly() {
    // Callers reading current membership must not start seeing retired memberships. The overload
    // goes through the Spring proxy (self), a mock here, so assert what it delegates with.
    Mockito.clearInvocations(self);

    client.getRefsetMembers(BRANCH, java.util.Set.of("100"), java.util.Set.of("900"), 0, 100);

    Mockito.verify(self)
        .getRefsetMembers(BRANCH, java.util.Set.of("100"), java.util.Set.of("900"), 0, 100, false);
  }

  @Test
  void deleteRefsetMember_issuesDeleteWithMemberIdsBodyAndForceFalse() {
    client.deleteRefsetMember(BRANCH, "m-1");

    List<LoggedRequest> requests = wireMock.findAll(anyRequestedFor(urlMatching(".*/members.*")));
    assertThat(requests).as("members endpoint should have been called").isNotEmpty();
    LoggedRequest req = requests.get(0);
    assertThat(req.getMethod().getName()).isEqualTo("DELETE");
    assertThat(req.queryParameter("force").firstValue()).isEqualTo("false");
    assertThat(req.getBodyAsString()).contains("\"memberIds\":[\"m-1\"]");
  }

  @Test
  void inactivateRefsetMember_issuesPutToMemberUuidWithActiveFalse() {
    SnowstormReferenceSetMember member =
        new SnowstormReferenceSetMember()
            .memberId("m-1")
            .refsetId("refset-1")
            .moduleId("module-1")
            .referencedComponentId("c-1")
            .released(true)
            .active(true);

    client.inactivateRefsetMember(BRANCH, member);

    List<LoggedRequest> requests =
        wireMock.findAll(anyRequestedFor(urlMatching(".*/members/m-1.*")));
    assertThat(requests).as("PUT /{branch}/members/{uuid} should have been called").isNotEmpty();
    LoggedRequest req = requests.get(0);
    assertThat(req.getMethod().getName()).isEqualTo("PUT");
    assertThat(req.getBodyAsString())
        .as("PUT body must carry active=false to inactivate the released member")
        .contains("\"active\":false");
    assertThat(req.getBodyAsString()).contains("\"memberId\":\"m-1\"");
    assertThat(req.getBodyAsString()).contains("\"refsetId\":\"refset-1\"");
    assertThat(req.getBodyAsString()).contains("\"referencedComponentId\":\"c-1\"");
  }

  @Test
  void deleteRelationship_issuesDeleteWithForceFalse() {
    client.deleteRelationship(BRANCH, "r-1");

    List<LoggedRequest> requests =
        wireMock.findAll(anyRequestedFor(urlMatching(".*/relationships/r-1.*")));
    assertThat(requests)
        .as("DELETE /{branch}/relationships/{id} should have been called")
        .isNotEmpty();
    LoggedRequest req = requests.get(0);
    assertThat(req.getMethod().getName()).isEqualTo("DELETE");
    assertThat(req.queryParameter("force").firstValue()).isEqualTo("false");
  }

  @Test
  void inactivateRelationship_fetchesParentConceptAndPutsActiveFalse() {
    // Mirror Snowstorm's real browser GET shape for a retired concept (IEDC-7423): it returns
    // the definitionStatus enum name but NOT definitionStatusId. The browser PUT, however,
    // rejects a null definitionStatusId ("must not be null"). The client must backfill the id
    // from the status before PUTting, or tidy of a released non-defining relationship 400s.
    String fetchedConcept =
        "{\"conceptId\":\"c-source\",\"active\":false,\"definitionStatus\":\"PRIMITIVE\","
            + "\"relationships\":["
            + "  {\"relationshipId\":\"r-1\",\"sourceId\":\"c-source\",\"destinationId\":\"c-dst\","
            + "   \"typeId\":\"t\",\"active\":true,\"released\":true}"
            + "]}";
    wireMock.stubFor(
        any(urlMatching(".*/browser/.*/concepts/c-source"))
            .atPriority(1)
            .willReturn(
                aResponse()
                    .withStatus(200)
                    .withHeader("Content-Type", "application/json")
                    .withBody(fetchedConcept)));

    SnowstormRelationship rel =
        new SnowstormRelationship()
            .relationshipId("r-1")
            .sourceId("c-source")
            .destinationId("c-dst")
            .typeId("t")
            .released(true)
            .active(true);

    client.inactivateRelationship(BRANCH, rel);

    List<LoggedRequest> putRequests =
        wireMock.findAll(anyRequestedFor(urlMatching(".*/browser/.*/concepts/c-source.*")));
    LoggedRequest put =
        putRequests.stream()
            .filter(r -> r.getMethod().getName().equals("PUT"))
            .findFirst()
            .orElseThrow(() -> new AssertionError("expected PUT to browser concepts endpoint"));
    assertThat(put.getBodyAsString())
        .as("PUT body must inactivate the matching relationship")
        .contains("\"relationshipId\":\"r-1\"")
        .contains("\"active\":false");
    assertThat(put.getBodyAsString())
        .as(
            "PUT body must carry a non-null definitionStatusId derived from the definitionStatus "
                + "enum (PRIMITIVE -> 900000000000074008), or Snowstorm rejects the update")
        .contains("\"definitionStatusId\":\"900000000000074008\"");
  }

  // SnowstormClient's per-id loops swallow 404 (the traceability log claimed an id existed but
  // it's already been deleted on the branch — recoverable, not a hard error). Pin that contract
  // here at the wire level: a 404 on one id must NOT propagate; the surviving member is still
  // returned in the result list.
  @Test
  void fetchRefsetMembersByIds_skips404AndReturnsRemaining() {
    String foundBody = "{\"memberId\":\"m-found\",\"refsetId\":\"refset-1\",\"active\":true}";
    wireMock.stubFor(
        get(urlMatching(".*/members/m-found.*"))
            .atPriority(1)
            .willReturn(
                aResponse()
                    .withStatus(200)
                    .withHeader("Content-Type", "application/json")
                    .withBody(foundBody)));
    wireMock.stubFor(
        get(urlMatching(".*/members/m-missing.*"))
            .atPriority(1)
            .willReturn(aResponse().withStatus(404)));

    List<SnowstormReferenceSetMember> result =
        client
            .fetchRefsetMembersByIds(
                BRANCH, new java.util.LinkedHashSet<>(java.util.List.of("m-found", "m-missing")))
            .block();

    assertThat(result)
        .as("404 on one id must be skipped, not propagated; surviving id is returned")
        .extracting(SnowstormReferenceSetMember::getMemberId)
        .containsExactly("m-found");
  }
}
