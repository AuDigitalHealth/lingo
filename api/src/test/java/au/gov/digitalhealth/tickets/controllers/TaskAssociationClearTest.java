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

import au.gov.digitalhealth.tickets.TicketBacklogDto;
import au.gov.digitalhealth.tickets.TicketDto;
import au.gov.digitalhealth.tickets.TicketMergeRequest;
import au.gov.digitalhealth.tickets.TicketTestBaseLocal;
import au.gov.digitalhealth.tickets.models.TaskAssociation;
import au.gov.digitalhealth.tickets.models.Ticket;
import au.gov.digitalhealth.tickets.models.mappers.TicketMapper;
import au.gov.digitalhealth.tickets.repository.TaskAssociationRepository;
import au.gov.digitalhealth.tickets.repository.TicketRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.restassured.http.ContentType;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Issue aehrc/ncts-tooling#140: clearing a ticket's task in the backlog's bulk edit left the
 * task_association row behind, still pointing at the ticket, and deleting or merging the ticket
 * then failed on that row's foreign key.
 *
 * <p>Not {@code @Transactional}: each call runs in the server's own transaction over HTTP, so
 * fixtures are committed through {@link #inTransaction} first.
 */
class TaskAssociationClearTest extends TicketTestBaseLocal {

  @Autowired private TicketRepository ticketRepository;
  @Autowired private TaskAssociationRepository taskAssociationRepository;
  @Autowired private TicketMapper ticketMapper;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private PlatformTransactionManager transactionManager;

  @Test
  void clearingTheTaskInBulkEditDeletesTheTaskAssociationRow() {
    Ticket ticket = createTicket("Cleared in bulk edit");
    attachTaskAssociation(ticket, "AU-1001");

    clearTaskInBulkEdit(ticket);

    Assertions.assertTrue(taskAssociationRepository.findExisting(ticket.getId()).isEmpty());
    Assertions.assertNull(
        inTransaction(
            s -> ticketRepository.findById(ticket.getId()).orElseThrow().getTaskAssociation()));
  }

  @Test
  void ticketCanBeDeletedAfterItsTaskWasClearedInBulkEdit() {
    Ticket ticket = createTicket("Deleted after bulk clear");
    attachTaskAssociation(ticket, "AU-1002");
    clearTaskInBulkEdit(ticket);

    deleteTicket(ticket);

    Assertions.assertTrue(ticketRepository.findById(ticket.getId()).isEmpty());
  }

  @Test
  void taskCanBeAddedBackAfterItWasClearedInBulkEdit() {
    Ticket ticket = createTicket("Task added back");
    attachTaskAssociation(ticket, "AU-1003");
    clearTaskInBulkEdit(ticket);

    withAuth()
        .when()
        .post(getSnomioLocation() + "/api/tickets/" + ticket.getId() + "/taskAssociations/AU-1004")
        .then()
        .statusCode(200);

    Assertions.assertEquals(
        "AU-1004",
        taskAssociationRepository.findExisting(ticket.getId()).orElseThrow().getTaskId());
  }

  @Test
  void ticketWithALeftoverTaskAssociationRowCanBeDeleted() {
    // The state rows written before the fix leave behind: a row pointing at the ticket, with the
    // ticket's own task_association_id empty.
    Ticket ticket = createTicket("Leftover row, deleted");
    addLeftoverTaskAssociation(ticket, "AU-1005");

    deleteTicket(ticket);

    Assertions.assertTrue(ticketRepository.findById(ticket.getId()).isEmpty());
    Assertions.assertTrue(taskAssociationRepository.findExisting(ticket.getId()).isEmpty());
  }

  @Test
  void ticketWithALeftoverTaskAssociationRowCanBeMergedAway() {
    Ticket retained = createTicket("Retained");
    Ticket discarded = createTicket("Leftover row, merged");
    addLeftoverTaskAssociation(discarded, "AU-1006");

    withAuth()
        .contentType(ContentType.JSON)
        .body(mergeBody(retained, discarded))
        .when()
        .post(getSnomioLocation() + "/api/tickets/merge")
        .then()
        .statusCode(200);

    Assertions.assertTrue(ticketRepository.findById(discarded.getId()).isEmpty());
    Assertions.assertTrue(taskAssociationRepository.findExisting(discarded.getId()).isEmpty());
  }

  private void clearTaskInBulkEdit(Ticket ticket) {
    // Sends what the backlog's bulk edit sends for "clear task": the ticket as it is, with no task.
    TicketBacklogDto dto =
        inTransaction(
            s ->
                ticketMapper.toBacklogDto(ticketRepository.findById(ticket.getId()).orElseThrow()));
    dto.setTaskAssociation(null);

    withAuth()
        .contentType(ContentType.JSON)
        .body(List.of(dto))
        .when()
        .put(getSnomioLocation() + "/api/tickets/bulk")
        .then()
        .statusCode(200);
  }

  private void deleteTicket(Ticket ticket) {
    withAuth()
        .when()
        .delete(getSnomioLocation() + "/api/tickets/" + ticket.getId())
        .then()
        .statusCode(204);
  }

  private void attachTaskAssociation(Ticket ticket, String taskId) {
    inTransaction(
        s -> {
          Ticket managed = ticketRepository.findById(ticket.getId()).orElseThrow();
          TaskAssociation association =
              taskAssociationRepository.save(
                  TaskAssociation.builder().ticket(managed).taskId(taskId).build());
          managed.setTaskAssociation(association);
          return ticketRepository.saveAndFlush(managed);
        });
  }

  private void addLeftoverTaskAssociation(Ticket ticket, String taskId) {
    inTransaction(
        s ->
            taskAssociationRepository.saveAndFlush(
                TaskAssociation.builder()
                    .ticket(ticketRepository.findById(ticket.getId()).orElseThrow())
                    .taskId(taskId)
                    .build()));
  }

  private String mergeBody(Ticket retained, Ticket discarded) {
    try {
      return objectMapper.writeValueAsString(
          new TicketMergeRequest(retained.getId(), discarded.getId(), true, List.of()));
    } catch (Exception e) {
      throw new IllegalStateException("could not serialise merge request", e);
    }
  }

  private Ticket createTicket(String title) {
    TicketDto dto =
        TicketDto.builder()
            .title(title)
            .description(title + " description")
            .created(Instant.now())
            .createdBy("cgillespie")
            .build();

    TicketDto created =
        withAuth()
            .contentType(ContentType.JSON)
            .body(dto)
            .when()
            .post(getSnomioLocation() + "/api/tickets")
            .then()
            .statusCode(200)
            .extract()
            .as(TicketDto.class);

    return ticketRepository.findById(created.getId()).orElseThrow();
  }

  private <T> T inTransaction(TransactionCallback<T> callback) {
    return new TransactionTemplate(transactionManager).execute(callback);
  }
}
