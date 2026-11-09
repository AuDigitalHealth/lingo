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
package au.gov.digitalhealth.tickets.controllers;

import static com.github.tomakehurst.wiremock.client.WireMock.configureFor;

import au.gov.digitalhealth.lingo.config.SergioMockConfig;
import au.gov.digitalhealth.lingo.config.SubmissionGatewayMockConfig;
import au.gov.digitalhealth.tickets.AdditionalFieldValueDto;
import au.gov.digitalhealth.tickets.CommentDto;
import au.gov.digitalhealth.tickets.JsonFieldDto;
import au.gov.digitalhealth.tickets.TicketBacklogDto;
import au.gov.digitalhealth.tickets.TicketDto;
import au.gov.digitalhealth.tickets.TicketDtoExtended;
import au.gov.digitalhealth.tickets.TicketMinimalDto;
import au.gov.digitalhealth.tickets.TicketTestBaseContainer;
import au.gov.digitalhealth.tickets.helper.AdditionalFieldUtils;
import au.gov.digitalhealth.tickets.helper.BulkAddExternalRequestorsRequest;
import au.gov.digitalhealth.tickets.helper.BulkAddExternalRequestorsResponse;
import au.gov.digitalhealth.tickets.helper.ExternalRequestorRequest;
import au.gov.digitalhealth.tickets.helper.JsonReader;
import au.gov.digitalhealth.tickets.helper.SearchCondition;
import au.gov.digitalhealth.tickets.helper.SearchConditionBody;
import au.gov.digitalhealth.tickets.helper.TicketMetadata;
import au.gov.digitalhealth.tickets.helper.TicketResponse;
import au.gov.digitalhealth.tickets.helper.TicketSubmissionResponse;
import au.gov.digitalhealth.tickets.models.ExternalRequestor;
import au.gov.digitalhealth.tickets.models.Iteration;
import au.gov.digitalhealth.tickets.models.Label;
import au.gov.digitalhealth.tickets.models.Ticket;
import au.gov.digitalhealth.tickets.repository.ExternalRequestorRepository;
import au.gov.digitalhealth.tickets.repository.LabelRepository;
import au.gov.digitalhealth.tickets.repository.TicketRepository;
import au.gov.digitalhealth.tickets.service.TicketServiceImpl;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.tomakehurst.wiremock.WireMockServer;
import io.restassured.http.ContentType;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

@ExtendWith(MockitoExtension.class)
public class TicketControllerContainerTest extends TicketTestBaseContainer {

  @Autowired private ObjectMapper mapper;
  @Autowired private TicketRepository ticketRepository;
  @Autowired private ExternalRequestorRepository externalRequestorRepository;
  @Autowired private LabelRepository labelRepository;
  @Autowired private TicketServiceImpl ticketService;

  /**
   * The zone the backend resolves "today" in, from {@code snomio.timezone}. Injected rather than
   * hardcoded so these assertions follow a deployment that reconfigures it.
   *
   * <p>Any assertion comparing against a date the backend derived from its own clock has to use
   * this, not a bare {@code LocalDate.now()}: the build agent runs in UTC, so for the ten hours a
   * day that Brisbane is already on the next date, the two disagree and the test fails by exactly
   * one day.
   */
  @Autowired private ZoneId businessZoneId;

  @DynamicPropertySource
  public static void dynamicProperties(DynamicPropertyRegistry registry) {
    WireMockServer sergioMockServer = SergioMockConfig.wireMockServer();
    int wireMockPort = sergioMockServer.port();
    registry.add("sergio.base.url", () -> "http://localhost:" + wireMockPort);
    // The submission gateway shares the WireMock server: a ticket created by ARTG ID is composed
    // there, so without these the bulk import tests would call an unconfigured gateway.
    registry.add("submissiongateway.base.url", () -> "http://localhost:" + wireMockPort);
    registry.add(
        "submissiongateway.oauth2.token-uri",
        () -> "http://localhost:" + wireMockPort + SubmissionGatewayMockConfig.TOKEN_PATH);
    configureFor("localhost", wireMockPort);
    System.setProperty("sergio.base.url", "http://localhost:" + wireMockPort);
  }

  @Test
  void testSearchTicketBodyPagination() {
    for (int i = 0; i < 100; i++) {
      createTicket(
          "test title-" + i, "test description-" + i, TicketMinimalDto.TGA_ENTRY_FIELD_NAME);
    }
    List<Ticket> allTickets =
        ticketRepository
            .findAll(); // Can't predict the Total tickets being created in the order of test being
    // run
    int pageSize = 20;
    int totalPages = (allTickets.size() + pageSize - 1) / pageSize;

    SearchConditionBody searchConditionBody = SearchConditionBody.builder().build();

    TicketResponse tr =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(searchConditionBody)
            .post(this.getSnomioLocation() + "/api/tickets/search")
            .then()
            .statusCode(200)
            .extract()
            .as(TicketResponse.class);

    Assertions.assertEquals(pageSize, tr.getEmbedded().getTickets().size());

    Assertions.assertEquals(totalPages, tr.getPage().getTotalPages());

    Assertions.assertEquals(0, tr.getPage().getNumber());

    tr =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(searchConditionBody)
            .post(this.getSnomioLocation() + "/api/tickets/search?page=1&size=" + pageSize)
            .then()
            .statusCode(200)
            .extract()
            .as(TicketResponse.class);

    Assertions.assertEquals(pageSize, tr.getEmbedded().getTickets().size());

    Assertions.assertEquals(totalPages, tr.getPage().getTotalPages());

    Assertions.assertEquals(1, tr.getPage().getNumber());
  }

  @Test
  void testSearchTicketBody() {
    String title = "Test Title";
    String description = "Test Description";
    createTicket(title, description, TicketMinimalDto.TGA_ENTRY_FIELD_NAME);

    SearchCondition titleSearchCondition =
        SearchCondition.builder().condition("and").value(title).operation("=").key("title").build();

    SearchConditionBody searchConditionBody =
        SearchConditionBody.builder().searchConditions(List.of(titleSearchCondition)).build();

    TicketResponse tr =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(searchConditionBody)
            .post(this.getSnomioLocation() + "/api/tickets/search")
            .then()
            .statusCode(200)
            .extract()
            .as(TicketResponse.class);

    Assertions.assertEquals(1, tr.getEmbedded().getTickets().size());
  }

  /**
   * Unassigned and a label together: an unlabelled ticket has one of them but never both, so it is
   * found with "or" and not with "and" (#2062).
   */
  @Test
  void testSearchUnassignedAndALabelOnlyMatchesAny() {
    String title = "Unlabelled ticket for match all";
    createTicket(title, "No labels", TicketMinimalDto.TGA_ENTRY_FIELD_NAME);

    Assertions.assertEquals(1, countUnlabelledOrAmt(title, "or"));
    Assertions.assertEquals(0, countUnlabelledOrAmt(title, "and"));
  }

  private int countUnlabelledOrAmt(String title, String condition) {
    SearchCondition titleCondition =
        SearchCondition.builder().condition("and").value(title).operation("=").key("title").build();
    SearchCondition labelCondition =
        SearchCondition.builder()
            .condition(condition)
            .valueIn("[null, AMT]")
            .operation("=")
            .key("labels.name")
            .build();

    TicketResponse tr =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(
                SearchConditionBody.builder()
                    .searchConditions(List.of(titleCondition, labelCondition))
                    .build())
            .post(this.getSnomioLocation() + "/api/tickets/search")
            .then()
            .statusCode(200)
            .extract()
            .as(TicketResponse.class);

    return tr.getEmbedded() == null ? 0 : tr.getEmbedded().getTickets().size();
  }

  /**
   * A ticket with no release matches the first filter group. The second group searches by release,
   * which must not turn into an inner join that drops tickets without one.
   */
  @Test
  void testSearchOrGroupsKeepTicketsWithoutARelease() {
    String title = "OR group ticket without a release";
    createTicket(title, "No release", TicketMinimalDto.TGA_ENTRY_FIELD_NAME);

    SearchCondition titleCondition =
        SearchCondition.builder().condition("and").value(title).operation("=").key("title").build();
    SearchCondition releaseCondition =
        SearchCondition.builder()
            .condition("and")
            .valueIn("[A release no ticket is in]")
            .operation("=")
            .key("iteration.name")
            .build();

    SearchConditionBody searchConditionBody =
        SearchConditionBody.builder()
            .searchConditions(List.of(titleCondition))
            .orGroups(List.of(List.of(releaseCondition)))
            .build();

    TicketResponse tr =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(searchConditionBody)
            .post(this.getSnomioLocation() + "/api/tickets/search")
            .then()
            .statusCode(200)
            .extract()
            .as(TicketResponse.class);

    Assertions.assertEquals(1, tr.getEmbedded().getTickets().size());
  }

  @Test
  void createTicketComplex() throws JsonProcessingException {

    String testTicket = JsonReader.readJsonFile("tickets/create-complex.json");
    // add the jsonFieldEntry this way, otherwise create-complex will end up too late and confusing
    // also makes it easier to test it for the update.
    String jsonFieldEntry = JsonReader.readJsonFile("tickets/tga-entry-9979.json");

    TicketDto ticketDto = mapper.readValue(testTicket, TicketDto.class);
    JsonFieldDto jsonFieldDto =
        JsonFieldDto.builder().name(TicketMinimalDto.TGA_ENTRY_FIELD_NAME).build();
    JsonNode jsonNode = mapper.readValue(jsonFieldEntry, JsonNode.class);
    jsonFieldDto.setValue(jsonNode);
    Set<JsonFieldDto> jsonFieldDtos = new HashSet<>();
    jsonFieldDtos.add(jsonFieldDto);
    ticketDto.setJsonFields(jsonFieldDtos);

    findOrCreateIteration();
    // this ticket intentionally has an artgid that doesn't exist in the db.

    TicketDto responseTicket =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(ticketDto)
            .post(this.getSnomioLocation() + "/api/tickets")
            .then()
            .statusCode(200)
            .extract()
            .as(TicketDto.class);

    Assertions.assertEquals(1, responseTicket.getJsonFields().size());

    testTicketFields(responseTicket);
  }

  void testTicketFields(TicketDto responseTicket) {
    Assertions.assertEquals(
        "TGA - ARTG ID 9979 ZOFRAN ondansetron (as hydrochloride dihydrate) 4mg tablet blister pack",
        responseTicket.getTitle());
    Assertions.assertEquals("cgillespie", responseTicket.getAssignee());

    Assertions.assertEquals(1, responseTicket.getLabels().size());
    Assertions.assertEquals("JiraExport", responseTicket.getLabels().iterator().next().getName());

    Assertions.assertEquals("Closed", responseTicket.getState().getLabel());
    Assertions.assertEquals("S4", responseTicket.getSchedule().getName());

    Set<AdditionalFieldValueDto> additionalFieldValueDtoSet =
        responseTicket.getAdditionalFieldValues();
    Assertions.assertEquals(4, responseTicket.getAdditionalFieldValues().size());
    Assertions.assertEquals(
        "69696969",
        AdditionalFieldUtils.getAdditionalFieldValueByTypeName(
            additionalFieldValueDtoSet, TicketDto.ARTGID_ADDITIONAL_FIELD_TYPE));
    Assertions.assertEquals(
        "1991-04-17T00:00:00.000+10:00",
        AdditionalFieldUtils.getAdditionalFieldValueByTypeName(
            additionalFieldValueDtoSet, "StartDate"));
    Assertions.assertEquals(
        "2019-12-05T00:00:00.000+10:00",
        AdditionalFieldUtils.getAdditionalFieldValueByTypeName(
            additionalFieldValueDtoSet, "EffectiveDate"));
    Assertions.assertEquals(
        "PBS",
        AdditionalFieldUtils.getAdditionalFieldValueByTypeName(
            additionalFieldValueDtoSet, "AMTFlags"));
  }

  @Test
  void updateTicketComplex() throws JsonProcessingException {
    findOrCreateIteration();
    TicketDto ticketDto = TicketDto.builder().title("Test").description("test").build();
    JsonFieldDto jsonFieldDto = JsonFieldDto.builder().name("Tga Entry").build();
    Set<JsonFieldDto> startJsonFields = new HashSet<>();
    startJsonFields.add(jsonFieldDto);
    ticketDto.setJsonFields(startJsonFields);
    TicketDto responseTicket =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(ticketDto)
            .post(this.getSnomioLocation() + "/api/tickets")
            .then()
            .statusCode(200)
            .extract()
            .as(TicketDto.class);

    Assertions.assertEquals(1, responseTicket.getJsonFields().size());
    JsonFieldDto jsonFieldDtoResponse = responseTicket.getJsonFields().iterator().next();
    Assertions.assertNull(jsonFieldDtoResponse.getValue().get("EntryType"));
    String testTicket = JsonReader.readJsonFile("tickets/create-complex.json");

    // update the value of the jsonfield, but not the name

    String jsonFieldEntry = JsonReader.readJsonFile("tickets/tga-entry-9979.json");

    TicketMinimalDto ticketDtoUpdated = mapper.readValue(testTicket, TicketDto.class);
    JsonFieldDto jsonFieldDtoUpdated = responseTicket.getJsonFields().iterator().next();
    JsonNode jsonNode = mapper.readValue(jsonFieldEntry, JsonNode.class);
    jsonFieldDtoUpdated.setValue(jsonNode);
    Set<JsonFieldDto> jsonFieldDtos = new HashSet<>();
    jsonFieldDtos.add(jsonFieldDtoUpdated);
    ticketDtoUpdated.setJsonFields(jsonFieldDtos);

    TicketDto updateResponseTicket =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(ticketDtoUpdated)
            .put(this.getSnomioLocation() + "/api/tickets/" + responseTicket.getId())
            .then()
            .statusCode(200)
            .extract()
            .as(TicketDto.class);

    Assertions.assertEquals(1, updateResponseTicket.getJsonFields().size());

    JsonFieldDto jsonFieldDtoUpdatedResponse =
        updateResponseTicket.getJsonFields().iterator().next();
    Assertions.assertNotNull(jsonFieldDtoUpdatedResponse.getValue().get("EntryType"));
    testTicketFields(updateResponseTicket);
  }

  @Test
  void testCreateOrGetTicket() throws JsonProcessingException {
    // Ensure PBS external requester and labels exist
    ensureExternalRequestorExists("PBS", "PBS", "success");
    ensureLabelExists("PBSRequest", "PBS Request Label");
    ensureLabelExists("Urgent", "Urgent Label");

    // new ticket needs to be created through sergio, this dedupeKey doesn't exist in the db
    String newPbsRequestString = JsonReader.readJsonFile("tickets/pbs-request-new.json");
    TicketMetadata newRequest = mapper.readValue(newPbsRequestString, TicketMetadata.class);
    String newPbsRequestSergioResponse =
        JsonReader.readJsonFile("tickets/pbs-request-new-sergio-response.json");

    SergioMockConfig.stubSergioResponse(
        Long.valueOf(newRequest.getDedupeKey()), newPbsRequestSergioResponse);
    TicketSubmissionResponse ticketSubmissionResponse =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(newRequest)
            .post(this.getSnomioLocation() + "/api/tickets/request")
            .then()
            .statusCode(201)
            .extract()
            .as(TicketSubmissionResponse.class);

    Assertions.assertNotNull(ticketSubmissionResponse);
    Assertions.assertNotNull(ticketSubmissionResponse.getTicketId());
    Assertions.assertNotNull(ticketSubmissionResponse.getTicketNumber());

    createTicketComplex();

    // The ticket with ARTG ID 69696969 exists but is Closed — a new one will be created via Sergio
    String markAsPbsRequestedString =
        JsonReader.readJsonFile("tickets/pbs-request-mark-as-pbs.json");
    TicketMetadata markAsPbsRequested =
        mapper.readValue(markAsPbsRequestedString, TicketMetadata.class);
    markAsPbsRequested.setLabels(List.of("PBSRequest", "Urgent"));

    String markAsPbsSergioResponse =
        JsonReader.readJsonFile("tickets/pbs-request-mark-as-pbs-sergio-response.json");
    SergioMockConfig.stubSergioResponse(
        Long.valueOf(markAsPbsRequested.getDedupeKey()), markAsPbsSergioResponse);

    TicketSubmissionResponse markAsPbsRequestedResponse =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(markAsPbsRequested)
            .post(this.getSnomioLocation() + "/api/tickets/request")
            .then()
            .statusCode(201)
            .extract()
            .as(TicketSubmissionResponse.class);

    Assertions.assertNotNull(markAsPbsRequestedResponse);

    // check the external requester and labels are on the ticket
    TicketDtoExtended ticketWithPbsExternalRequester =
        ticketService.findTicket(markAsPbsRequestedResponse.getTicketId());
    ticketWithPbsExternalRequester.getExternalRequestors().stream()
        .filter(requestor -> requestor.name().equals("PBS"))
        .findAny()
        .orElseThrow();
    Assertions.assertTrue(
        ticketWithPbsExternalRequester.getLabels().stream()
            .anyMatch(label -> label.getName().equals("PBSRequest")));
    Assertions.assertTrue(
        ticketWithPbsExternalRequester.getLabels().stream()
            .anyMatch(label -> label.getName().equals("Urgent")));

    // now we can get the status of this ticket
    TicketSubmissionResponse statusResponse =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .get(
                this.getSnomioLocation()
                    + String.format(
                        "/api/tickets/%s/status", markAsPbsRequestedResponse.getTicketNumber()))
            .then()
            .statusCode(200)
            .extract()
            .as(TicketSubmissionResponse.class);

    Assertions.assertNotNull(statusResponse);
    Assertions.assertEquals(markAsPbsRequestedResponse.getTicketId(), statusResponse.getTicketId());
  }

  @Test
  void testCreateOrGetTicketExistingTicketWithSameTitleAndExternalRequestor()
      throws JsonProcessingException {
    // Ensure PBS external requestor and labels exist
    ensureExternalRequestorExists("PBS", "PBS", "success");
    ensureLabelExists("PBSRequest", "PBS Request Label");

    // Create first request without dedupeKey - this should create a new ticket
    String requestString = JsonReader.readJsonFile("tickets/pbs-request-no-artgid.json");
    TicketMetadata ticketMetadata = mapper.readValue(requestString, TicketMetadata.class);
    ticketMetadata.setLabels(List.of("PBSRequest"));

    TicketSubmissionResponse firstResponse =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(ticketMetadata)
            .post(this.getSnomioLocation() + "/api/tickets/request")
            .then()
            .statusCode(201)
            .extract()
            .as(TicketSubmissionResponse.class);

    Assertions.assertNotNull(firstResponse);
    Long firstTicketId = firstResponse.getTicketId();
    Assertions.assertNotNull(firstTicketId);

    // Verify label was added to the ticket
    TicketDtoExtended firstTicket = ticketService.findTicket(firstTicketId);
    Assertions.assertTrue(
        firstTicket.getLabels().stream().anyMatch(label -> label.getName().equals("PBSRequest")));

    // Make the same request again with same title and externalRequestor
    // This should return the existing ticket instead of creating a new one
    TicketSubmissionResponse secondResponse =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(ticketMetadata)
            .post(this.getSnomioLocation() + "/api/tickets/request")
            .then()
            .statusCode(201)
            .extract()
            .as(TicketSubmissionResponse.class);

    Assertions.assertNotNull(secondResponse);
    // Should return the same ticket ID as the first request
    Assertions.assertEquals(firstTicketId, secondResponse.getTicketId());

    // Verify only one ticket exists with this title
    Optional<Ticket> ticket = ticketRepository.findByTitle(ticketMetadata.getName());
    Assertions.assertTrue(ticket.isPresent());
    Assertions.assertEquals(firstTicketId, ticket.get().getId());
  }

  @Test
  void testCreateOrGetTicketDifferentExternalRequestorCreatesSeparateTicket()
      throws JsonProcessingException {
    // Ensure PBS and TGA external requestors and labels exist
    ensureExternalRequestorExists("PBS", "PBS", "success");
    ensureExternalRequestorExists("TGA", "TGA", "primary");
    ensureLabelExists("PBSRequest", "PBS Request Label");
    ensureLabelExists("TGARequest", "TGA Request Label");

    String uniqueTitle = "Test Different Requestor " + System.currentTimeMillis();

    // Create first request with PBS and PBSRequest label. No dateRequested supplied — the service
    // falls back to the current date.
    TicketMetadata pbsRequest =
        TicketMetadata.builder()
            .name(uniqueTitle)
            .description("PBS description")
            .externalRequestors(List.of(ExternalRequestorRequest.fromName("PBS")))
            .labels(List.of("PBSRequest"))
            .build();

    TicketSubmissionResponse pbsResponse =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(pbsRequest)
            .post(this.getSnomioLocation() + "/api/tickets/request")
            .then()
            .statusCode(201)
            .extract()
            .as(TicketSubmissionResponse.class);

    Assertions.assertNotNull(pbsResponse);
    Long pbsTicketId = pbsResponse.getTicketId();

    // Verify PBS ticket has the PBSRequest label
    TicketDtoExtended pbsTicket = ticketService.findTicket(pbsTicketId);
    Assertions.assertTrue(
        pbsTicket.getLabels().stream().anyMatch(label -> label.getName().equals("PBSRequest")));

    // Absent dateRequested falls back to today rather than being left null. "Today" is the
    // configured business zone's calendar day, which is what the service uses; asserting against
    // the JVM default zone instead fails every build that runs at or after 14:00 UTC, when UTC and
    // Australia/Brisbane are on different dates.
    Assertions.assertEquals(
        LocalDate.now(getBusinessZoneId()),
        pbsTicket.getExternalRequestors().stream()
            .filter(requestor -> requestor.name().equals("PBS"))
            .findAny()
            .orElseThrow()
            .dateRequested());

    // Create second request with same title but different external requestor (TGA) and label,
    // this time with an explicit dateRequested supplied by the caller
    LocalDate tgaDateRequested = LocalDate.now().minusDays(3);
    TicketMetadata tgaRequest =
        TicketMetadata.builder()
            .name(uniqueTitle)
            .description("TGA description")
            .externalRequestors(List.of(new ExternalRequestorRequest("TGA", tgaDateRequested)))
            .labels(List.of("TGARequest"))
            .build();

    TicketSubmissionResponse tgaResponse =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(tgaRequest)
            .post(this.getSnomioLocation() + "/api/tickets/request")
            .then()
            .statusCode(201)
            .extract()
            .as(TicketSubmissionResponse.class);

    Assertions.assertNotNull(tgaResponse);
    Long tgaTicketId = tgaResponse.getTicketId();

    // Should create a different ticket since external requestor is different
    Assertions.assertNotEquals(pbsTicketId, tgaTicketId);

    // Verify TGA ticket has the TGARequest label
    TicketDtoExtended tgaTicket = ticketService.findTicket(tgaTicketId);
    Assertions.assertTrue(
        tgaTicket.getLabels().stream().anyMatch(label -> label.getName().equals("TGARequest")));

    // The caller-supplied dateRequested is persisted verbatim
    Assertions.assertEquals(
        tgaDateRequested,
        tgaTicket.getExternalRequestors().stream()
            .filter(requestor -> requestor.name().equals("TGA"))
            .findAny()
            .orElseThrow()
            .dateRequested());
  }

  /**
   * The ARTGID path reaches an existing ticket and merely adds the missing requestor, which
   * previously left {@code dateRequested} null.
   */
  @Test
  void testCreateOrGetTicketByArtgIdSetsDateRequestedOnRequestorAddedToExistingTicket()
      throws JsonProcessingException {
    ensureExternalRequestorExists("PBS", "PBS", "success");
    ensureExternalRequestorExists("TGA", "TGA", "primary");
    ensureLabelExists("PBSRequest", "PBS Request Label");
    ensureLabelExists("Urgent", "Urgent Label");

    String newPbsRequestString = JsonReader.readJsonFile("tickets/pbs-request-new.json");
    TicketMetadata newRequest = mapper.readValue(newPbsRequestString, TicketMetadata.class);
    SergioMockConfig.stubSergioResponse(
        Long.valueOf(newRequest.getDedupeKey()),
        JsonReader.readJsonFile("tickets/pbs-request-new-sergio-response.json"));

    // First request creates the ticket via Sergio with the PBS requestor
    TicketSubmissionResponse created =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(newRequest)
            .post(this.getSnomioLocation() + "/api/tickets/request")
            .then()
            .statusCode(201)
            .extract()
            .as(TicketSubmissionResponse.class);

    // Second request against the same ARTG ID adds TGA to the ticket that already exists
    LocalDate tgaDateRequested = LocalDate.now().minusDays(5);
    newRequest.setExternalRequestors(
        List.of(new ExternalRequestorRequest("TGA", tgaDateRequested)));

    TicketSubmissionResponse updated =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(newRequest)
            .post(this.getSnomioLocation() + "/api/tickets/request")
            .then()
            .statusCode(201)
            .extract()
            .as(TicketSubmissionResponse.class);

    Assertions.assertEquals(created.getTicketId(), updated.getTicketId());

    TicketDtoExtended ticket = ticketService.findTicket(updated.getTicketId());
    Assertions.assertEquals(
        tgaDateRequested,
        ticket.getExternalRequestors().stream()
            .filter(requestor -> requestor.name().equals("TGA"))
            .findAny()
            .orElseThrow()
            .dateRequested());
  }

  /**
   * Issue #1959: a bulk import stamps its requester, request date, priority, due date and comment
   * across every ticket it creates.
   */
  @Test
  void testBulkAddExternalRequestorsAppliesBatchMetadataToCreatedTickets() {
    ensureExternalRequestorExists("TGA", "TGA", "primary");
    LocalDate dateRequested = LocalDate.now().minusDays(10);
    List<String> artgIds = List.of("551001", "551002");
    artgIds.forEach(this::stubComposedContentForArtgId);

    BulkAddExternalRequestorsResponse response =
        bulkAddExternalRequestors(
            BulkAddExternalRequestorsRequest.builder()
                .additionalFieldTypeName("ARTGID")
                .fieldValues(artgIds)
                .externalRequestors(List.of("TGA"))
                .dateRequested(dateRequested)
                .priorityBucketName("2")
                .comment("https://jira.example.org/browse/TS-1959")
                .build());

    Assertions.assertEquals(2, response.getCreatedTickets().size());
    Assertions.assertTrue(response.getUpdatedTickets().isEmpty());
    Assertions.assertTrue(response.getSkippedAdditionalFieldValues().isEmpty());

    for (TicketBacklogDto created : response.getCreatedTickets()) {
      Assertions.assertEquals("2", created.getPriorityBucket().getName());
      // Priority 2 is due at the end of the month after the request date the batch supplied.
      //
      // Priority 2 rather than 1 because 1 follows the release calendar (#1949), so the date it
      // derives depends on which iterations happen to exist in the container when this test runs.
      // The calendar rule has its own coverage in TicketDueDateServiceTest, against a mocked
      // repository; what this test is for is that the batch's metadata reaches the ticket at all.
      Assertions.assertEquals(
          dateRequested.plusMonths(1).with(TemporalAdjusters.lastDayOfMonth()),
          created.getDueDate());
      Assertions.assertEquals(
          dateRequested,
          created.getExternalRequestors().stream()
              .filter(requestor -> requestor.name().equals("TGA"))
              .findAny()
              .orElseThrow()
              .dateRequested());

      TicketDtoExtended ticket = ticketService.findTicket(created.getId());
      Assertions.assertTrue(
          ticket.getComments().stream()
              .anyMatch(
                  comment -> comment.getText().equals("https://jira.example.org/browse/TS-1959")));
    }
  }

  /**
   * Issue #1959: on an ARTG ID that already has a ticket, the batch priority only fills a blank so
   * triage is never clobbered, while an explicit due date is what the author saw and so wins.
   */
  @Test
  void testBulkAddExternalRequestorsLeavesAnExistingPriorityAloneButAppliesAnExplicitDueDate() {
    ensureExternalRequestorExists("TGA", "TGA", "primary");
    String artgId = "551003";
    stubComposedContentForArtgId(artgId);

    BulkAddExternalRequestorsResponse firstResponse =
        bulkAddExternalRequestors(
            BulkAddExternalRequestorsRequest.builder()
                .additionalFieldTypeName("ARTGID")
                .fieldValues(List.of(artgId))
                .externalRequestors(List.of("TGA"))
                .dateRequested(LocalDate.now().minusDays(3))
                .priorityBucketName("2")
                .build());

    Assertions.assertEquals(1, firstResponse.getCreatedTickets().size());
    Long ticketId = firstResponse.getCreatedTickets().get(0).getId();
    // Priority 2 is one month rounded to the end of the month (V1_43), not the 60 day offset
    // V1_42 first seeded it with.
    Assertions.assertEquals(
        LocalDate.now().minusDays(3).plusMonths(1).with(TemporalAdjusters.lastDayOfMonth()),
        firstResponse.getCreatedTickets().get(0).getDueDate());

    LocalDate explicitDueDate = LocalDate.now().plusDays(7);
    BulkAddExternalRequestorsResponse secondResponse =
        bulkAddExternalRequestors(
            BulkAddExternalRequestorsRequest.builder()
                .additionalFieldTypeName("ARTGID")
                .fieldValues(List.of(artgId))
                .externalRequestors(List.of("TGA"))
                .priorityBucketName("1")
                .dueDate(explicitDueDate)
                .comment("second pass")
                .build());

    Assertions.assertTrue(secondResponse.getCreatedTickets().isEmpty());
    Assertions.assertEquals(1, secondResponse.getUpdatedTickets().size());

    TicketBacklogDto updated = secondResponse.getUpdatedTickets().get(0);
    Assertions.assertEquals(ticketId, updated.getId());
    Assertions.assertEquals("2", updated.getPriorityBucket().getName());
    Assertions.assertEquals(explicitDueDate, updated.getDueDate());
    Assertions.assertTrue(
        ticketService.findTicket(ticketId).getComments().stream()
            .anyMatch(comment -> comment.getText().equals("second pass")));
  }

  /**
   * Issue #1959: every field but the values is optional, and an omitted request date means today.
   */
  @Test
  void testBulkAddExternalRequestorsWithNoMetadataDefaultsTheRequestDateToToday() {
    ensureExternalRequestorExists("TGA", "TGA", "primary");
    String artgId = "551004";
    stubComposedContentForArtgId(artgId);

    BulkAddExternalRequestorsResponse response =
        bulkAddExternalRequestors(
            BulkAddExternalRequestorsRequest.builder()
                .additionalFieldTypeName("ARTGID")
                .fieldValues(List.of(artgId))
                .externalRequestors(List.of("TGA"))
                .build());

    Assertions.assertEquals(1, response.getCreatedTickets().size());
    TicketBacklogDto created = response.getCreatedTickets().get(0);
    Assertions.assertEquals(
        LocalDate.now(businessZoneId),
        created.getExternalRequestors().stream()
            .filter(requestor -> requestor.name().equals("TGA"))
            .findAny()
            .orElseThrow()
            .dateRequested());
    // No priority means no SLA to measure against, so no due date is derived.
    Assertions.assertNull(created.getPriorityBucket());
    Assertions.assertNull(created.getDueDate());
    List<CommentDto> comments = ticketService.findTicket(created.getId()).getComments();
    Assertions.assertTrue(comments == null || comments.isEmpty());
  }

  /**
   * A batch with only values and no requestors at all still runs — the screen no longer makes any
   * of the metadata mandatory.
   */
  @Test
  void testBulkAddExternalRequestorsWithNoRequestorsStillAppliesThePriority() {
    String artgId = "551005";
    stubComposedContentForArtgId(artgId);

    BulkAddExternalRequestorsResponse response =
        bulkAddExternalRequestors(
            BulkAddExternalRequestorsRequest.builder()
                .additionalFieldTypeName("ARTGID")
                .fieldValues(List.of(artgId))
                .dateRequested(LocalDate.now().minusDays(1))
                .priorityBucketName("3")
                .build());

    Assertions.assertEquals(1, response.getCreatedTickets().size());
    TicketBacklogDto created = response.getCreatedTickets().get(0);
    Assertions.assertEquals("3", created.getPriorityBucket().getName());
    Assertions.assertTrue(
        created.getExternalRequestors() == null || created.getExternalRequestors().isEmpty());
    // With no requestor to carry a date the calculation falls back to the ticket's created date.
    Assertions.assertEquals(LocalDate.now(businessZoneId).plusDays(180), created.getDueDate());
  }

  private BulkAddExternalRequestorsResponse bulkAddExternalRequestors(
      BulkAddExternalRequestorsRequest request) {
    return withAuth()
        .contentType(ContentType.JSON)
        .when()
        .body(request)
        .post(this.getSnomioLocation() + "/api/tickets/bulkAddExternalRequestors")
        .then()
        .statusCode(201)
        .extract()
        .as(BulkAddExternalRequestorsResponse.class);
  }

  /**
   * Serves composed content for an ARTG ID from the stubbed submission gateway, which is where a
   * bulk import gets a new ticket's content. Each test owns its own IDs, so none depends on the
   * order the tests in this class happen to run in.
   */
  private void stubComposedContentForArtgId(String artgId) {
    SubmissionGatewayMockConfig.stubToken();
    SubmissionGatewayMockConfig.stubComposedContent(Long.valueOf(artgId));
  }

  private void ensureExternalRequestorExists(String name, String description, String displayColor) {
    Optional<ExternalRequestor> existing = externalRequestorRepository.findByName(name);
    if (!existing.isPresent()) {
      ExternalRequestor externalRequestor =
          ExternalRequestor.builder()
              .name(name)
              .description(description)
              .displayColor(displayColor)
              .build();
      withAuth()
          .contentType(ContentType.JSON)
          .when()
          .body(externalRequestor)
          .post(this.getSnomioLocation() + "/api/tickets/externalRequestors")
          .then()
          .statusCode(200);
    }
  }

  private void ensureLabelExists(String name, String description) {
    Optional<Label> existing = labelRepository.findByName(name);
    if (!existing.isPresent()) {
      Label label = Label.builder().name(name).description(description).build();
      withAuth()
          .contentType(ContentType.JSON)
          .when()
          .body(label)
          .post(this.getSnomioLocation() + "/api/tickets/labelType")
          .then()
          .statusCode(200);
    }
  }

  private void findOrCreateIteration() {

    List<Iteration> iterations =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .get(this.getSnomioLocation() + "/api/tickets/iterations")
            .then()
            .statusCode(200)
            .extract()
            .jsonPath()
            .getList(".", Iteration.class);

    if (!iterations.isEmpty()) {
      return;
    }

    String testIteration = JsonReader.readJsonFile("tickets/basic-iteration.json");

    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .body(testIteration)
        .post(this.getSnomioLocation() + "/api/tickets/iterations")
        .then()
        .statusCode(200)
        .extract()
        .as(Iteration.class);
  }

  private TicketDto createTicket(String title, String description, String jsonField) {
    TicketDto ticketDto = TicketDto.builder().title(title).description(description).build();
    JsonFieldDto jsonFieldDto = JsonFieldDto.builder().name(jsonField).build();
    Set<JsonFieldDto> startJsonFields = new HashSet<>();
    startJsonFields.add(jsonFieldDto);
    ticketDto.setJsonFields(startJsonFields);
    return withAuth()
        .contentType(ContentType.JSON)
        .when()
        .body(ticketDto)
        .post(this.getSnomioLocation() + "/api/tickets")
        .then()
        .statusCode(200)
        .extract()
        .as(TicketDto.class);
  }
}
