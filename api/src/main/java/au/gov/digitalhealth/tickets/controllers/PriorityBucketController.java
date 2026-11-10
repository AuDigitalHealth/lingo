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

import au.gov.digitalhealth.lingo.exception.ResourceAlreadyExists;
import au.gov.digitalhealth.lingo.exception.ResourceNotFoundProblem;
import au.gov.digitalhealth.tickets.DueDateRule;
import au.gov.digitalhealth.tickets.PriorityBucketDto;
import au.gov.digitalhealth.tickets.SlaOffsetUnit;
import au.gov.digitalhealth.tickets.SlaRounding;
import au.gov.digitalhealth.tickets.models.PriorityBucket;
import au.gov.digitalhealth.tickets.models.Ticket;
import au.gov.digitalhealth.tickets.repository.PriorityBucketRepository;
import au.gov.digitalhealth.tickets.repository.TicketRepository;
import au.gov.digitalhealth.tickets.service.PriorityBucketService;
import au.gov.digitalhealth.tickets.service.TicketDueDateService;
import au.gov.digitalhealth.tickets.service.TicketServiceImpl;
import jakarta.annotation.Nullable;
import jakarta.transaction.Transactional;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import org.hibernate.Hibernate;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class PriorityBucketController {

  private final PriorityBucketRepository priorityBucketRepository;

  private final PriorityBucketService priorityBucketService;

  private final TicketRepository ticketRepository;

  private final TicketServiceImpl ticketService;

  private final TicketDueDateService ticketDueDateService;

  public PriorityBucketController(
      PriorityBucketRepository priorityBucketRepository,
      PriorityBucketService priorityBucketService,
      TicketRepository ticketRepository,
      TicketServiceImpl ticketService,
      TicketDueDateService ticketDueDateService) {
    this.priorityBucketRepository = priorityBucketRepository;
    this.priorityBucketService = priorityBucketService;
    this.ticketRepository = ticketRepository;
    this.ticketService = ticketService;
    this.ticketDueDateService = ticketDueDateService;
  }

  @GetMapping(value = "/api/tickets/priorityBuckets")
  public ResponseEntity<List<PriorityBucket>> getAllBuckets() {

    List<PriorityBucket> priorityBuckets = priorityBucketRepository.findAllByOrderByOrderIndexAsc();

    return new ResponseEntity<>(priorityBuckets, HttpStatus.OK);
  }

  /**
   * Creates a priority bucket.
   *
   * <p>Takes a {@link PriorityBucketDto} rather than the {@link PriorityBucket} entity, and copies
   * only the fields a caller is allowed to set. Binding the request body straight onto the entity
   * let a caller supply {@code id}, {@code version} or the audit columns, and a supplied {@code id}
   * would reach {@code save()} and update that existing row instead of inserting a new bucket. The
   * accepted JSON is unchanged - the DTO carries the same field names.
   */
  @PostMapping(value = "/api/tickets/priorityBuckets")
  public ResponseEntity<PriorityBucket> createBucket(
      @RequestBody PriorityBucketDto priorityBucketDto) {

    Optional<PriorityBucket> priorityBucketNameOptional =
        priorityBucketRepository.findByName(priorityBucketDto.getName());

    if (priorityBucketNameOptional.isPresent()) {
      throw new ResourceAlreadyExists(
          String.format("PriorityBucket with name %s already exists", priorityBucketDto.getName()));
    }

    PriorityBucket priorityBucket =
        PriorityBucket.builder()
            .name(priorityBucketDto.getName())
            .orderIndex(priorityBucketDto.getOrderIndex())
            .description(priorityBucketDto.getDescription())
            .dueDateRule(
                Objects.requireNonNullElse(priorityBucketDto.getDueDateRule(), DueDateRule.OFFSET))
            .releasesAfter(
                PriorityBucketService.requireValidReleasesAfter(
                    priorityBucketDto.getReleasesAfter()))
            .slaOffset(priorityBucketDto.getSlaOffset())
            .slaOffsetUnit(
                Objects.requireNonNullElse(
                    priorityBucketDto.getSlaOffsetUnit(), SlaOffsetUnit.DAYS))
            .slaRounding(
                Objects.requireNonNullElse(priorityBucketDto.getSlaRounding(), SlaRounding.NONE))
            .build();

    List<PriorityBucket> priorityBuckets = priorityBucketRepository.findAll();

    if (!priorityBuckets.isEmpty()) {
      PriorityBucket newPriorityBucket = priorityBucketService.createAndReorder(priorityBucket);
      return new ResponseEntity<>(newPriorityBucket, HttpStatus.OK);
    }

    PriorityBucket priorityBucket1 = priorityBucketRepository.save(priorityBucket);
    return new ResponseEntity<>(priorityBucket1, HttpStatus.OK);
  }

  /**
   * Updates a priority's name, description and due date rule.
   *
   * <p>Ordering is not editable here — it is a whole-list operation, see {@link
   * #reorderBuckets(List)}.
   *
   * <p>Takes a {@link PriorityBucketDto} rather than the {@link PriorityBucket} entity, matching
   * {@link #createBucket(PriorityBucketDto)}. Binding a request body onto a persistent entity lets
   * a caller supply {@code id}, {@code version} or the audit columns. The accepted JSON is
   * unchanged — the DTO carries the same field names.
   */
  @PutMapping(
      value = "/api/tickets/priorityBuckets/{priorityBucketId}",
      consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<PriorityBucket> updateBucket(
      @PathVariable Long priorityBucketId, @RequestBody PriorityBucketDto priorityBucketDto) {

    return new ResponseEntity<>(
        priorityBucketService.updateBucket(priorityBucketId, priorityBucketDto), HttpStatus.OK);
  }

  /**
   * Rewrites the whole priority ordering. The body is every priority id in the intended display
   * order, which is what the settings page's drag-and-drop list produces.
   */
  @PutMapping(
      value = "/api/tickets/priorityBuckets/order",
      consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<List<PriorityBucket>> reorderBuckets(@RequestBody List<Long> orderedIds) {

    priorityBucketService.reorderAll(orderedIds);
    return new ResponseEntity<>(
        priorityBucketRepository.findAllByOrderByOrderIndexAsc(), HttpStatus.OK);
  }

  /** Deletes a priority that no ticket is using. */
  @DeleteMapping(value = "/api/tickets/priorityBuckets/{priorityBucketId}")
  public ResponseEntity<Void> deletePriorityBucket(@PathVariable Long priorityBucketId) {

    priorityBucketService.deleteBucket(priorityBucketId);
    return ResponseEntity.noContent().build();
  }

  /**
   * Sets a ticket's priority and, per issue #1949, derives its due date from the requested date
   * plus the priority's SLA offset when the ticket does not already have one.
   *
   * <p>{@code @Transactional} because the due date calculation walks the ticket's lazily-loaded
   * external requestors and {@code spring.jpa.open-in-view} is off.
   */
  @Transactional
  @PutMapping(value = "/api/tickets/{ticketId}/priorityBuckets/{priorityBucketId}")
  public ResponseEntity<PriorityBucket> addBucket(
      @PathVariable Long ticketId, @PathVariable Long priorityBucketId) {

    Ticket ticket =
        ticketRepository
            .findById(ticketId)
            .orElseThrow(
                () ->
                    new ResourceNotFoundProblem(
                        String.format("Ticket with ID %s not found", ticketId)));
    ticketService.validateTicketState(ticket);

    PriorityBucket priorityBucket =
        priorityBucketRepository
            .findById(priorityBucketId)
            .orElseThrow(
                () ->
                    new ResourceNotFoundProblem(
                        String.format("Priority bucket ID %s not found", priorityBucketId)));

    ticket.setPriorityBucket(priorityBucket);
    ticketDueDateService.applyDueDateIfAbsent(ticket);
    ticketRepository.save(ticket);

    // Unproxied before it is serialised. When the ticket already carries a priority, loading the
    // ticket above puts an uninitialised proxy for that bucket in the persistence context, and
    // findById then hands back that same proxy rather than a fresh instance. No Jackson Hibernate
    // module is registered, so Jackson walks the proxy's hibernateLazyInitializer and 500s -- and
    // it does so after this method returns and the transaction has committed, so the priority and
    // due date are saved and only the response fails. The effect is that setting a priority works
    // once and errors on every change after it. Same class of fault as the LINGO-NPC-9J fix on
    // deletePriorityBucket below. PriorityBucket holds only scalars, so unwrapping it here is a
    // complete answer rather than deferring the problem to a nested association.
    return new ResponseEntity<>(
        Hibernate.unproxy(priorityBucket, PriorityBucket.class), HttpStatus.OK);
  }

  /** The due date a ticket's priority would give it; null when the priority derives none. */
  public record CalculatedDueDate(@Nullable LocalDate dueDate) {}

  /**
   * The due date the ticket's current priority would give it, whatever due date it has now.
   *
   * <p>Setting a priority only fills a blank due date, so changing the priority of a ticket that
   * already has one leaves the old date. The ticket screen calls this after a priority change to
   * offer the author the recalculated date instead (issue #1949).
   *
   * <p>{@code @Transactional} for the same reason as {@link #addBucket}.
   */
  @Transactional
  @GetMapping(value = "/api/tickets/{ticketId}/dueDate/calculated")
  public CalculatedDueDate calculatedDueDate(@PathVariable Long ticketId) {
    Ticket ticket =
        ticketRepository
            .findById(ticketId)
            .orElseThrow(
                () ->
                    new ResourceNotFoundProblem(
                        String.format("Ticket with ID %s not found", ticketId)));
    return new CalculatedDueDate(ticketDueDateService.calculateDueDate(ticket).orElse(null));
  }

  @DeleteMapping(value = "/api/tickets/{ticketId}/priorityBuckets")
  public ResponseEntity<Void> deleteBucket(@PathVariable Long ticketId) {

    Ticket ticket =
        ticketRepository
            .findById(ticketId)
            .orElseThrow(
                () ->
                    new ResourceNotFoundProblem(
                        String.format("Ticket with ID %s not found", ticketId)));
    ticketService.validateTicketState(ticket);

    ticket.setPriorityBucket(null);
    ticketRepository.save(ticket);

    // Return an empty 204: the client only checks the status, and serialising the Ticket entity
    // here triggered a Jackson failure on its lazy `taskAssociation` proxy (LINGO-NPC-9J).
    return ResponseEntity.noContent().build();
  }
}
