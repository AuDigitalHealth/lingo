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

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;

import au.gov.digitalhealth.tickets.DueDateRule;
import au.gov.digitalhealth.tickets.SlaOffsetUnit;
import au.gov.digitalhealth.tickets.SlaRounding;
import au.gov.digitalhealth.tickets.TicketTestBaseLocal;
import au.gov.digitalhealth.tickets.models.ExternalRequestor;
import au.gov.digitalhealth.tickets.models.Iteration;
import au.gov.digitalhealth.tickets.models.PriorityBucket;
import au.gov.digitalhealth.tickets.models.TaskAssociation;
import au.gov.digitalhealth.tickets.models.Ticket;
import au.gov.digitalhealth.tickets.models.TicketExternalRequestor;
import au.gov.digitalhealth.tickets.repository.ExternalRequestorRepository;
import au.gov.digitalhealth.tickets.repository.IterationRepository;
import au.gov.digitalhealth.tickets.repository.PriorityBucketRepository;
import au.gov.digitalhealth.tickets.repository.TaskAssociationRepository;
import au.gov.digitalhealth.tickets.repository.TicketExternalRequestorRepository;
import au.gov.digitalhealth.tickets.repository.TicketRepository;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

class PriorityBucketControllerTest extends TicketTestBaseLocal {

  /** Matches {@code snomio.timezone} in the test profile. */
  private static final ZoneId BRISBANE_ZONE = ZoneId.of("Australia/Brisbane");

  @Autowired private TicketRepository ticketRepository;

  @Autowired private PlatformTransactionManager transactionManager;

  @Autowired private IterationRepository iterationRepository;

  @Autowired private TaskAssociationRepository taskAssociationRepository;

  @Autowired private PriorityBucketRepository priorityBucketRepository;

  @Autowired private ExternalRequestorRepository externalRequestorRepository;

  @Autowired private TicketExternalRequestorRepository ticketExternalRequestorRepository;

  @Test
  void deletePriorityBucketOnTicketWithTaskAssociationReturns204() {
    // Reproduces LINGO-NPC-9J: the delete endpoint previously returned the Ticket entity, and
    // Jackson failed serialising its lazy `taskAssociation` proxy, 500ing every delete on a ticket
    // that had an associated task. The endpoint now returns an empty 204, so nothing is serialised.
    Ticket ticket =
        ticketRepository.save(
            Ticket.builder()
                .title("LINGO-NPC-9J regression")
                .description("ticket with a task association")
                .build());

    TaskAssociation taskAssociation = new TaskAssociation();
    taskAssociation.setTicket(ticket);
    taskAssociation.setTaskId("AU-9J-regression");
    taskAssociationRepository.save(taskAssociation);

    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .delete(this.getSnomioLocation() + "/api/tickets/" + ticket.getId() + "/priorityBuckets")
        .then()
        .statusCode(204);
  }

  @Test
  void getAllBuckets() {
    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .get(this.getSnomioLocation() + "/api/tickets/priorityBuckets")
        .then()
        .statusCode(200)
        .extract()
        .as(PriorityBucket[].class);
  }

  @Test
  void createPriorityBucket() {
    PriorityBucket newPriorityBucket =
        PriorityBucket.builder()
            .name("Add to end")
            .description("Won't reorder list")
            .orderIndex(3)
            .build();

    PriorityBucket newBucket =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(newPriorityBucket)
            .post(this.getSnomioLocation() + "/api/tickets/priorityBuckets")
            .then()
            .statusCode(200)
            .extract()
            .as(PriorityBucket.class);
    Integer order = newBucket.getOrderIndex();
    Assertions.assertEquals(3, order.intValue());

    PriorityBucket newPriorityBucketMiddle =
        PriorityBucket.builder()
            .name("Add to middle")
            .description("Will reorder list")
            .orderIndex(2)
            .build();

    PriorityBucket newBucketMiddle =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(newPriorityBucketMiddle)
            .post(this.getSnomioLocation() + "/api/tickets/priorityBuckets")
            .then()
            .statusCode(200)
            .extract()
            .as(PriorityBucket.class);
    order = newBucketMiddle.getOrderIndex();
    Assertions.assertEquals(2, order.intValue());

    PriorityBucket[] allBuckets =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .get(this.getSnomioLocation() + "/api/tickets/priorityBuckets")
            .then()
            .statusCode(200)
            .extract()
            .as(PriorityBucket[].class);

    PriorityBucket middleBucketReturned = allBuckets[2];
    Assertions.assertEquals("Will reorder list", middleBucketReturned.getDescription());
    PriorityBucket finalBucketReturned = allBuckets[4];
    Assertions.assertEquals("Won't reorder list", finalBucketReturned.getDescription());
  }

  /**
   * The create endpoint used to bind the request body straight onto the {@code PriorityBucket}
   * entity, so a caller could supply an {@code id} and have it reach {@code save()} — updating that
   * existing row instead of inserting a new bucket. It now takes a DTO and copies only the fields a
   * caller may set, so a supplied id is ignored.
   */
  @Test
  void createPriorityBucketIgnoresACallerSuppliedId() {
    long existingId = priorityBucketRepository.findAll().getFirst().getId();

    PriorityBucket created =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(
                String.format(
                    "{\"id\": %d, \"name\": \"Supplied id ignored\", \"orderIndex\": 7}",
                    existingId))
            .post(this.getSnomioLocation() + "/api/tickets/priorityBuckets")
            .then()
            .statusCode(200)
            .extract()
            .as(PriorityBucket.class);

    assertThat(created.getId()).isNotNull().isNotEqualTo(existingId);
    assertThat(created.getName()).isEqualTo("Supplied id ignored");
    assertThat(priorityBucketRepository.findById(existingId)).isPresent();
  }

  // ---------------------------------------------------------------------------
  // Due date derived from priority (issue #1949)
  // ---------------------------------------------------------------------------

  @Test
  void settingPriorityDerivesTheDueDateFromTheEarliestRequestedDate() {
    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 3, 1), LocalDate.of(2026, 1, 15));

    setPriority(ticket, "asap");

    // Earliest requested date 2026-01-15 plus the "asap" 30 day offset.
    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.of(2026, 2, 14));
  }

  @Test
  void settingPriorityDoesNotOverwriteAnExistingDueDate() {
    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 15));
    LocalDate manuallySet = LocalDate.of(2026, 12, 25);
    ticket.setDueDate(manuallySet);
    ticketRepository.save(ticket);

    setPriority(ticket, "asap");

    assertThat(reload(ticket).getDueDate()).isEqualTo(manuallySet);
  }

  @Test
  void settingPriorityFallsBackToTheCreatedDateWhenThereIsNoRequestedDate() {
    Ticket ticket = ticketWithRequestedDates();

    setPriority(ticket, "soon");

    // No external requestor, so the SLA runs from the ticket's created date. The ticket was just
    // created, so that is today in Brisbane time.
    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.now(BRISBANE_ZONE).plusDays(60));
  }

  @Test
  void settingAPriorityWithNoSlaOffsetLeavesTheDueDateBlank() {
    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 15));

    setPriority(ticket, "whenevs");

    assertThat(reload(ticket).getDueDate()).isNull();
  }

  @Test
  void clearingThePriorityLeavesTheDueDateInPlace() {
    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 15));
    setPriority(ticket, "asap");

    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .delete(this.getSnomioLocation() + "/api/tickets/" + ticket.getId() + "/priorityBuckets")
        .then()
        .statusCode(204);

    Ticket reloaded = reload(ticket);
    assertThat(reloaded.getPriorityBucket()).isNull();
    assertThat(reloaded.getDueDate()).isEqualTo(LocalDate.of(2026, 2, 14));
  }

  // ---------------------------------------------------------------------------
  // Managing the priorities themselves (settings UI)
  // ---------------------------------------------------------------------------

  @Test
  void updatingAPriorityChangesItsNameDescriptionAndSla() {
    PriorityBucket existing = priorityBucketRepository.findByName("asap").orElseThrow();

    PriorityBucket updated =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(
                PriorityBucket.builder()
                    .name("urgent")
                    .description("renamed and re-scoped")
                    .slaOffset(14)
                    .build())
            .put(this.getSnomioLocation() + "/api/tickets/priorityBuckets/" + existing.getId())
            .then()
            .statusCode(200)
            .extract()
            .as(PriorityBucket.class);

    assertThat(updated.getName()).isEqualTo("urgent");
    assertThat(updated.getDescription()).isEqualTo("renamed and re-scoped");
    assertThat(updated.getSlaOffset()).isEqualTo(14);
    // The order index is not editable through this endpoint, so it must survive untouched.
    assertThat(updated.getOrderIndex()).isEqualTo(existing.getOrderIndex());
  }

  @Test
  void renamingAPriorityToAnAlreadyUsedNameIsRejected() {
    PriorityBucket existing = priorityBucketRepository.findByName("asap").orElseThrow();

    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .body(PriorityBucket.builder().name("soon").description("clashes").build())
        .put(this.getSnomioLocation() + "/api/tickets/priorityBuckets/" + existing.getId())
        .then()
        .statusCode(409);

    assertThat(priorityBucketRepository.findById(existing.getId()).orElseThrow().getName())
        .isEqualTo("asap");
  }

  @Test
  void clearingTheSlaOffsetStopsANewDueDateBeingDerived() {
    // A blank SLA in the settings UI is a value, not an omission: it opts the priority out of the
    // #1949 calculation.
    PriorityBucket existing = priorityBucketRepository.findByName("asap").orElseThrow();

    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .body(PriorityBucket.builder().name("asap").description("no SLA any more").build())
        .put(this.getSnomioLocation() + "/api/tickets/priorityBuckets/" + existing.getId())
        .then()
        .statusCode(200);

    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 15));
    setPriority(ticket, "asap");

    assertThat(reload(ticket).getDueDate()).isNull();
  }

  @Test
  void changingAPriorityThatIsAlreadySetStillReturns200() {
    // Setting a priority worked once and 500'd on every change after it. The second call loads a
    // ticket that already has a priority, which puts an uninitialised proxy for that bucket in the
    // persistence context; findById then returned that proxy, and Jackson -- with no Hibernate
    // module registered -- walked its hibernateLazyInitializer and failed. The failure came after
    // the transaction committed, so the write went through and only the response broke, which is
    // why it went unnoticed: the UI showed an error over a change that had actually been saved.
    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 15));

    setPriority(ticket, "asap");
    assertThat(persistedPriorityName(ticket)).isEqualTo("asap");

    setPriority(ticket, "soon");

    assertThat(persistedPriorityName(ticket)).isEqualTo("soon");
    // The due date was filled in by the first call, so the second must leave it where it was.
    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.of(2026, 2, 14));
  }

  // ---------------------------------------------------------------------------
  // Due date driven by the release calendar (issue #1949)
  // ---------------------------------------------------------------------------

  @Test
  void aRequestInsideAReleaseWindowIsDueWhenThatReleaseShips() {
    release("January 2026", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 23));
    releaseBoundPriority();

    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 15));
    setPriority(ticket, "release bound");

    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.of(2026, 1, 23));
  }

  @Test
  void aRequestOnTheLastDayOfAReleaseIsStillInsideIt() {
    // The window is compared as calendar days in the business zone, so a request made on the
    // release's final day belongs to that release rather than falling through to the offset.
    release("January 2026", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 23));
    releaseBoundPriority();

    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 23));
    setPriority(ticket, "release bound");

    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.of(2026, 1, 23));
  }

  @Test
  void aRequestOutsideEveryReleaseWindowFallsBackToTheEndOfNextMonth() {
    release("January 2026", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 23));
    releaseBoundPriority();

    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 6, 15));
    setPriority(ticket, "release bound");

    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.of(2026, 7, 31));
  }

  @Test
  void aReleaseMissingAnEndDateIsNotTreatedAsConfigured() {
    // A half-filled release is not an answer. Reading one as a match would give a due date derived
    // from a null, so the calculation falls back to the priority's own offset instead.
    release("Unscheduled", LocalDate.of(2026, 1, 1), null);
    releaseBoundPriority();

    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 15));
    setPriority(ticket, "release bound");

    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.of(2026, 2, 28));
  }

  /** The case from testing on issue #1949, with the November and December 2026 releases. */
  @Test
  void aNextReleaseRequestIsDueWhenTheFollowingReleaseShips() {
    release("November 2026", LocalDate.of(2026, 10, 19), LocalDate.of(2026, 11, 17));
    release("December 2026", LocalDate.of(2026, 11, 18), LocalDate.of(2026, 12, 17));
    nextReleasePriority();

    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 10, 30));
    setPriority(ticket, "next release");

    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.of(2026, 12, 17));
  }

  @Test
  void aReleaseNestedInsideTheCurrentOneIsNotTheNextRelease() {
    release("November 2026", LocalDate.of(2026, 10, 19), LocalDate.of(2026, 11, 17));
    release("Hotfix", LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 9));
    release("December 2026", LocalDate.of(2026, 11, 18), LocalDate.of(2026, 12, 17));
    nextReleasePriority();

    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 10, 30));
    setPriority(ticket, "next release");

    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.of(2026, 12, 17));
  }

  @Test
  void aNextReleaseRequestInTheLastReleaseSetUpFallsBackToTheOffset() {
    release("December 2026", LocalDate.of(2026, 11, 18), LocalDate.of(2026, 12, 17));
    nextReleasePriority();

    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 12, 1));
    setPriority(ticket, "next release");

    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.of(2027, 1, 30));
  }

  @Test
  void theCalculatedDueDateIgnoresTheDueDateAlreadySet() {
    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 15));
    ticket.setDueDate(LocalDate.of(2026, 12, 25));
    ticketRepository.save(ticket);
    setPriority(ticket, "asap");

    calculatedDueDate(ticket).body("dueDate", equalTo("2026-02-14"));
    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.of(2026, 12, 25));
  }

  @Test
  void theCalculatedDueDateIsNullWithoutAPriority() {
    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 15));

    calculatedDueDate(ticket).body("dueDate", nullValue());
  }

  @Test
  void overlappingReleasesResolveToTheSoonestDeadline() {
    release("Long window", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 3, 27));
    release("Short window", LocalDate.of(2026, 1, 10), LocalDate.of(2026, 1, 23));
    releaseBoundPriority();

    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 15));
    setPriority(ticket, "release bound");

    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.of(2026, 1, 23));
  }

  @Test
  void updatingAPriorityChangesItsRuleReleaseCountUnitAndRounding() {
    PriorityBucket existing = priorityBucketRepository.findByName("asap").orElseThrow();

    PriorityBucket updated =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body(
                PriorityBucket.builder()
                    .name("asap")
                    .description("now follows the release calendar")
                    .dueDateRule(DueDateRule.RELEASE_END)
                    .releasesAfter(2)
                    .slaOffset(1)
                    .slaOffsetUnit(SlaOffsetUnit.MONTHS)
                    .slaRounding(SlaRounding.END_OF_MONTH)
                    .build())
            .put(this.getSnomioLocation() + "/api/tickets/priorityBuckets/" + existing.getId())
            .then()
            .statusCode(200)
            .extract()
            .as(PriorityBucket.class);

    assertThat(updated.getDueDateRule()).isEqualTo(DueDateRule.RELEASE_END);
    assertThat(updated.getReleasesAfter()).isEqualTo(2);
    assertThat(updated.getSlaOffset()).isEqualTo(1);
    assertThat(updated.getSlaOffsetUnit()).isEqualTo(SlaOffsetUnit.MONTHS);
    assertThat(updated.getSlaRounding()).isEqualTo(SlaRounding.END_OF_MONTH);
  }

  @Test
  void aNegativeReleaseCountIsRefused() {
    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .body(
            "{\"name\": \"backwards\", \"orderIndex\": 4, \"dueDateRule\": \"RELEASE_END\","
                + " \"releasesAfter\": -1}")
        .post(this.getSnomioLocation() + "/api/tickets/priorityBuckets")
        .then()
        .statusCode(400);

    assertThat(priorityBucketRepository.findByName("backwards")).isEmpty();
  }

  @Test
  void aPriorityCreatedWithoutARuleDefaultsToAPlainDayOffset() {
    // A client that predates the release rule sends name, order and offset only. It must keep the
    // behaviour it had rather than writing nulls into the non-null columns.
    PriorityBucket created =
        withAuth()
            .contentType(ContentType.JSON)
            .when()
            .body("{\"name\": \"legacy client\", \"orderIndex\": 4, \"slaOffset\": 21}")
            .post(this.getSnomioLocation() + "/api/tickets/priorityBuckets")
            .then()
            .statusCode(200)
            .extract()
            .as(PriorityBucket.class);

    assertThat(created.getDueDateRule()).isEqualTo(DueDateRule.OFFSET);
    assertThat(created.getReleasesAfter()).isZero();
    assertThat(created.getSlaOffsetUnit()).isEqualTo(SlaOffsetUnit.DAYS);
    assertThat(created.getSlaRounding()).isEqualTo(SlaRounding.NONE);

    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 15));
    setPriority(ticket, "legacy client");

    assertThat(reload(ticket).getDueDate()).isEqualTo(LocalDate.of(2026, 2, 5));
  }

  @Test
  void reorderingRewritesTheDisplayOrder() {
    List<Long> reversed =
        new ArrayList<>(
            priorityBucketRepository.findAllByOrderByOrderIndexAsc().stream()
                .map(PriorityBucket::getId)
                .toList());
    Collections.reverse(reversed);

    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .body(reversed)
        .put(this.getSnomioLocation() + "/api/tickets/priorityBuckets/order")
        .then()
        .statusCode(200);

    assertThat(priorityBucketRepository.findAllByOrderByOrderIndexAsc())
        .extracting(PriorityBucket::getName)
        .containsExactly("whenevs", "soon", "asap");
  }

  @Test
  void reorderingWithAPriorityMissingFromTheListIsRejected() {
    // A stale browser tab must not be able to silently drop a priority out of the ordering.
    List<Long> incomplete =
        priorityBucketRepository.findAllByOrderByOrderIndexAsc().stream()
            .map(PriorityBucket::getId)
            .limit(2)
            .toList();

    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .body(incomplete)
        .put(this.getSnomioLocation() + "/api/tickets/priorityBuckets/order")
        .then()
        .statusCode(400);

    assertThat(priorityBucketRepository.findAllByOrderByOrderIndexAsc())
        .extracting(PriorityBucket::getName)
        .containsExactly("asap", "soon", "whenevs");
  }

  @Test
  void deletingAPriorityThatTicketsAreUsingIsRejected() {
    Ticket ticket = ticketWithRequestedDates(LocalDate.of(2026, 1, 15));
    setPriority(ticket, "soon");
    PriorityBucket inUse = priorityBucketRepository.findByName("soon").orElseThrow();

    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .delete(this.getSnomioLocation() + "/api/tickets/priorityBuckets/" + inUse.getId())
        .then()
        .statusCode(409);

    assertThat(priorityBucketRepository.findByName("soon")).isPresent();
  }

  @Test
  void deletingAnUnusedPriorityClosesTheGapItLeavesInTheOrder() {
    PriorityBucket unused = priorityBucketRepository.findByName("soon").orElseThrow();

    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .delete(this.getSnomioLocation() + "/api/tickets/priorityBuckets/" + unused.getId())
        .then()
        .statusCode(204);

    List<PriorityBucket> remaining = priorityBucketRepository.findAllByOrderByOrderIndexAsc();
    assertThat(remaining).extracting(PriorityBucket::getName).containsExactly("asap", "whenevs");
    assertThat(remaining).extracting(PriorityBucket::getOrderIndex).containsExactly(1, 2);
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private Ticket ticketWithRequestedDates(LocalDate... requestedDates) {
    Ticket ticket =
        ticketRepository.save(
            Ticket.builder().title("#1949 due date").description("due date derivation").build());

    for (int i = 0; i < requestedDates.length; i++) {
      ExternalRequestor externalRequestor =
          externalRequestorRepository.save(
              ExternalRequestor.builder().name("Requestor " + i + " " + ticket.getId()).build());
      ticketExternalRequestorRepository.save(
          TicketExternalRequestor.builder()
              .ticket(ticket)
              .externalRequestor(externalRequestor)
              .dateRequested(requestedDates[i])
              .build());
    }
    return ticket;
  }

  private void setPriority(Ticket ticket, String priorityName) {
    PriorityBucket priorityBucket = priorityBucketRepository.findByName(priorityName).orElseThrow();

    withAuth()
        .contentType(ContentType.JSON)
        .when()
        .put(
            this.getSnomioLocation()
                + "/api/tickets/"
                + ticket.getId()
                + "/priorityBuckets/"
                + priorityBucket.getId())
        .then()
        .statusCode(200);
  }

  private ValidatableResponse calculatedDueDate(Ticket ticket) {
    return withAuth()
        .when()
        .get(this.getSnomioLocation() + "/api/tickets/" + ticket.getId() + "/dueDate/calculated")
        .then()
        .statusCode(200);
  }

  private Ticket reload(Ticket ticket) {
    return ticketRepository.findById(ticket.getId()).orElseThrow();
  }

  /**
   * The name of the priority currently persisted against the ticket.
   *
   * <p>Read inside a transaction rather than off {@link #reload(Ticket)}. The tests run outside any
   * session, so a reloaded ticket's {@code priorityBucket} is an uninitialised proxy and touching a
   * field on it throws {@code LazyInitializationException}. Asserting a null priority is safe
   * without this (nothing is dereferenced); asserting its name is not. The transaction is scoped to
   * this read rather than put on the test method, which drives the endpoint over HTTP and must not
   * hold one.
   */
  private String persistedPriorityName(Ticket ticket) {
    return new TransactionTemplate(transactionManager)
        .execute(
            status -> {
              PriorityBucket bucket = reload(ticket).getPriorityBucket();
              return bucket == null ? null : bucket.getName();
            });
  }

  private Iteration release(String name, LocalDate startDate, LocalDate endDate) {
    return iterationRepository.save(
        Iteration.builder()
            .name(name)
            .startDate(startDate == null ? null : startDate.atStartOfDay(BRISBANE_ZONE).toInstant())
            .endDate(endDate == null ? null : endDate.atStartOfDay(BRISBANE_ZONE).toInstant())
            .active(true)
            .completed(false)
            .build());
  }

  /** Priority 2 as V1_46 seeds it: the release after, falling back to 60 days. */
  private PriorityBucket nextReleasePriority() {
    return priorityBucketRepository.save(
        PriorityBucket.builder()
            .name("next release")
            .description("due when the following release ships")
            .orderIndex(4)
            .dueDateRule(DueDateRule.RELEASE_END)
            .releasesAfter(1)
            .slaOffset(60)
            .slaOffsetUnit(SlaOffsetUnit.DAYS)
            .slaRounding(SlaRounding.NONE)
            .build());
  }

  /** Priority 1 as V1_46 seeds it: the release calendar, falling back to the end of next month. */
  private PriorityBucket releaseBoundPriority() {
    return priorityBucketRepository.save(
        PriorityBucket.builder()
            .name("release bound")
            .description("due when the release ships")
            .orderIndex(4)
            .dueDateRule(DueDateRule.RELEASE_END)
            .releasesAfter(0)
            .slaOffset(1)
            .slaOffsetUnit(SlaOffsetUnit.MONTHS)
            .slaRounding(SlaRounding.END_OF_MONTH)
            .build());
  }
}
