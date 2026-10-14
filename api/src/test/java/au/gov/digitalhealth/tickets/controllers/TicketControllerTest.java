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

import static org.hamcrest.Matchers.is;

import au.gov.digitalhealth.tickets.IterationDto;
import au.gov.digitalhealth.tickets.LabelDto;
import au.gov.digitalhealth.tickets.PriorityBucketDto;
import au.gov.digitalhealth.tickets.StateDto;
import au.gov.digitalhealth.tickets.TicketBacklogDto;
import au.gov.digitalhealth.tickets.TicketDto;
import au.gov.digitalhealth.tickets.TicketDtoExtended;
import au.gov.digitalhealth.tickets.TicketTestBaseLocal;
import au.gov.digitalhealth.tickets.models.ExternalRequestor;
import au.gov.digitalhealth.tickets.models.Iteration;
import au.gov.digitalhealth.tickets.models.Label;
import au.gov.digitalhealth.tickets.models.PriorityBucket;
import au.gov.digitalhealth.tickets.models.Schedule;
import au.gov.digitalhealth.tickets.models.State;
import au.gov.digitalhealth.tickets.models.Ticket;
import au.gov.digitalhealth.tickets.models.TicketType;
import au.gov.digitalhealth.tickets.repository.ExternalRequestorRepository;
import au.gov.digitalhealth.tickets.repository.IterationRepository;
import au.gov.digitalhealth.tickets.repository.LabelRepository;
import au.gov.digitalhealth.tickets.repository.PriorityBucketRepository;
import au.gov.digitalhealth.tickets.repository.ScheduleRepository;
import au.gov.digitalhealth.tickets.repository.StateRepository;
import au.gov.digitalhealth.tickets.repository.TicketTypeRepository;
import io.restassured.http.ContentType;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ProblemDetail;

class TicketControllerTest extends TicketTestBaseLocal {

  static final String NEWSCHED = "S1000TEST";
  static final String NEWSCHED_DESC = "This is a Test Schedule";
  static final String TICKET_TITLE = "A test ticket";
  static final String TICKET_DESC = "This is a test description";

  @Autowired private LabelRepository labelRepository;
  @Autowired private ExternalRequestorRepository externalRequestorRepository;
  @Autowired private StateRepository stateRepository;
  @Autowired private PriorityBucketRepository priorityBucketRepository;
  @Autowired private IterationRepository iterationRepository;
  @Autowired private TicketTypeRepository ticketTypeRepository;
  @Autowired private ScheduleRepository scheduleRepository;

  @Test
  void testCreateTicket() {
    TicketDto createdTicket = createTicket();
    Assertions.assertEquals(TICKET_TITLE, createdTicket.getTitle());
    Assertions.assertEquals(TICKET_DESC, createdTicket.getDescription());
  }

  private TicketDto createTicket() {
    TicketDto ticket =
        TicketDto.builder()
            .createdBy("cgillespie")
            .title(TICKET_TITLE)
            .description(TICKET_DESC)
            .labels(null)
            .externalRequestors(null)
            .state(null)
            .ticketType(null)
            .created(Instant.now())
            .build();

    return withAuth()
        .contentType(ContentType.JSON)
        .when()
        .body(ticket)
        .post(this.getSnomioLocation() + "/api/tickets")
        .then()
        .statusCode(200)
        .extract()
        .as(TicketDto.class);
  }

  @Test
  void testCreateTicketComplex() {
    List<Label> startAllLabels = labelRepository.findAll();
    List<ExternalRequestor> startAllExternalRequestors = externalRequestorRepository.findAll();
    List<State> startAllStates = stateRepository.findAll();
    List<PriorityBucket> startAllPriorities = priorityBucketRepository.findAll();
    List<Iteration> startAllIterations = iterationRepository.findAll();
    List<TicketType> startAllTicketTypes = ticketTypeRepository.findAll();

    Optional<TicketType> ticketType =
        ticketTypeRepository.findById(startAllTicketTypes.get(0).getId());
    Optional<Label> label = labelRepository.findById(startAllLabels.get(0).getId());
    Set<Label> labelList = new HashSet<>();
    labelList.add(label.orElseThrow());
    Optional<State> state = stateRepository.findById(startAllStates.get(0).getId());
    Optional<PriorityBucket> priorityBucket =
        priorityBucketRepository.findById(startAllPriorities.get(0).getId());
    Optional<Iteration> iteration = iterationRepository.findById(startAllIterations.get(0).getId());

    Ticket ticket =
        Ticket.builder()
            .title("Complex")
            .description("ticket")
            .labels(labelList)
            .state(state.orElseThrow())
            .ticketType(ticketType.orElseThrow())
            .priorityBucket(priorityBucket.orElseThrow())
            .iteration(iteration.orElseThrow())
            .build();

    TicketDto ticketResponse =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(ticket)
            .post(this.getSnomioLocation() + "/api/tickets")
            .then()
            .statusCode(200)
            .extract()
            .as(TicketDto.class);

    Set<LabelDto> responseLabels = ticketResponse.getLabels();

    PriorityBucketDto responseBuckets = ticketResponse.getPriorityBucket();
    StateDto responseState = ticketResponse.getState();
    IterationDto responseIteration = ticketResponse.getIteration();

    Assertions.assertEquals(
        responseLabels.iterator().next().getId(), labelList.iterator().next().getId());
    Assertions.assertEquals(responseBuckets.getName(), priorityBucket.get().getName());
    Assertions.assertEquals(responseState.getId(), state.get().getId());
    Assertions.assertEquals(responseIteration.getName(), iteration.get().getName());

    List<Label> endAllLabels = labelRepository.findAll();
    List<ExternalRequestor> endAllExternalRequestors = externalRequestorRepository.findAll();
    List<State> endAllStates = stateRepository.findAll();
    List<PriorityBucket> endAllPriorities = priorityBucketRepository.findAll();
    List<Iteration> endAllIterations = iterationRepository.findAll();

    Assertions.assertEquals(startAllLabels.size(), endAllLabels.size());
    Assertions.assertEquals(startAllExternalRequestors.size(), endAllExternalRequestors.size());
    Assertions.assertEquals(startAllStates.size(), endAllStates.size());
    Assertions.assertEquals(startAllPriorities.size(), endAllPriorities.size());
    Assertions.assertEquals(startAllIterations.size(), endAllIterations.size());
  }

  @Test
  void testCreateTicketNoAuth() {

    TicketDto ticket =
        TicketDto.builder()
            .createdBy("cgillespie")
            .title("A test ticket")
            .description("This is a test description")
            .labels(null)
            .state(null)
            .ticketType(null)
            .created(Instant.now())
            .build();

    ProblemDetail problemDetail =
        withBadAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(ticket)
            .post(this.getSnomioLocation() + "/api/tickets")
            .then()
            .extract()
            .as(ProblemDetail.class);

    Assertions.assertEquals("Forbidden", problemDetail.getTitle());
    Assertions.assertEquals("No cookie received", problemDetail.getDetail());
    Assertions.assertEquals(
        "http://lingo.csiro.au/problem/access-denied", problemDetail.getType().toString());
    Assertions.assertEquals(403, problemDetail.getStatus());
  }

  @Test
  void testGetUnknownTicket() {
    ProblemDetail problemDetail =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .get(this.getSnomioLocation() + "/api/tickets/999999999")
            .then()
            .statusCode(404)
            .extract()
            .as(ProblemDetail.class);

    Assertions.assertEquals("Resource Not Found", problemDetail.getTitle());
    Assertions.assertEquals("Ticket with ID 999999999 not found", problemDetail.getDetail());
    Assertions.assertEquals(
        "http://lingo.csiro.au/problem/resource-not-found", problemDetail.getType().toString());
    Assertions.assertEquals(404, problemDetail.getStatus());
  }

  @Test
  void testSearchTicket() {
    List<Label> startAllLabels = labelRepository.findAll();
    List<State> startAllStates = stateRepository.findAll();
    List<PriorityBucket> startAllPriorities = priorityBucketRepository.findAll();
    List<Iteration> startAllIterations = iterationRepository.findAll();

    createTicket(startAllLabels, startAllStates, startAllPriorities, startAllIterations);
    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .get(this.getSnomioLocation() + "/api/tickets/search?ticketType.name=Test")
        .then()
        .statusCode(200)
        .body("page.totalElements", is(2));

    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .get(this.getSnomioLocation() + "/api/tickets/search?ticketType.name=TestFailure")
        .then()
        .statusCode(200)
        .body("page.totalElements", is(2));

    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .get(this.getSnomioLocation() + "/api/tickets/search?title=complex")
        .then()
        .statusCode(200)
        .body("page.totalElements", is(1));
  }

  private TicketDto createTicket(
      List<Label> startAllLabels,
      List<State> startAllStates,
      List<PriorityBucket> startAllPriorities,
      List<Iteration> startAllIterations) {
    List<TicketType> startAllTicketTypes = ticketTypeRepository.findAll();

    Optional<TicketType> ticketType =
        ticketTypeRepository.findById(startAllTicketTypes.get(0).getId());
    Optional<Label> label = labelRepository.findById(startAllLabels.get(0).getId());
    Set<Label> labelList = new HashSet<>();
    labelList.add(label.orElseThrow());
    Optional<State> state = stateRepository.findById(startAllStates.get(0).getId());
    Optional<PriorityBucket> priorityBucket =
        priorityBucketRepository.findById(startAllPriorities.get(0).getId());
    Optional<Iteration> iteration = iterationRepository.findById(startAllIterations.get(0).getId());

    Ticket ticket =
        Ticket.builder()
            .title("Complex")
            .description("ticket")
            .labels(labelList)
            .state(state.orElseThrow())
            .ticketType(ticketType.orElseThrow())
            .priorityBucket(priorityBucket.orElseThrow())
            .iteration(iteration.orElseThrow())
            .build();

    return withAuth()
        .contentType(ContentType.JSON)
        .when()
        .body(ticket)
        .post(this.getSnomioLocation() + "/api/tickets")
        .then()
        .statusCode(200)
        .extract()
        .as(TicketDto.class);
  }

  @Test
  void testUpdatedTicketSchedule() {
    TicketDto createdTicket = createTicket();
    Schedule schedule = createTestSchedule(NEWSCHED, NEWSCHED_DESC);
    withAuth()
        .when()
        .put(
            this.getSnomioLocation()
                + "/api/tickets/"
                + createdTicket.getId()
                + "/schedule/"
                + schedule.getId())
        .then()
        .statusCode(200);
    TicketDtoExtended updatedTicket =
        withAuth()
            .when()
            .get(this.getSnomioLocation() + "/api/tickets/" + createdTicket.getId())
            .then()
            .statusCode(200)
            .extract()
            .as(TicketDtoExtended.class);
    Assertions.assertEquals(schedule.getId(), updatedTicket.getSchedule().getId());
    Assertions.assertEquals(NEWSCHED, updatedTicket.getSchedule().getName());
    Assertions.assertEquals(NEWSCHED_DESC, updatedTicket.getSchedule().getDescription());
    Assertions.assertEquals(100, updatedTicket.getSchedule().getGrouping());
  }

  @Test
  void testDeleteTicketSchedule() {
    TicketDto createdTicket = createTicket();
    Schedule schedule = createTestSchedule(NEWSCHED, NEWSCHED_DESC);
    withAuth()
        .when()
        .put(
            this.getSnomioLocation()
                + "/api/tickets/"
                + createdTicket.getId()
                + "/schedule/"
                + schedule.getId())
        .then()
        .statusCode(200);
    TicketDtoExtended updatedTicket =
        withAuth()
            .when()
            .get(this.getSnomioLocation() + "/api/tickets/" + createdTicket.getId())
            .then()
            .statusCode(200)
            .extract()
            .as(TicketDtoExtended.class);
    Assertions.assertEquals(schedule.getId(), updatedTicket.getSchedule().getId());
    withAuth()
        .when()
        .delete(this.getSnomioLocation() + "/api/tickets/" + createdTicket.getId() + "/schedule")
        .then()
        .statusCode(204);
    TicketDtoExtended updatedTicket2 =
        withAuth()
            .when()
            .get(this.getSnomioLocation() + "/api/tickets/" + createdTicket.getId())
            .then()
            .statusCode(200)
            .extract()
            .as(TicketDtoExtended.class);
    Assertions.assertNull(updatedTicket2.getSchedule());
  }

  private Schedule createTestSchedule(String name, String description) {
    Optional<Schedule> schedule = scheduleRepository.findByName(name);
    if (schedule.isPresent()) {
      return schedule.get();
    }
    Schedule sched = Schedule.builder().name(name).description(description).grouping(100).build();
    return withAuth()
        .contentType(ContentType.JSON)
        .when()
        .body(sched)
        .post(this.getSnomioLocation() + "/api/tickets/schedules")
        .then()
        .statusCode(201)
        .extract()
        .as(Schedule.class);
  }

  // ---------------------------------------------------------------------------
  // Bulk edit derives the due date too (issue #1949, AC3)
  // ---------------------------------------------------------------------------

  @Test
  void bulkEditRecalculatesTheDueDateForEveryTicket() {
    TicketDto first = createTicket();
    TicketDto second = createTicket();

    PriorityBucketDto asap =
        PriorityBucketDto.builder()
            .id(priorityBucketRepository.findByName("asap").orElseThrow().getId())
            .name("asap")
            .build();

    List<TicketBacklogDto> payload = List.of(backlogDto(first, asap), backlogDto(second, asap));

    List<?> updated =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(payload)
            .put(this.getSnomioLocation() + "/api/tickets/bulk")
            .then()
            .statusCode(200)
            .extract()
            .as(List.class);

    Assertions.assertEquals(2, updated.size());

    // Neither ticket has an external requestor, so the SLA runs from the created date, which for a
    // ticket created moments ago is today in Brisbane time.
    LocalDate expected = LocalDate.now(ZoneId.of("Australia/Brisbane")).plusDays(30);
    for (TicketDto ticket : List.of(first, second)) {
      Assertions.assertEquals(expected, reloadTicket(ticket).getDueDate());
    }
  }

  @Test
  void creatingATicketWithAPriorityDerivesTheDueDate() {
    // POST /api/tickets accepts a full TicketDto, so a client can create a ticket that already
    // carries a priority. That path runs through addPriorityToTicket like every other, so the
    // #1949 calculation applies on create too.
    PriorityBucketDto asap =
        PriorityBucketDto.builder()
            .id(priorityBucketRepository.findByName("asap").orElseThrow().getId())
            .name("asap")
            .build();

    TicketDto created = createTicketWith(asap, null);

    // No external requestor, so the SLA runs from the created date — today in Brisbane time.
    LocalDate expected = LocalDate.now(ZoneId.of("Australia/Brisbane")).plusDays(30);
    Assertions.assertEquals(expected, reloadTicket(created).getDueDate());
  }

  @Test
  void creatingATicketWithAPriorityKeepsADueDateTheCallerSupplied() {
    // The calculation only ever fills a blank due date. A new ticket starts blank, so the caller's
    // date has to be carried across before the priority is applied or it would be lost.
    PriorityBucketDto asap =
        PriorityBucketDto.builder()
            .id(priorityBucketRepository.findByName("asap").orElseThrow().getId())
            .name("asap")
            .build();

    LocalDate supplied = LocalDate.of(2026, 12, 25);
    TicketDto created = createTicketWith(asap, supplied);

    Assertions.assertEquals(supplied, reloadTicket(created).getDueDate());
  }

  @Test
  void creatingATicketWithNoPriorityLeavesTheDueDateBlank() {
    Assertions.assertNull(reloadTicket(createTicketWith(null, null)).getDueDate());
  }

  private TicketDto createTicketWith(PriorityBucketDto priorityBucket, LocalDate dueDate) {
    TicketDto ticket =
        TicketDto.builder()
            .createdBy("cgillespie")
            .title(TICKET_TITLE)
            .description(TICKET_DESC)
            .labels(null)
            .externalRequestors(null)
            .state(null)
            .ticketType(null)
            .priorityBucket(priorityBucket)
            .dueDate(dueDate)
            .created(Instant.now())
            .build();

    return withAuth()
        .contentType(ContentType.JSON)
        .when()
        .body(ticket)
        .post(this.getSnomioLocation() + "/api/tickets")
        .then()
        .statusCode(200)
        .extract()
        .as(TicketDto.class);
  }

  private TicketDtoExtended reloadTicket(TicketDto ticket) {
    return withAuth()
        .when()
        .get(this.getSnomioLocation() + "/api/tickets/" + ticket.getId())
        .then()
        .statusCode(200)
        .extract()
        .as(TicketDtoExtended.class);
  }

  private TicketBacklogDto backlogDto(TicketDto ticket, PriorityBucketDto priorityBucket) {
    TicketBacklogDto dto = new TicketBacklogDto();
    dto.setId(ticket.getId());
    dto.setTitle(ticket.getTitle());
    dto.setTicketNumber(ticket.getTicketNumber());
    dto.setDescription(ticket.getDescription());
    dto.setPriorityBucket(priorityBucket);
    return dto;
  }
}
