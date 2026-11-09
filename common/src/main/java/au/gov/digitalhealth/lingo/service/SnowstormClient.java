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

import au.csiro.snowstorm_client.api.BranchingApi;
import au.csiro.snowstorm_client.api.ConceptsApi;
import au.csiro.snowstorm_client.api.RefsetMembersApi;
import au.csiro.snowstorm_client.api.RelationshipsApi;
import au.csiro.snowstorm_client.invoker.ApiClient;
import au.csiro.snowstorm_client.model.SnowstormAsyncConceptChangeBatch;
import au.csiro.snowstorm_client.model.SnowstormAsyncConceptChangeBatch.StatusEnum;
import au.csiro.snowstorm_client.model.SnowstormAsyncRefsetMemberChangeBatch;
import au.csiro.snowstorm_client.model.SnowstormBranchPojo;
import au.csiro.snowstorm_client.model.SnowstormConcept;
import au.csiro.snowstorm_client.model.SnowstormConceptBulkLoadRequestComponent;
import au.csiro.snowstorm_client.model.SnowstormConceptMini;
import au.csiro.snowstorm_client.model.SnowstormConceptSearchRequest;
import au.csiro.snowstorm_client.model.SnowstormConceptView;
import au.csiro.snowstorm_client.model.SnowstormItemsPageObject;
import au.csiro.snowstorm_client.model.SnowstormItemsPageReferenceSetMember;
import au.csiro.snowstorm_client.model.SnowstormItemsPageRelationship;
import au.csiro.snowstorm_client.model.SnowstormMemberIdsPojoComponent;
import au.csiro.snowstorm_client.model.SnowstormMemberSearchRequestComponent;
import au.csiro.snowstorm_client.model.SnowstormReferenceSetMember;
import au.csiro.snowstorm_client.model.SnowstormReferenceSetMemberViewComponent;
import au.csiro.snowstorm_client.model.SnowstormRelationship;
import au.gov.digitalhealth.lingo.exception.BatchSnowstormRequestFailedProblem;
import au.gov.digitalhealth.lingo.exception.BranchLockedProblem;
import au.gov.digitalhealth.lingo.exception.LingoProblem;
import au.gov.digitalhealth.lingo.exception.ProductAtomicDataValidationProblem;
import au.gov.digitalhealth.lingo.exception.ResourceNotFoundProblem;
import au.gov.digitalhealth.lingo.exception.SingleConceptExpectedProblem;
import au.gov.digitalhealth.lingo.log.SnowstormLogger;
import au.gov.digitalhealth.lingo.service.ServiceStatus.SnowstormStatus;
import au.gov.digitalhealth.lingo.service.ServiceStatus.Status;
import au.gov.digitalhealth.lingo.util.AmtConstants;
import au.gov.digitalhealth.lingo.util.BranchPatternMatcher;
import au.gov.digitalhealth.lingo.util.CacheConstants;
import au.gov.digitalhealth.lingo.util.ClientHelper;
import au.gov.digitalhealth.lingo.util.HistoricalAssociationReferenceSet;
import au.gov.digitalhealth.lingo.util.SnomedConstants;
import au.gov.digitalhealth.lingo.util.SnowstormDtoUtil;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import jakarta.validation.constraints.NotNull;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.logging.Level;
import java.util.stream.Collectors;
import lombok.Getter;
import lombok.extern.java.Log;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.util.Pair;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.codec.json.Jackson2JsonEncoder;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Client for Snowstorm's REST API */
@Getter
@Service
@Log
public class SnowstormClient {
  private static final ThreadLocal<ApiClient> apiClient = new ThreadLocal<>();
  private static final ThreadLocal<ConceptsApi> conceptsApi = new ThreadLocal<>();
  private final ThreadLocal<RefsetMembersApi> refsetMembersApi = new ThreadLocal<>();
  private final String snowstormUrl;
  private final WebClient snowStormApiClient;
  private final ObjectMapper objectMapper;
  private final SnowstormLogger logger;
  private final SnowstormClient self;

  @Value("${snomio.snowstorm.batch.checks.delay:500}")
  private int delayBetweenBatchChecks;

  @Value("${snomio.snowstorm.max.batch.checks:100}")
  private int maxBatchChecks;

  @Value("${ihtsdo.ap.languageHeader}")
  private String languageHeader;

  @Value("${ihtsdo.snowstorm.maxBranchLockChecks:20}")
  private int maxBranchLockChecks;

  @Value("${ihtsdo.snowstorm.delayBetweenBranchLockChecks:500}")
  private long delayBetweenBranchLockChecks;

  @Autowired
  public SnowstormClient(
      @Qualifier("snowStormApiClient") WebClient snowStormApiClient,
      @Value("${ihtsdo.snowstorm.api.url}") String snowstormUrl,
      ObjectMapper objectMapper,
      SnowstormLogger snowstormLogger,
      @Lazy SnowstormClient self) {
    this.snowStormApiClient = snowStormApiClient;
    this.snowstormUrl = snowstormUrl;
    this.objectMapper = objectMapper;
    this.logger = snowstormLogger;
    this.self = self;
  }

  private static String populateParameters(String ecl, Set<Pair<String, Object>> params) {
    if (params != null) {
      for (Pair<String, Object> param : params) {
        ecl = ecl.replaceAll(param.getFirst(), param.getSecond().toString());
      }
    }

    return ecl;
  }

  // This is mostly to quiet down Sonar
  @PreDestroy
  public void close() {
    if (apiClient.get() != null) {
      apiClient.remove();
    }
    if (conceptsApi.get() != null) {
      conceptsApi.remove();
    }
    if (refsetMembersApi.get() != null) {
      refsetMembersApi.remove();
    }
  }

  public SnowstormConceptMini getConcept(String branch, String id) {
    return self.getConceptMono(branch, id).block();
  }

  @Cacheable(value = CacheConstants.SNOWSTORM_CONCEPT, keyGenerator = "branchAwareKeyGenerator")
  public Mono<SnowstormConceptMini> getConceptMono(String branch, String id) {
    ConceptsApi api = getConceptsApi();

    return api.findConcept(branch, id, languageHeader);
  }

  public final SnowstormConceptMini getConceptFromEcl(
      String branch, String ecl, Long id, boolean executeAsStated)
      throws SingleConceptExpectedProblem {
    return getConceptFromEcl(branch, ecl, executeAsStated, Set.of(Pair.of("<id>", id)));
  }

  public SnowstormConceptMini getConceptFromEcl(
      String branch, String ecl, boolean executeAsStated, Set<Pair<String, Object>> params)
      throws SingleConceptExpectedProblem {
    ecl = populateParameters(ecl, params);
    Collection<SnowstormConceptMini> concepts =
        self.getConceptsFromEcl(branch, ecl, 0, 2, executeAsStated);
    if (concepts.size() != 1) {
      // todo this is a workaround for non-migrated NMPC date
      concepts = self.getConceptsFromEcl(branch, ecl, 0, 2, false);
      if (concepts.size() != 1) {
        throw new SingleConceptExpectedProblem(branch, ecl, concepts);
      }
    }
    return concepts.iterator().next();
  }

  public Collection<SnowstormConceptMini> getConceptsFromEcl(
      String branch, String ecl, int limit, boolean executeAsStated) {
    return self.getConceptsFromEcl(branch, ecl, 0, limit, executeAsStated);
  }

  public Collection<SnowstormConceptMini> getConceptsFromEcl(
      String branch, String ecl, Long id, int offset, int limit, boolean executeAsStated) {
    return self.getConceptsFromEcl(
        branch, ecl, offset, limit, executeAsStated, Set.of(Pair.of("<id>", id)));
  }

  public Collection<String> getConceptsIdsFromEcl(
      String branch, String ecl, long id, int offset, int limit, boolean executeAsStated) {
    return self.getConceptIdsFromEcl(
        branch, ecl, offset, limit, executeAsStated, Set.of(Pair.of("<id>", id)));
  }

  @Async
  public CompletableFuture<Collection<String>> getConceptIdsFromEclAsync(
      String branch, String ecl, int offset, int limit, boolean executeEclAsStated) {
    return CompletableFuture.completedFuture(
        self.getConceptIdsFromEcl(branch, ecl, offset, limit, executeEclAsStated, Set.of()));
  }

  public boolean conceptExistsInReferenceSet(String branch, String conceptId, String referenceSet) {
    return self
        .getConceptIdsFromEcl(branch, conceptId + " and ^" + referenceSet, 0, 1, true)
        .stream()
        .anyMatch(id -> id.equals(conceptId));
  }

  public Collection<String> getConceptIdsFromEcl(
      String branch, String ecl, int offset, int limit, boolean executeEclAsStated) {
    return self.getConceptIdsFromEcl(branch, ecl, offset, limit, executeEclAsStated, Set.of());
  }

  @Cacheable(
      value = CacheConstants.SNOWSTORM_CONCEPTS_IDS_FROM_ECL,
      keyGenerator = "branchAwareKeyGenerator")
  public Collection<String> getConceptIdsFromEcl(
      String branch,
      String ecl,
      int offset,
      int limit,
      boolean executeEclAsStated,
      Set<Pair<String, Object>> params) {
    ecl = populateParameters(ecl, params);

    ConceptsApi api = getConceptsApi();

    Instant start = Instant.now();

    SnowstormConceptSearchRequest snowstormConceptSearchRequest =
        new SnowstormConceptSearchRequest()
            .returnIdOnly(true)
            .offset(offset)
            .limit(limit)
            .conceptIds(null)
            .module(null)
            .preferredOrAcceptableIn(null)
            .acceptableIn(null)
            .preferredIn(null)
            .language(null)
            .descriptionType(null);

    if (executeEclAsStated) {
      snowstormConceptSearchRequest = snowstormConceptSearchRequest.statedEclFilter(ecl);
    } else {
      snowstormConceptSearchRequest = snowstormConceptSearchRequest.eclFilter(ecl);
    }

    String finalEcl = ecl;
    SnowstormItemsPageObject page =
        api.search(
                branch,
                snowstormConceptSearchRequest,
                "en") // acceptability doesn't matter since this just returns ids
            .doOnError(
                e -> {
                  if (e instanceof WebClientResponseException webex) {
                    if (webex.getStatusCode().equals(HttpStatusCode.valueOf(404))) {
                      throw new ResourceNotFoundProblem(
                          "Concept not found for ECL '"
                              + finalEcl
                              + "' on branch '"
                              + branch
                              + "'");
                    } else if (webex.getStatusCode().is4xxClientError()) {
                      throw new LingoProblem(
                          "ECL request: "
                              + finalEcl
                              + " message was "
                              + webex.getResponseBodyAsString());
                    }
                  }
                })
            .block();

    Instant end = Instant.now();

    if (log.isLoggable(Level.FINE)) {
      // todo this was null, not sure why - need to check it out some sort of dependency injection
      // issue
      if (logger != null) {
        logger.logFine(
            " executed id only ECL: "
                + ecl
                + ", offset: "
                + offset
                + ", limit: "
                + limit
                + " in "
                + Duration.between(start, end).toMillis()
                + " ms on "
                + (executeEclAsStated ? "stated form" : "inferred form"));
      }
    }

    validatePage(branch, ecl, page);
    return Objects.requireNonNull(page.getItems()).stream().map(o -> (String) o).toList();
  }

  public Collection<SnowstormConceptMini> getConceptsFromEclAllPages(
      String branch, String ecl, int pageSize, Set<Pair<String, Object>> params) {
    final String populatedEcl = populateParameters(ecl, params);
    ConceptsApi api = getConceptsApi();
    ExecutorService executor = Executors.newFixedThreadPool(10);

    try {
      // First, get the total count
      SnowstormItemsPageObject firstPage = fetchPage(api, branch, populatedEcl, 0, 1);
      Long totalItems = firstPage.getTotal();

      // Calculate the number of pages
      int totalPages = (int) Math.ceil((double) totalItems / pageSize);

      // Create a list to hold all the futures
      List<CompletableFuture<List<SnowstormConceptMini>>> futures = new ArrayList<>();

      // Submit a task for each page
      for (int i = 0; i < totalPages; i++) {
        int offset = i * pageSize;
        CompletableFuture<List<SnowstormConceptMini>> future =
            CompletableFuture.supplyAsync(
                () -> {
                  SnowstormItemsPageObject page =
                      fetchPage(api, branch, populatedEcl, offset, pageSize);
                  return Objects.requireNonNull(page.getItems()).stream()
                      .map(SnowstormDtoUtil::fromLinkedHashMap)
                      .filter(SnowstormConceptMini::getActive)
                      .toList();
                },
                executor);
        futures.add(future);
      }

      // Wait for all futures to complete and collect results
      CompletableFuture<Void> allOf =
          CompletableFuture.allOf(futures.toArray(new CompletableFuture[0]));
      return allOf
          .thenApply(v -> futures.stream().flatMap(future -> future.join().stream()).toList())
          .join();
    } finally {
      executor.shutdown();
    }
  }

  private SnowstormItemsPageObject fetchPage(
      ConceptsApi api, String branch, String ecl, int offset, int limit) {
    Instant start = Instant.now();
    SnowstormItemsPageObject page =
        api.search(
                branch,
                new SnowstormConceptSearchRequest()
                    .statedEclFilter(ecl)
                    .returnIdOnly(false)
                    .offset(offset)
                    .limit(limit)
                    .conceptIds(null)
                    .module(null)
                    .preferredOrAcceptableIn(null)
                    .acceptableIn(null)
                    .preferredIn(null)
                    .language(null)
                    .descriptionType(null),
                languageHeader)
            .block();
    Instant end = Instant.now();

    if (log.isLoggable(Level.FINE)) {
      logger.logFine(
          " executed ECL: "
              + ecl
              + ", offset: "
              + offset
              + ", limit: "
              + limit
              + " in "
              + Duration.between(start, end).toMillis()
              + " ms");
    }
    return page;
  }

  @SuppressWarnings("java:S1192")
  private void validatePage(String branch, String ecl, SnowstormItemsPageObject page) {
    if (page == null) {
      throw new LingoProblem(
          "no-page",
          "No page from Snowstorm for ECL",
          HttpStatus.INTERNAL_SERVER_ERROR,
          "No page from Snowstorm for ECL '" + ecl + "' on branch '" + branch + "'");
    } else if (page.getTotal() == null || page.getLimit() == null) {
      throw new LingoProblem(
          "no-total",
          "No total from Snowstorm for ECL",
          HttpStatus.INTERNAL_SERVER_ERROR,
          "No total from Snowstorm for ECL '" + ecl + "' on branch '" + branch + "'");
    } else if (page.getTotal() > page.getLimit()) {
      throw new LingoProblem(
          "too-many-concepts",
          "Too many concepts",
          HttpStatus.INTERNAL_SERVER_ERROR,
          "Too many concepts found for ecl '"
              + ecl
              + "' on branch '"
              + branch
              + "' limit "
              + page.getLimit()
              + " total "
              + page.getTotal());
    }
  }

  public Collection<SnowstormConceptMini> getConceptsFromEcl(
      String branch, String ecl, int offset, int limit, boolean executeEclAsStated) {
    return self.getConceptsFromEcl(branch, ecl, offset, limit, executeEclAsStated, Set.of());
  }

  @Cacheable(
      value = CacheConstants.SNOWSTORM_CONCEPTS_FROM_ECL,
      keyGenerator = "branchAwareKeyGenerator")
  public Collection<SnowstormConceptMini> getConceptsFromEcl(
      String branch,
      String ecl,
      int offset,
      int limit,
      boolean executeEclAsStated,
      Set<Pair<String, Object>> params) {
    ecl = populateParameters(ecl, params);

    ConceptsApi api = getConceptsApi();

    Instant start = Instant.now();

    SnowstormConceptSearchRequest snowstormConceptSearchRequest =
        new SnowstormConceptSearchRequest()
            .returnIdOnly(false)
            .offset(offset)
            .limit(limit)
            .conceptIds(null)
            .module(null)
            .preferredOrAcceptableIn(null)
            .acceptableIn(null)
            .preferredIn(null)
            .language(null)
            .descriptionType(null);

    if (executeEclAsStated) {
      snowstormConceptSearchRequest = snowstormConceptSearchRequest.statedEclFilter(ecl);
    } else {
      snowstormConceptSearchRequest = snowstormConceptSearchRequest.eclFilter(ecl);
    }

    SnowstormItemsPageObject page =
        api.search(branch, snowstormConceptSearchRequest, languageHeader).block();

    Instant end = Instant.now();

    if (log.isLoggable(Level.FINE) && logger != null) {
      logger.logFine(
          " executed ECL: "
              + ecl
              + ", offset: "
              + offset
              + ", limit: "
              + limit
              + " in "
              + Duration.between(start, end).toMillis()
              + " ms on "
              + (executeEclAsStated ? "stated form" : "inferred form"));
    }

    validatePage(branch, ecl, page);
    return Objects.requireNonNull(
            page.getItems(), "response page unexpectedly empty for ECL " + ecl)
        .stream()
        .map(SnowstormDtoUtil::fromLinkedHashMap)
        .filter(c -> c.getActive() != null && c.getActive())
        .toList();
  }

  public List<SnowstormReferenceSetMember> getRefsetMembers(
      String branch, Collection<String> concepts, Set<String> referenceSetIds) {
    return getRefsetMembersMono(branch, concepts, referenceSetIds).block();
  }

  public Mono<List<SnowstormReferenceSetMember>> getRefsetMembersMono(
      String branch, Collection<String> concepts, Set<String> referenceSetIds) {
    return self.getRefsetMembers(branch, concepts, referenceSetIds, 0, 100)
        .mapNotNull(SnowstormItemsPageReferenceSetMember::getItems)
        .flatMapIterable(items -> items)
        .collectList();
  }

  /** Active members only - see the overload taking {@code includeInactive}. */
  public Mono<SnowstormItemsPageReferenceSetMember> getRefsetMembers(
      String branch,
      Collection<String> concepts,
      Set<String> referenceSetId,
      int offset,
      int limit) {
    return self.getRefsetMembers(branch, concepts, referenceSetId, offset, limit, false);
  }

  /**
   * @param includeInactive whether to return members that have been deactivated as well as active
   *     ones. Removing a released member deactivates it rather than deleting it, so a caller
   *     deciding whether a concept is already in a reference set has to see those: otherwise the
   *     concept looks absent and adding it again creates a second member for the same reference
   *     set and referenced component. That is what produced the duplicate BTS members behind the
   *     RVF assertion "There is a 1:1 relationship between the id and the key values in the SIMPLE
   *     REFSET snapshot" (#2073). Callers that are reading current membership - what a product
   *     looks like now - want the default of active only.
   */
  @Cacheable(
      value = CacheConstants.SNOWSTORM_REFSET_MEMBERS,
      keyGenerator = "branchAwareKeyGenerator")
  public Mono<SnowstormItemsPageReferenceSetMember> getRefsetMembers(
      String branch,
      Collection<String> concepts,
      Set<String> referenceSetId,
      int offset,
      int limit,
      boolean includeInactive) {
    SnowstormMemberSearchRequestComponent searchRequestComponent =
        new SnowstormMemberSearchRequestComponent();
    // Left unset rather than set to true, so Snowstorm does not filter on active at all.
    if (!includeInactive) {
      searchRequestComponent.active(true);
    }
    if (concepts != null) {
      searchRequestComponent.referencedComponentIds(List.copyOf(concepts));
    }
    if (referenceSetId != null && !referenceSetId.isEmpty()) {
      searchRequestComponent.referenceSet(String.join(" OR ", referenceSetId));
    }
    return getRefsetMembersApi()
        .findRefsetMembers(
            branch, searchRequestComponent, offset, Math.min(limit, 10000), languageHeader);
  }

  private ApiClient getApiClient() {
    ApiClient client = apiClient.get();
    if (client == null) {
      client = new ApiClient(snowStormApiClient);
      client.setBasePath(snowstormUrl);
      apiClient.set(client);
    }
    return client;
  }

  private ConceptsApi getConceptsApi() {
    ConceptsApi api = conceptsApi.get();

    if (api == null) {
      api = new ConceptsApi(getApiClient());
      conceptsApi.set(api);
    }
    return api;
  }

  private RefsetMembersApi getRefsetMembersApi() {
    RefsetMembersApi api = refsetMembersApi.get();

    if (api == null) {
      api = new RefsetMembersApi(getApiClient());
      refsetMembersApi.set(api);
    }
    return api;
  }

  @Cacheable(
      value = CacheConstants.SNOWSTORM_BROWSER_CONCEPTS,
      keyGenerator = "branchAwareKeyGenerator")
  public Mono<List<SnowstormConcept>> getBrowserConceptsAsList(
      String branch, Collection<String> concepts) {
    ConceptsApi api = getConceptsApi();
    SnowstormConceptBulkLoadRequestComponent request =
        new SnowstormConceptBulkLoadRequestComponent();
    request.conceptIds(List.copyOf(concepts));
    return api.getBrowserConcepts(branch, request, languageHeader).collectList();
  }

  public Flux<SnowstormConcept> getBrowserConcepts(String branch, Collection<String> concepts) {
    return self.getBrowserConceptsAsList(branch, concepts).flatMapMany(Flux::fromIterable);
  }

  public Mono<SnowstormConcept> getBrowserConcept(String branch, String conceptId) {
    return snowStormApiClient
        .get()
        .uri(
            uriBuilder ->
                uriBuilder.path("/browser/{branch}/concepts/{conceptId}").build(branch, conceptId))
        .retrieve()
        .bodyToMono(SnowstormConcept.class);
  }

  @Cacheable(
      value = CacheConstants.SNOWSTORM_RELATIONSHIPS,
      keyGenerator = "branchAwareKeyGenerator")
  public Mono<SnowstormItemsPageRelationship> getRelationships(String branch, String conceptId) {
    RelationshipsApi api = new RelationshipsApi(getApiClient());

    return api.findRelationships(
        branch, true, null, null, conceptId, null, null, null, null, null, null, languageHeader);
  }

  // Snowstorm's findRelationships expects the CharacteristicType enum name, not the SCTID
  // (900000000000227009).
  private static final String NON_DEFINING_CHARACTERISTIC_TYPE_NAME = "ADDITIONAL_RELATIONSHIP";

  /**
   * Fetch the named refset members from the branch. Used for scope-on-this-task lookups: the
   * traceability log gives us the IDs the task authored, and we ask Snowstorm for each so we can
   * inspect the current referencedComponentId / refsetId / released state.
   *
   * <p>A 404 on any id is logged and skipped. The traceability log claimed it existed, so a miss
   * usually means the component was deleted between traceability writing the activity and us
   * reading it (e.g. a concurrent revert), or the id is from a path that doesn't reach this branch
   * — neither warrants aborting the rest of the fan-out, but we shouldn't be silent about it
   * either. Other failures (5xx, timeout, deserialisation) propagate.
   *
   * <p>Implemented as a synchronous loop with per-id {@code .block()} rather than a reactive {@code
   * Flux.flatMap} chain. The latter subscribes follow-up calls from netty event-loop threads where
   * the request-scoped {@code SecurityContextHolder} ThreadLocal — relied on by the {@code
   * AuthHelper.addImsAuthCookie} filter — is empty, causing NPE on the IMS cookie.
   */
  public Mono<List<SnowstormReferenceSetMember>> fetchRefsetMembersByIds(
      String branch, Set<String> memberIds) {
    if (memberIds == null || memberIds.isEmpty()) return Mono.just(List.of());
    return Mono.fromSupplier(() -> fetchRefsetMembersByIdsSync(branch, memberIds));
  }

  private List<SnowstormReferenceSetMember> fetchRefsetMembersByIdsSync(
      String branch, Set<String> memberIds) {
    RefsetMembersApi api = getRefsetMembersApi();
    List<SnowstormReferenceSetMember> result = new ArrayList<>(memberIds.size());
    for (String id : memberIds) {
      try {
        SnowstormReferenceSetMember m = api.fetchMember(branch, id, languageHeader).block();
        if (m != null) result.add(m);
      } catch (WebClientResponseException.NotFound e) {
        log.warning(
            "Refset member "
                + id
                + " not found on branch "
                + branch
                + " — skipping (traceability log claimed it existed)");
      }
    }
    return result;
  }

  /**
   * Fetch the named relationships from the branch. Mirror of {@link #fetchRefsetMembersByIds} —
   * synchronous loop, 404 logged and skipped, other errors propagate.
   */
  public Mono<List<SnowstormRelationship>> fetchRelationshipsByIds(
      String branch, Set<String> relationshipIds) {
    if (relationshipIds == null || relationshipIds.isEmpty()) return Mono.just(List.of());
    return Mono.fromSupplier(() -> fetchRelationshipsByIdsSync(branch, relationshipIds));
  }

  private List<SnowstormRelationship> fetchRelationshipsByIdsSync(
      String branch, Set<String> relationshipIds) {
    RelationshipsApi api = new RelationshipsApi(getApiClient());
    List<SnowstormRelationship> result = new ArrayList<>(relationshipIds.size());
    for (String id : relationshipIds) {
      try {
        SnowstormRelationship r = api.fetchRelationship(branch, id, languageHeader).block();
        if (r != null) result.add(r);
      } catch (WebClientResponseException.NotFound e) {
        log.warning(
            "Relationship "
                + id
                + " not found on branch "
                + branch
                + " — skipping (traceability log claimed it existed)");
      }
    }
    return result;
  }

  /**
   * Active refset members on the branch whose referencedComponentId is one of the supplied concept
   * ids. Used by dangling-reference detection's scenario-B fan-out: when a concept is inactivated
   * on this task, every active member referencing it (whether on the task path or inherited) is
   * dangling and needs cleanup.
   */
  public Mono<List<SnowstormReferenceSetMember>> findActiveRefsetMembersForConcepts(
      String branch, Set<String> conceptIds) {
    if (conceptIds == null || conceptIds.isEmpty()) return Mono.just(List.of());
    SnowstormMemberSearchRequestComponent request =
        new SnowstormMemberSearchRequestComponent()
            .active(true)
            .referencedComponentIds(List.copyOf(conceptIds));
    return getRefsetMembersApi()
        .findRefsetMembers(branch, request, 0, 10000, languageHeader)
        .map(
            page ->
                page.getItems() == null ? List.<SnowstormReferenceSetMember>of() : page.getItems());
  }

  /**
   * Active non-defining relationships on the branch where source or destination is one of the
   * supplied concept ids. Snowstorm's findRelationships filters by a single source or destination
   * per call, so we issue a fan-out (2N requests) and dedupe by relationshipId.
   *
   * <p>Synchronous loop rather than reactive fan-out for the same reason as {@link
   * #fetchRefsetMembersByIds}: each follow-up Snowstorm call needs the IMS auth filter to run on a
   * thread that has the request's SecurityContextHolder.
   */
  public Mono<List<SnowstormRelationship>> findActiveNonDefiningRelationshipsForConcepts(
      String branch, Set<String> conceptIds) {
    if (conceptIds == null || conceptIds.isEmpty()) return Mono.just(List.of());
    return Mono.fromSupplier(
        () -> findActiveNonDefiningRelationshipsForConceptsSync(branch, conceptIds));
  }

  private List<SnowstormRelationship> findActiveNonDefiningRelationshipsForConceptsSync(
      String branch, Set<String> conceptIds) {
    RelationshipsApi api = new RelationshipsApi(getApiClient());
    Map<String, SnowstormRelationship> byId = new java.util.LinkedHashMap<>();
    for (String id : conceptIds) {
      addRelationshipsTo(byId, api, branch, id, /* asSource= */ true);
      addRelationshipsTo(byId, api, branch, id, /* asSource= */ false);
    }
    return List.copyOf(byId.values());
  }

  private void addRelationshipsTo(
      Map<String, SnowstormRelationship> byId,
      RelationshipsApi api,
      String branch,
      String conceptId,
      boolean asSource) {
    SnowstormItemsPageRelationship page =
        api.findRelationships(
                branch,
                /* active= */ true,
                /* module= */ null,
                /* effectiveTime= */ null,
                /* source= */ asSource ? conceptId : null,
                /* type= */ null,
                /* destination= */ asSource ? null : conceptId,
                NON_DEFINING_CHARACTERISTIC_TYPE_NAME,
                /* preferredOrAcceptableIn= */ null,
                /* offset= */ 0,
                /* limit= */ 10000,
                languageHeader)
            .block();
    if (page == null || page.getItems() == null) return;
    for (SnowstormRelationship r : page.getItems()) {
      if (r.getRelationshipId() != null) byId.putIfAbsent(r.getRelationshipId(), r);
    }
  }

  public void deleteRefsetMember(String branch, String memberId) {
    try {
      getRefsetMembersApi()
          .deleteMembers(
              branch, new SnowstormMemberIdsPojoComponent().memberIds(Set.of(memberId)), false)
          .block();
    } catch (RuntimeException e) {
      throw new LingoProblem(
          "Failed to delete refset member "
              + memberId
              + " on branch "
              + branch
              + ": "
              + e.getMessage(),
          e);
    }
  }

  public void inactivateRefsetMember(String branch, SnowstormReferenceSetMember member) {
    try {
      SnowstormReferenceSetMemberViewComponent view =
          new SnowstormReferenceSetMemberViewComponent()
              .memberId(member.getMemberId())
              .active(false)
              .refsetId(member.getRefsetId())
              .moduleId(member.getModuleId())
              .referencedComponentId(member.getReferencedComponentId())
              .additionalFields(member.getAdditionalFields());
      // updateMember in the generated client takes (branch, uuid, view).
      getRefsetMembersApi().updateMember(branch, member.getMemberId(), view).block();
    } catch (RuntimeException e) {
      throw new LingoProblem(
          "Failed to inactivate refset member "
              + member.getMemberId()
              + " on branch "
              + branch
              + ": "
              + e.getMessage(),
          e);
    }
  }

  /**
   * Deletes a concept and its components (descriptions, axioms, relationships) on the given branch.
   * Snowstorm's concept-delete cascades these but does NOT cascade arbitrary refset memberships
   * pointing to the concept — those must be removed separately before calling this method.
   *
   * <p>Snowstorm refuses to delete released concepts unless {@code force=true}; this method always
   * passes {@code force=false}. Callers must therefore only invoke this for unreleased concepts —
   * the use case being concepts created in the current authoring task that are now being replaced
   * before ever being versioned. Inactivating an unreleased concept (the PUT path) is rejected by
   * Snowstorm with a 500; the correct lifecycle is to delete.
   */
  public void deleteConcept(String branch, String conceptId) {
    try {
      getConceptsApi().deleteConcept(branch, conceptId, false).block();
    } catch (RuntimeException e) {
      throw new LingoProblem(
          "Failed to delete concept " + conceptId + " on branch " + branch + ": " + e.getMessage(),
          e);
    }
  }

  public void deleteRelationship(String branch, String relationshipId) {
    try {
      new RelationshipsApi(getApiClient())
          .deleteRelationship(branch, relationshipId, false)
          .block();
    } catch (RuntimeException e) {
      throw new LingoProblem(
          "Failed to delete relationship "
              + relationshipId
              + " on branch "
              + branch
              + ": "
              + e.getMessage(),
          e);
    }
  }

  // Snowstorm does not expose a relationship update endpoint directly. Inactivating a
  // released non-defining relationship requires fetching the parent concept via the
  // browser API, flipping the relationship's active flag, and PUTting the concept back.
  public void inactivateRelationship(String branch, SnowstormRelationship relationship) {
    String relationshipId = relationship.getRelationshipId();
    String sourceId = relationship.getSourceId();
    if (sourceId == null) {
      throw new LingoProblem(
          "Cannot inactivate relationship " + relationshipId + " — sourceId is null");
    }
    try {
      SnowstormConcept parent = getBrowserConcept(branch, sourceId).block();
      if (parent == null || parent.getRelationships() == null) {
        throw new LingoProblem(
            "Source concept "
                + sourceId
                + " not found or has no relationships on branch "
                + branch);
      }
      boolean found = false;
      for (SnowstormRelationship r : parent.getRelationships()) {
        if (relationshipId.equals(r.getRelationshipId())) {
          r.setActive(false);
          found = true;
          break;
        }
      }
      if (!found) {
        throw new LingoProblem(
            "Relationship "
                + relationshipId
                + " not found on source concept "
                + sourceId
                + " on branch "
                + branch);
      }
      ensureDefinitionStatusId(parent);
      updateConcept(branch, sourceId, parent, false);
    } catch (LingoProblem lp) {
      throw lp;
    } catch (RuntimeException e) {
      throw new LingoProblem(
          "Failed to inactivate relationship "
              + relationshipId
              + " on branch "
              + branch
              + ": "
              + e.getMessage(),
          e);
    }
  }

  // Snowstorm's browser GET returns a concept's definitionStatus (the enum name, e.g. "PRIMITIVE")
  // but not its definitionStatusId — yet the browser PUT rejects a null definitionStatusId with
  // "Invalid property value definitionStatusId must not be null". A GET -> mutate -> PUT round-trip
  // (how we inactivate a released relationship) therefore fails for any concept whose fetched form
  // omits the id, which is the case for retired concepts. Backfill the id from the status so the
  // PUT survives. No-op when the id is already present or the status is unknown.
  private static void ensureDefinitionStatusId(SnowstormConcept concept) {
    if (concept.getDefinitionStatusId() != null || concept.getDefinitionStatus() == null) {
      return;
    }
    concept.setDefinitionStatusId(
        SnomedConstants.PRIMITIVE.name().equals(concept.getDefinitionStatus())
            ? SnomedConstants.PRIMITIVE.getValue()
            : SnomedConstants.DEFINED.getValue());
  }

  public Collection<SnowstormReferenceSetMember> getAllRefsetMembers(
      String branch, Collection<String> concepts, String referenceSetId, String module, int limit) {
    SnowstormMemberSearchRequestComponent searchRequestComponent =
        new SnowstormMemberSearchRequestComponent();
    searchRequestComponent.active(true);
    if (concepts != null) {
      searchRequestComponent.referencedComponentIds(List.copyOf(concepts));
    }
    if (referenceSetId != null) {
      searchRequestComponent.referenceSet(referenceSetId);
    }

    List<SnowstormReferenceSetMember> allMembers = new ArrayList<>();
    String searchAfter = ""; // Start with empty search after

    while (true) {
      // Fetch the current page of refset members
      SnowstormItemsPageReferenceSetMember page =
          getRefsetMembersApi()
              .findRefsetMembers1(
                  branch,
                  referenceSetId,
                  module,
                  null,
                  null,
                  null,
                  null,
                  null,
                  null,
                  null, // Use searchAfter here
                  0,
                  limit,
                  searchAfter,
                  languageHeader)
              .block();

      // Add current page items to the complete list
      List<SnowstormReferenceSetMember> currentItems = page.getItems();
      if (currentItems == null || currentItems.isEmpty()) {
        // No more items to retrieve
        break;
      }

      allMembers.addAll(currentItems);

      // Update searchAfter for the next iteration
      searchAfter = page.getSearchAfter();

      // Optional: Break if no more search after value (depending on API behavior)
      if (searchAfter == null || searchAfter.isEmpty()) {
        break;
      }
    }

    return allMembers;
  }

  public Mono<SnowstormItemsPageReferenceSetMember> getRefsetMembersByAdditionalFieldSets(
      String branch,
      Map<String, Set<String>> additionalFieldSets,
      String referenceSetId,
      int offset,
      int limit) {

    SnowstormMemberSearchRequestComponent searchRequestComponent =
        new SnowstormMemberSearchRequestComponent();
    searchRequestComponent
        .active(true)
        .referenceSet(referenceSetId)
        .additionalFieldSets(additionalFieldSets);
    return getRefsetMembersApi()
        .findRefsetMembers(
            branch, searchRequestComponent, offset, Math.min(limit, 10000), languageHeader);
  }

  public SnowstormConceptView createConcept(
      String branch, SnowstormConceptView concept, boolean validate) {
    waitForBranchLock(branch);
    return getConceptsApi().createConcept(branch, concept, validate, languageHeader).block();
  }

  public SnowstormConceptView updateConceptView(
      String branch, String conceptId, SnowstormConceptView concept, boolean validate) {
    waitForBranchLock(branch);
    try {
      // Serialize the concept to JSON string to see what's being sent
      objectMapper.setSerializationInclusion(JsonInclude.Include.NON_NULL);
      String conceptJson = objectMapper.writeValueAsString(concept);
      log.info(String.format("Sending concept update request: %s", conceptJson));
    } catch (Exception e) {
      log.severe("Error serializing concept object");
    }
    return getConceptsApi()
        .updateConcept(branch, conceptId, concept, validate, languageHeader)
        .block();
  }

  public SnowstormConcept updateConcept(
      String branch, String conceptId, SnowstormConcept concept, boolean validate) {
    waitForBranchLock(branch);
    ObjectMapper customMapper =
        new ObjectMapper().setSerializationInclusion(JsonInclude.Include.NON_NULL);

    // Create a custom encoder with this mapper
    Jackson2JsonEncoder encoder = new Jackson2JsonEncoder(customMapper, MediaType.APPLICATION_JSON);

    return snowStormApiClient
        .mutate()
        .codecs(configurer -> configurer.defaultCodecs().jackson2JsonEncoder(encoder))
        .build()
        .put()
        .uri(
            uriBuilder ->
                uriBuilder
                    .path("/browser/{branch}/concepts/{conceptId}")
                    .queryParam("validate", validate)
                    .build(branch, conceptId))
        .bodyValue(concept)
        .retrieve()
        .bodyToMono(SnowstormConcept.class)
        .block();
  }

  /**
   * Snowstorm reports a lock it could not take as the batch's failure <em>message</em>, not as a
   * distinct status, so the text is the only signal available. Matched narrowly on the phrase
   * Snowstorm emits when acquiring a branch lock fails.
   */
  private static boolean isBranchLockedMessage(String message) {
    return message != null && message.toLowerCase(Locale.ROOT).contains("already locked");
  }

  /**
   * Converts a batch that failed because the branch was locked into a {@link BranchLockedProblem}
   * (423) rather than letting it surface as a 500.
   *
   * <p>{@link #waitForBranchLock} already waits out a lock that is present when the request starts,
   * but the branch can be locked in the window between that check passing and Snowstorm beginning
   * the batch - a classification or promotion kicking off on the task is enough. That is an
   * expected, transient race, not a server fault, and an author can act on it.
   *
   * <p>The batch itself writes nothing in this case: Snowstorm takes the branch lock before it
   * applies any content, so failing to acquire it fails the job before the first change. Earlier
   * steps of the same request may already have been written though - {@code
   * ProductCreationService.createAndUpdate} writes property-only updates in one batch and the
   * created concepts in another - so the caller is told to check rather than assured nothing
   * happened.
   */
  private static void throwIfBatchFailedOnBranchLock(String branch, String message) {
    if (isBranchLockedMessage(message)) {
      throw new BranchLockedProblem(
          branch,
          message,
          "The branch was free when this request started and was locked before the change could be"
              + " written, so this batch applied nothing. Wait for the task to finish what it is"
              + " doing and try again. Earlier steps of the same save may already have been"
              + " written, so re-open the product to check before retrying.");
    }
  }

  private static String joinConceptIds(SnowstormAsyncConceptChangeBatch batch) {
    // Not Objects.requireNonNull: a batch that failed before it did any work reports no concept
    // ids, and an NPE here would replace Snowstorm's actual failure message with a useless one.
    return batch.getConceptIds() == null
        ? ""
        : batch.getConceptIds().stream().map(Object::toString).collect(Collectors.joining(","));
  }

  @SuppressWarnings("java:S1192")
  public List<SnowstormConceptMini> createUpdateBulkConcepts(
      String branch, Collection<SnowstormConceptView> concepts) throws InterruptedException {
    waitForBranchLock(branch);

    if (log.isLoggable(Level.FINE)) {
      log.fine("Bulk creating/updating concepts: " + concepts.size() + " on branch: " + branch);
    }
    ResponseEntity<Void> response =
        getConceptsApi()
            .createUpdateConceptBulkChangeWithResponseSpec(branch, new ArrayList<>(concepts))
            .toBodilessEntity()
            .block();
    URI location =
        Objects.requireNonNull(response, "Bulk request must have a non-null response")
            .getHeaders()
            .getLocation();

    if (location == null) {
      throw new BatchSnowstormRequestFailedProblem(
          "Batch failed creating/updating concepts on branch '"
              + branch
              + "' - no location was provided, response was "
              + response);
    }

    log.fine("Batch location: " + location);

    Set<String> ids =
        concepts.stream().map(SnowstormConceptView::getConceptId).collect(Collectors.toSet());
    boolean complete = false;
    int attempts = 0;
    String lastMessage = "";
    while (!complete && attempts++ < maxBatchChecks) {
      log.fine("Checking batch status: " + location);
      SnowstormAsyncConceptChangeBatch batch =
          snowStormApiClient
              .get()
              .uri(location)
              .retrieve()
              .bodyToMono(SnowstormAsyncConceptChangeBatch.class)
              .block();

      if (batch == null) {
        throw new LingoProblem(
            "no-batch",
            "No batch from Snowstorm",
            HttpStatus.BAD_GATEWAY,
            "No batch from Snowstorm for creating/updating concepts on branch '" + branch + "'");
      }

      if (log.isLoggable(Level.FINE)) {
        log.fine("Batch status: " + batch.getStatus());
        log.fine("Batch content was " + batch);
      }

      if (batch.getStatus() == StatusEnum.COMPLETED) {
        if (batch.getConceptIds() == null || batch.getConceptIds().isEmpty()) {
          throw new BatchSnowstormRequestFailedProblem(
              "Batch failed creating/updating concepts on branch '"
                  + branch
                  + "' - batch completed with no concept ids");
        }

        Collection<String> batchIds = batch.getConceptIds().stream().map(String::valueOf).toList();
        if (!ids.containsAll(batchIds) || !batchIds.containsAll(ids)) {
          throw new BatchSnowstormRequestFailedProblem(
              "Failed create/update concepts in batch "
                  + batch.getId()
                  + " on branch '"
                  + branch
                  + "', created ids "
                  + Objects.requireNonNull(batch.getConceptIds()).stream()
                      .map(Object::toString)
                      .collect(Collectors.joining(","))
                  + " do not match request ids"
                  + String.join(", ", ids));
        }
        complete = true;
      } else if (batch.getStatus() == StatusEnum.FAILED) {
        throwIfBatchFailedOnBranchLock(branch, batch.getMessage());
        throw new BatchSnowstormRequestFailedProblem(
            "The batch "
                + batch.getId()
                + " to create/update concepts "
                + joinConceptIds(batch)
                + " failed on '"
                + branch
                + "' message was "
                + batch.getMessage());
      }
      log.fine("Sleeping for " + delayBetweenBatchChecks + " ms");
      Thread.sleep(delayBetweenBatchChecks);
      lastMessage = batch.getMessage();
    }

    if (!complete) {
      throwIfBatchFailedOnBranchLock(branch, lastMessage);
      throw new BatchSnowstormRequestFailedProblem(
          "Batch timed out creating/updating concepts on branch '"
              + branch
              + "' last message from Snowstorm was "
              + lastMessage);
    }

    return self.getConceptsById(branch, ids);
  }

  public List<String> createRefsetMembers(
      String branch,
      List<SnowstormReferenceSetMemberViewComponent> referenceSetMemberViewComponents)
      throws InterruptedException {
    waitForBranchLock(branch);

    log.fine(
        "Bulk creating refset members: "
            + referenceSetMemberViewComponents.size()
            + " on branch: "
            + branch);
    URI location =
        Objects.requireNonNull(
                getRefsetMembersApi()
                    .createUpdateMembersBulkChangeWithResponseSpec(
                        branch, referenceSetMemberViewComponents)
                    .toBodilessEntity()
                    .block())
            .getHeaders()
            .getLocation();

    if (location == null) {
      throw new LingoProblem(
          "batch-failed",
          "Batch failed",
          HttpStatus.INTERNAL_SERVER_ERROR,
          "Batch failed creating refset members on branch '" + branch + "'");
    }

    boolean complete = false;
    int attempts = 0;
    List<String> refsetIds = Collections.emptyList();
    String lastMessage = "";
    while (!complete && attempts++ < maxBatchChecks) {
      log.fine("Checking batch status: " + location);
      SnowstormAsyncRefsetMemberChangeBatch batch =
          snowStormApiClient
              .get()
              .uri(location)
              .retrieve()
              .bodyToMono(SnowstormAsyncRefsetMemberChangeBatch.class)
              .block();

      if (batch == null) {
        throw new LingoProblem(
            "no-batch",
            "No batch from Snowstorm",
            HttpStatus.BAD_GATEWAY,
            "No batch from Snowstorm for creating refset members on branch '" + branch + "'");
      }

      if (batch.getStatus() == SnowstormAsyncRefsetMemberChangeBatch.StatusEnum.COMPLETED) {
        log.fine("Batch completed");
        if (referenceSetMemberViewComponents.size()
            != Objects.requireNonNull(batch.getMemberIds()).size()) {
          throw new BatchSnowstormRequestFailedProblem(
              "Failed checking catch refset member create branch '"
                  + branch
                  + "', created refset member count "
                  + batch.getMemberIds().size()
                  + " does not match request size"
                  + referenceSetMemberViewComponents.size());
        }
        complete = true;
        refsetIds = batch.getMemberIds();
      } else if (batch.getStatus() == SnowstormAsyncRefsetMemberChangeBatch.StatusEnum.FAILED) {
        throw new BatchSnowstormRequestFailedProblem(
            "Batch failed for refset members on branch '"
                + branch
                + "' message was "
                + batch.getMessage());
      }
      log.fine("Sleeping for " + delayBetweenBatchChecks + " ms");
      Thread.sleep(delayBetweenBatchChecks);
      lastMessage = batch.getMessage();
    }

    if (!complete) {
      throw new BatchSnowstormRequestFailedProblem(
          "Batch failed creating refset members on branch '"
              + branch
              + "' message was "
              + lastMessage);
    }

    return refsetIds;
  }

  public void removeRefsetMembers(String branch, Set<SnowstormReferenceSetMember> members)
      throws InterruptedException {
    waitForBranchLock(branch);

    Set<SnowstormReferenceSetMember> memberToDeactivate =
        members.stream()
            .filter(member -> Objects.requireNonNull(member.getReleased()).equals(true))
            .collect(Collectors.toSet());

    if (!memberToDeactivate.isEmpty()) {
      log.fine(
          "Bulk deactivating refset members: "
              + memberToDeactivate.size()
              + " on branch: "
              + branch);
    }

    Set<String> memberIdsToDelete =
        members.stream()
            .filter(member -> Objects.requireNonNull(member.getReleased()).equals(false))
            .map(SnowstormReferenceSetMember::getMemberId)
            .collect(Collectors.toSet());

    if (!memberIdsToDelete.isEmpty()) {
      log.fine(
          "Bulk deleting refset members: " + memberIdsToDelete.size() + " on branch: " + branch);
    }

    // Force must always be false, this is snowstorm api protection.
    if (!memberIdsToDelete.isEmpty()) {
      Mono<Void> deleteMono =
          getRefsetMembersApi()
              .deleteMembers(
                  branch,
                  new SnowstormMemberIdsPojoComponent().memberIds(memberIdsToDelete),
                  false);

      deleteMono
          .then(Mono.just(201))
          .onErrorResume(
              WebClientResponseException.class,
              e -> {
                log.severe(
                    "Failed Deleting refset members: "
                        + memberIdsToDelete.size()
                        + " on branch: "
                        + branch);
                return Mono.just(e.getStatusCode().value());
              })
          .block();

      log.fine("Deleted refset members: " + memberIdsToDelete.size() + " on branch: " + branch);
    }

    if (!memberToDeactivate.isEmpty()) {
      List<SnowstormReferenceSetMemberViewComponent> deactivatedMembersWithActiveFalse =
          memberToDeactivate.stream()
              .map(
                  member -> {
                    return new SnowstormReferenceSetMemberViewComponent()
                        .active(false)
                        .refsetId(member.getRefsetId())
                        .moduleId(member.getModuleId())
                        .referencedComponentId(member.getReferencedComponentId())
                        .additionalFields(member.getAdditionalFields())
                        .memberId(member.getMemberId());
                  })
              .toList();

      createRefsetMembers(branch, deactivatedMembersWithActiveFalse);

      log.fine(
          "Deleted refset members: "
              + deactivatedMembersWithActiveFalse.size()
              + " on branch: "
              + branch);
    }
  }

  @Cacheable(
      value = CacheConstants.SNOWSTORM_CONCEPTS_BY_TERM,
      keyGenerator = "branchAwareKeyGenerator")
  public List<SnowstormConceptMini> getConceptsByTerm(String branch, String term) {
    if (term.length() > 250) {
      throw new LingoProblem(
          "invalid-search-parameters",
          "Search term can not have more than 250 characters.",
          HttpStatus.BAD_REQUEST,
          "Search term can not have more than 250 characters on branch '" + branch + "'");
    }
    SnowstormItemsPageObject page =
        getConceptsApi()
            .findConcepts(
                branch, null, null, null, term, null, null, null, null, null, null, null, null,
                null, null, null, null, false, 0, null, null, null)
            .block();

    if (page == null) {
      throw new LingoProblem(
          "no-page",
          "No page from Snowstorm for concepts",
          HttpStatus.INTERNAL_SERVER_ERROR,
          "No page from Snowstorm for concepts on branch '" + branch + "'");
    }

    return Objects.requireNonNull(page.getItems(), "page returned that contains null items")
        .stream()
        .map(SnowstormDtoUtil::fromLinkedHashMap)
        .toList();
  }

  /**
   * POST-based bulk concept lookup. Uses {@code /browser/{branch}/concepts/bulk-load} so the
   * conceptIds travel in the request body — safer than {@link #getConceptsById(String, Set)} when
   * the id set is large enough that the GET form's repeated {@code conceptIds=} query params would
   * overrun reverse-proxy URI length limits. Returns SnowstormConceptMini values (id, active flag,
   * PT) extracted from the full browser-concept responses.
   *
   * <p>Not @Cacheable — the BranchAwareKeyGenerator depends on the request-scoped branch timestamp
   * service, so any caller that invokes this from a Reactor scheduler thread (rather than the
   * request thread) would trip ScopeNotActiveException. Callers should invoke this on the request
   * thread.
   */
  public List<SnowstormConceptMini> getConceptsByIdViaSearch(String branch, Set<String> ids) {
    if (ids == null || ids.isEmpty()) return List.of();
    SnowstormConceptBulkLoadRequestComponent request =
        new SnowstormConceptBulkLoadRequestComponent().conceptIds(List.copyOf(ids));
    List<SnowstormConcept> concepts =
        getConceptsApi().getBrowserConcepts(branch, request, languageHeader).collectList().block();
    if (concepts == null) return List.of();
    return concepts.stream()
        .map(
            c ->
                new SnowstormConceptMini()
                    .conceptId(c.getConceptId())
                    .active(c.getActive())
                    .pt(c.getPt())
                    .fsn(c.getFsn()))
        .toList();
  }

  public List<SnowstormConceptMini> getConceptsById(String branch, Set<String> ids) {
    SnowstormItemsPageObject page =
        getConceptsApi()
            .findConcepts(
                branch,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                ids,
                false,
                0,
                ids.size(),
                null,
                null)
            .block();

    if (page == null) {
      throw new LingoProblem(
          "no-page",
          "No page from Snowstorm for concepts",
          HttpStatus.INTERNAL_SERVER_ERROR,
          "No page from Snowstorm for concepts on branch '" + branch + "'");
    }

    return Objects.requireNonNull(page.getItems(), "page returned that contains null items")
        .stream()
        .map(SnowstormDtoUtil::fromLinkedHashMap)
        .toList();
  }

  public void checkForDuplicateFsn(String fsn, String branch) {
    String searchTerm = (fsn.length() > 250) ? fsn.substring(0, 250) : fsn;

    List<SnowstormConceptMini> existingConcepts = self.getConceptsByTerm(branch, searchTerm);

    boolean isDuplicate =
        existingConcepts.stream()
            .anyMatch(
                concept ->
                    Objects.requireNonNull(
                            Objects.requireNonNull(
                                    concept.getFsn(),
                                    "concept " + concept.getConceptId() + " contains no FSN")
                                .getTerm(),
                            "concept " + concept.getConceptId() + " FSN contains no term")
                        .equals(fsn));

    if (isDuplicate) {
      throw new ProductAtomicDataValidationProblem(
          String.format(
              "A concept with the name '%s' already exists. Cannot create a new concept with the same name.",
              fsn));
    }
  }

  @Cacheable(cacheNames = CacheConstants.COMPOSITE_UNIT_CACHE)
  public boolean isCompositeUnit(String branch, SnowstormConceptMini unit) {
    SnowstormItemsPageRelationship page =
        self.getRelationships(branch, unit.getConceptId()).block();
    if (page == null) {
      throw new LingoProblem(
          "no-page",
          "No page from Snowstorm for unit relationships",
          HttpStatus.INTERNAL_SERVER_ERROR,
          "No page from Snowstorm for unit relationships '"
              + unit.getConceptId()
              + "' on branch '"
              + branch
              + "'");
    }
    return Objects.requireNonNull(page.getItems(), "page returned containing null items").stream()
        .filter(r -> r.getActive() != null && r.getActive())
        .anyMatch(
            r ->
                r.getTypeId().equals(AmtConstants.HAS_NUMERATOR_UNIT.getValue())
                    || r.getTypeId().equals(AmtConstants.HAS_DENOMINATOR_UNIT.getValue()));
  }

  @Cacheable(cacheNames = CacheConstants.UNIT_NUMERATOR_DENOMINATOR_CACHE)
  public Pair<SnowstormConceptMini, SnowstormConceptMini> getNumeratorAndDenominatorUnit(
      String branch, String unit) {
    List<SnowstormRelationship> relationships =
        Objects.requireNonNull(
                self.getRelationships(branch, unit).block(),
                "unit should have relationships: " + unit)
            .getItems();

    if (relationships == null) {
      throw new ProductAtomicDataValidationProblem(
          "Composite unit " + unit + " has no relationships");
    }

    List<SnowstormConceptMini> numerators =
        relationships.stream()
            .filter(r -> r.getActive() == null || r.getActive())
            .filter(r -> r.getTypeId().equals(AmtConstants.HAS_NUMERATOR_UNIT.getValue()))
            .map(SnowstormRelationship::getTarget)
            .toList();

    if (numerators.size() != 1) {
      throw new ProductAtomicDataValidationProblem(
          "Composite unit "
              + unit
              + " has unexpected number of numerator unit "
              + numerators.size());
    }

    List<SnowstormConceptMini> denominators =
        relationships.stream()
            .filter(r -> r.getActive() == null || r.getActive())
            .filter(r -> r.getTypeId().equals(AmtConstants.HAS_DENOMINATOR_UNIT.getValue()))
            .map(SnowstormRelationship::getTarget)
            .toList();

    if (denominators.size() != 1) {
      throw new ProductAtomicDataValidationProblem(
          "Composite unit "
              + unit
              + " has unexpected number of denominator unit "
              + denominators.size());
    }

    return Pair.of(numerators.iterator().next(), denominators.iterator().next());
  }

  public SnowstormReferenceSetMemberViewComponent createRefsetMembership(
      String branch, String refsetId, String memberId, boolean active, String moduleId) {
    SnowstormReferenceSetMemberViewComponent refsetMember =
        new SnowstormReferenceSetMemberViewComponent();
    refsetMember
        .active(active)
        .refsetId(refsetId)
        .referencedComponentId(memberId)
        .moduleId(moduleId);
    return createRefsetMembership(branch, refsetMember);
  }

  public SnowstormReferenceSetMemberViewComponent createRefsetMembership(
      String branch, SnowstormReferenceSetMemberViewComponent refsetMember) {
    return getRefsetMembersApi().createMember(branch, refsetMember).block();
  }

  public void createRefsetMemberships(
      String branch, Collection<SnowstormReferenceSetMemberViewComponent> refsetMember) {
    getRefsetMembersApi()
        .createUpdateMembersBulkChangeWithResponseSpec(branch, new ArrayList<>(refsetMember))
        .onStatus(
            HttpStatusCode::isError,
            response -> {
              log.severe("Error creating refset members: " + response.statusCode());
              return response
                  .bodyToMono(String.class)
                  .flatMap(
                      errorBody -> {
                        log.severe("Error response body: " + errorBody);
                        return Mono.error(
                            new WebClientResponseException(
                                response.statusCode().value(),
                                "Error creating refset members: " + response.statusCode(),
                                response.headers().asHttpHeaders(),
                                errorBody.getBytes(),
                                StandardCharsets.UTF_8));
                      });
            })
        .toBodilessEntity()
        .block();
  }

  @Cacheable(cacheNames = CacheConstants.SNOWSTORM_STATUS_CACHE)
  public SnowstormStatus getStatus(String codeSystem) {
    String effectiveDate = ClientHelper.getEffectiveDate(getApiClient().getWebClient(), codeSystem);
    Status status = ClientHelper.getStatus(getApiClient().getWebClient(), "version");
    return SnowstormStatus.builder()
        .effectiveDate(effectiveDate)
        .version(status.getVersion())
        .running(status.isRunning())
        .build();
  }

  @Cacheable(
      value = CacheConstants.SNOWSTORM_CONCEPT_IDS_EXIST,
      keyGenerator = "branchAwareKeyGenerator")
  public Collection<String> conceptIdsThatExist(String branch, Set<String> specifiedConceptIds) {
    Mono<SnowstormItemsPageObject> concepts =
        getConceptsApi()
            .findConcepts(
                branch,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                specifiedConceptIds,
                true,
                0,
                specifiedConceptIds.size(),
                null,
                null);
    return concepts
        .map(
            p ->
                Objects.requireNonNull(p.getItems(), "page returned containing null items").stream()
                    .map(o -> (String) o)
                    .toList())
        .block();
  }

  public Mono<List<String>> getConceptIdsChangedOnTask(String branch) {
    if (!BranchPatternMatcher.isTaskPattern(branch)) {
      return Mono.fromSupplier(List::of);
    }
    return self.getConceptsForBranch(branch);
  }

  public Mono<List<String>> getConceptIdsChangedOnProject(String branch) {
    String project = branch;
    if (BranchPatternMatcher.isTaskPattern(branch)) {
      project = BranchPatternMatcher.getProjectFromTask(branch);
    }
    return self.getConceptsForBranch(project);
  }

  @Cacheable(
      value = CacheConstants.SNOWSTORM_CONCEPTS_FOR_BRANCH,
      keyGenerator = "branchAwareKeyGenerator")
  @NotNull
  public Mono<List<String>> getConceptsForBranch(String branch) {
    Mono<SnowstormItemsPageObject> concepts =
        getConceptsApi()
            .findConcepts(
                branch, null, null, null, null, null, null, null, null, null, null, null, null,
                null, false, null, null, true, 0, 10000, null, null);

    return concepts.map(
        p ->
            p.getItems() == null ? List.of() : p.getItems().stream().map(o -> (String) o).toList());
  }

  public Mono<SnowstormBranchPojo> getBranchMetadata(String branch) {
    return new BranchingApi(getApiClient()).retrieveBranch(branch, false);
  }

  public Long getBranchHeadAndBaseTimestamp(String branch) {
    log.fine("Retrieving branch head timestamp for branch " + branch);

    return getBranchMetadata(branch)
        .map(pojo -> pojo.getHeadTimestamp() + pojo.getBaseTimestamp())
        .blockOptional()
        .orElse(null);
  }

  @Cacheable(
      value = CacheConstants.SNOWSTORM_HIST_ASSOC_FOR_BRANCH,
      keyGenerator = "branchAwareKeyGenerator")
  public Mono<List<SnowstormReferenceSetMember>> getHistoricalAssociations(
      String branch, String conceptId) {
    log.fine(
        "Retrieving historical associations for concept " + conceptId + " on branch " + branch);

    return getRefsetMembersApi()
        .findRefsetMembers1(
            branch,
            String.join(" OR ", HistoricalAssociationReferenceSet.getRefsetIds()),
            null,
            null,
            true,
            null,
            Set.of(conceptId),
            null,
            null,
            null,
            0,
            100,
            null,
            languageHeader)
        .mapNotNull(SnowstormItemsPageReferenceSetMember::getItems);
  }

  public void waitForBranchLock(String branch) {
    // check if the branch is locked
    // if it is, wait until it is unlocked
    // try only the configured number of times
    // pause for a configured amount of time between checks
    int attempts = 0;
    String lockMessage = null;
    while (attempts < maxBranchLockChecks) {
      try {
        final SnowstormBranchPojo branchMetadata = getBranchMetadata(branch).block();
        if (branchMetadata == null) {
          throw new LingoProblem(
              "branch-not-found",
              "Branch metadata not found",
              HttpStatus.NOT_FOUND,
              "Branch metadata not found for branch '" + branch + "'");
        }
        if (Boolean.TRUE.equals(branchMetadata.getLocked())) {
          lockMessage = getLockMessage(branchMetadata);
          log.warning(
              "Branch "
                  + branch
                  + " is locked, waiting for it to be unlocked."
                  + (lockMessage != null ? " Lock message: " + lockMessage : ""));
          Thread.sleep(delayBetweenBranchLockChecks);
          attempts++;
        } else {
          if (attempts > 0) {
            log.info("Branch " + branch + " is now unlocked. " + attempts + " attempts made.");
          }
          return;
        }
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        throw new LingoProblem("Interrupted while waiting for branch lock", e);
      }
    }

    throw new BranchLockedProblem(branch, lockMessage);
  }

  private String getLockMessage(SnowstormBranchPojo branchMetadata) {
    String lockMessage = null;
    try {
      lockMessage =
          branchMetadata.getMetadata() != null && branchMetadata.getMetadata().containsKey("lock")
              ? objectMapper.writeValueAsString(branchMetadata.getMetadata().get("lock"))
              : null;
    } catch (JsonProcessingException e) {
      log.warning("Failed to parse lock message: " + e.getMessage());
    }
    return lockMessage;
  }

  public void throwIfBranchLocked(String branch) {
    final SnowstormBranchPojo branchMetadata = getBranchMetadata(branch).block();
    if (branchMetadata == null) {
      throw new LingoProblem(
          "branch-not-found",
          "Branch metadata not found",
          HttpStatus.NOT_FOUND,
          "Branch metadata not found for branch '" + branch + "'");
    } else if (Boolean.TRUE.equals(branchMetadata.getLocked())) {
      final String lockMessage =
          branchMetadata.getMetadata() != null
              ? (String) branchMetadata.getMetadata().get("lock")
              : null;
      throw new BranchLockedProblem(branch, lockMessage);
    }
  }
}
