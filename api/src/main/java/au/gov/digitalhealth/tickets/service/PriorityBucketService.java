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
package au.gov.digitalhealth.tickets.service;

import au.gov.digitalhealth.lingo.exception.InvalidPriorityBucketProblem;
import au.gov.digitalhealth.lingo.exception.InvalidPriorityOrderProblem;
import au.gov.digitalhealth.lingo.exception.ResourceAlreadyExists;
import au.gov.digitalhealth.lingo.exception.ResourceInUseProblem;
import au.gov.digitalhealth.lingo.exception.ResourceNotFoundProblem;
import au.gov.digitalhealth.tickets.PriorityBucketDto;
import au.gov.digitalhealth.tickets.models.PriorityBucket;
import au.gov.digitalhealth.tickets.repository.PriorityBucketRepository;
import au.gov.digitalhealth.tickets.repository.TicketRepository;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PriorityBucketService {

  /**
   * Order indexes are renumbered from 1, matching the production seed in {@code V1_14__Priorities}.
   * Only the relative order matters — everything reads priorities through {@code
   * findAllByOrderByOrderIndexAsc} — but staying 1-based keeps hand-inspected data unsurprising.
   */
  private static final int FIRST_ORDER_INDEX = 1;

  final PriorityBucketRepository priorityBucketRepository;

  final TicketRepository ticketRepository;

  @Autowired
  public PriorityBucketService(
      PriorityBucketRepository priorityBucketRepository, TicketRepository ticketRepository) {
    this.priorityBucketRepository = priorityBucketRepository;
    this.ticketRepository = ticketRepository;
  }

  public PriorityBucket createAndReorder(PriorityBucket newPriorityBucket) {
    Optional<List<PriorityBucket>> optional =
        priorityBucketRepository.findByOrderIndexGreaterThan(newPriorityBucket.getOrderIndex() - 1);

    if (optional.isPresent()) {
      reorder(optional.get(), newPriorityBucket.getOrderIndex());
    }
    return priorityBucketRepository.save(newPriorityBucket);
  }

  public List<PriorityBucket> reorder(List<PriorityBucket> priorityBuckets, Integer index) {
    for (PriorityBucket priorityBucket : priorityBuckets) {
      if (priorityBucket.getOrderIndex() >= index) {
        Integer orderIndex = priorityBucket.getOrderIndex();
        priorityBucket.setOrderIndex(orderIndex + 1);
        priorityBucketRepository.save(priorityBucket);
      }
    }
    return priorityBuckets;
  }

  /**
   * Updates a priority's name, description and due date rule. The order index is deliberately not
   * touched here — ordering is a whole-list operation, see {@link #reorderAll(List)}.
   *
   * <p>A null {@code slaOffset} is a meaningful value, not "no change": it opts the priority out of
   * due date calculation (issue #1949), so it is copied across as given. The rule, unit and
   * rounding are copied the same way; the entity's {@code @PreUpdate} turns a null back into that
   * field's default rather than writing one into a non-null column.
   *
   * <p>Takes a {@link PriorityBucketDto} rather than the entity for the same reason {@code
   * PriorityBucketController.createBucket} does: the value is bound straight from the request body,
   * and a persistent entity there lets a caller supply {@code id}, {@code version} or the audit
   * columns.
   *
   * @param id the priority to update
   * @param updates the new field values
   * @return the saved priority
   */
  @Transactional
  public PriorityBucket updateBucket(Long id, PriorityBucketDto updates) {
    PriorityBucket existing = findOrThrow(id);

    String newName = updates.getName();
    if (newName != null && !newName.equals(existing.getName())) {
      priorityBucketRepository
          .findByName(newName)
          .filter(clash -> !clash.getId().equals(id))
          .ifPresent(
              clash -> {
                throw new ResourceAlreadyExists(
                    String.format("PriorityBucket with name %s already exists", newName));
              });
      existing.setName(newName);
    }
    existing.setDescription(updates.getDescription());
    existing.setDueDateRule(updates.getDueDateRule());
    existing.setReleasesAfter(requireValidReleasesAfter(updates.getReleasesAfter()));
    existing.setSlaOffset(updates.getSlaOffset());
    existing.setSlaOffsetUnit(updates.getSlaOffsetUnit());
    existing.setSlaRounding(updates.getSlaRounding());

    return priorityBucketRepository.save(existing);
  }

  /**
   * Reads a requested "releases after" count: null means 0, and a negative count is refused rather
   * than silently clamped, because "-1 releases after" has no meaning to correct it to.
   */
  public static int requireValidReleasesAfter(Integer releasesAfter) {
    if (releasesAfter == null) {
      return 0;
    }
    if (releasesAfter < 0) {
      throw new InvalidPriorityBucketProblem(
          "Releases after must be 0 or more, but was " + releasesAfter);
    }
    return releasesAfter;
  }

  /**
   * Deletes a priority that no ticket is using, then closes the gap it left in the ordering.
   *
   * <p>Refusing to delete a priority in use matches how labels and external requestors behave (see
   * {@code LabelController.deleteLabelType}). Reassigning every affected ticket is not something to
   * do silently behind a delete button.
   *
   * @param id the priority to delete
   */
  @Transactional
  public void deleteBucket(Long id) {
    PriorityBucket existing = findOrThrow(id);

    if (ticketRepository.existsByPriorityBucket(existing)) {
      throw new ResourceInUseProblem(
          String.format(
              "Priority bucket with ID %s is assigned to tickets and can't be deleted", id));
    }

    priorityBucketRepository.delete(existing);
    renumber(
        priorityBucketRepository.findAllByOrderByOrderIndexAsc().stream()
            .map(PriorityBucket::getId)
            .toList());
  }

  /**
   * Rewrites the whole priority ordering from a list of ids given in the order the user dragged
   * them into.
   *
   * <p>The list must name every priority exactly once. Accepting a partial list would let a stale
   * browser tab silently drop priorities out of the ordering, so a mismatch is rejected rather than
   * merged.
   *
   * @param orderedIds every priority id, in the intended display order
   * @return the reordered priorities
   */
  @Transactional
  public List<PriorityBucket> reorderAll(List<Long> orderedIds) {
    Set<Long> requested = new LinkedHashSet<>(orderedIds);
    if (requested.size() != orderedIds.size()) {
      throw new InvalidPriorityOrderProblem("The priority order contains a duplicate id");
    }

    Set<Long> known =
        priorityBucketRepository.findAll().stream()
            .map(PriorityBucket::getId)
            .collect(Collectors.toSet());
    if (!known.equals(requested)) {
      throw new InvalidPriorityOrderProblem(
          String.format(
              "The priority order must list every priority exactly once. Expected %s, got %s",
              known, requested));
    }

    return renumber(orderedIds);
  }

  /** Assigns sequential order indexes to the given ids, in the order given. */
  private List<PriorityBucket> renumber(List<Long> orderedIds) {
    Map<Long, PriorityBucket> byId =
        priorityBucketRepository.findAllById(orderedIds).stream()
            .collect(Collectors.toMap(PriorityBucket::getId, Function.identity()));

    List<PriorityBucket> ordered =
        orderedIds.stream().map(byId::get).filter(Objects::nonNull).toList();

    int orderIndex = FIRST_ORDER_INDEX;
    for (PriorityBucket bucket : ordered) {
      bucket.setOrderIndex(orderIndex++);
    }
    return priorityBucketRepository.saveAll(ordered);
  }

  private PriorityBucket findOrThrow(Long id) {
    return priorityBucketRepository
        .findById(id)
        .orElseThrow(
            () ->
                new ResourceNotFoundProblem(String.format("Priority bucket ID %s not found", id)));
  }
}
