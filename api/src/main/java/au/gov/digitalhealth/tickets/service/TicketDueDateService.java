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

import au.gov.digitalhealth.tickets.DueDateRule;
import au.gov.digitalhealth.tickets.SlaOffsetUnit;
import au.gov.digitalhealth.tickets.SlaRounding;
import au.gov.digitalhealth.tickets.models.Iteration;
import au.gov.digitalhealth.tickets.models.PriorityBucket;
import au.gov.digitalhealth.tickets.models.Ticket;
import au.gov.digitalhealth.tickets.models.TicketExternalRequestor;
import au.gov.digitalhealth.tickets.repository.IterationRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.Comparator;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import org.springframework.stereotype.Service;

/**
 * Derives a ticket's due date from its priority, per issue #1949.
 *
 * <p>Every input is data on the selected {@link PriorityBucket} rather than a branch in code, so
 * changing an SLA is a data update rather than a release. A priority names a {@link DueDateRule}
 * and carries an offset — a number, a {@link SlaOffsetUnit} and a {@link SlaRounding} — that the
 * rule uses.
 *
 * <p>The agreed rules are:
 *
 * <ul>
 *   <li>The requested date is the <em>earliest</em> {@code dateRequested} across the ticket's
 *       external requestors, so no requestor's SLA is silently missed when several are attached.
 *   <li>If there is no external requestor, or none of them carry a date, the ticket's created date
 *       is used instead.
 *   <li>{@link DueDateRule#RELEASE_END} looks the requested date up in the release calendar, then
 *       counts the priority's {@code releasesAfter} releases on from there: with 0, a request made
 *       inside a release window is due when that release ships; with 1, when the release after it
 *       ships. A request made outside every window, made at a site whose release dates are not
 *       filled in, or counting past the last release set up so far, falls through to the offset —
 *       an unconfigured calendar must not leave tickets with no due date.
 *   <li>{@link DueDateRule#OFFSET} shifts the requested date by the offset and snaps it. "The end
 *       of next month" is one month, rounded to the end of the month.
 *   <li>The calculation only ever <em>fills a blank</em> due date. A due date already on the ticket
 *       is never overwritten, whether it was set by hand or derived earlier.
 * </ul>
 *
 * <p>The release lookup keys off the <em>requested</em> date, not today's date. It is the same
 * anchor the offset rules use, so a ticket recalculated a year later still gets the date it should
 * have had; keying off today would hand a backfilled or late-triaged ticket a due date decided by
 * when somebody happened to click the priority.
 */
@Service
public class TicketDueDateService {

  /**
   * The zone the created-date fallback is collapsed in, so it agrees with every other date Snomio
   * shows. Configured via {@code snomio.timezone} (see {@code TimeZoneConfiguration}) rather than
   * hardcoded: Snomio serves both the Australian AMT and the Irish NMPC extension, whose users are
   * ten hours apart, and an SLA clock that starts on the wrong calendar day gives a due date on the
   * wrong calendar day.
   */
  private final ZoneId businessZoneId;

  private final IterationRepository iterationRepository;

  public TicketDueDateService(ZoneId businessZoneId, IterationRepository iterationRepository) {
    this.businessZoneId = businessZoneId;
    this.iterationRepository = iterationRepository;
  }

  /**
   * Sets the ticket's due date from its priority, but only when the ticket does not already have
   * one.
   *
   * <p>Callers should invoke this after the priority has been set on the ticket and before it is
   * saved. It is deliberately a no-op when the due date is already populated, the ticket has no
   * priority, or the priority neither matched a release nor carries an SLA offset.
   *
   * @param ticket the ticket to populate, mutated in place
   * @return {@code true} if a due date was calculated and applied
   */
  public boolean applyDueDateIfAbsent(Ticket ticket) {
    if (ticket == null || ticket.getDueDate() != null) {
      return false;
    }
    Optional<LocalDate> calculated = calculateDueDate(ticket);
    calculated.ifPresent(ticket::setDueDate);
    return calculated.isPresent();
  }

  /**
   * Calculates what the ticket's due date would be, ignoring any due date already on it.
   *
   * @param ticket the ticket to calculate for
   * @return the calculated due date, or empty if the ticket has no priority, or its priority
   *     neither matched a release nor carries an SLA offset to fall back on
   */
  public Optional<LocalDate> calculateDueDate(Ticket ticket) {
    if (ticket == null) {
      return Optional.empty();
    }
    PriorityBucket priorityBucket = ticket.getPriorityBucket();
    if (priorityBucket == null) {
      return Optional.empty();
    }

    LocalDate requestedDate = resolveRequestedDate(ticket);

    Optional<LocalDate> releaseEnd =
        switch (Objects.requireNonNullElse(priorityBucket.getDueDateRule(), DueDateRule.OFFSET)) {
          case RELEASE_END ->
              releaseCovering(requestedDate)
                  .flatMap(release -> releaseCountedOn(release, releasesAfter(priorityBucket)))
                  .map(this::endDateOf);
          case OFFSET -> Optional.empty();
        };
    return releaseEnd.isPresent() ? releaseEnd : applyOffset(requestedDate, priorityBucket);
  }

  /**
   * Finds the release whose window covers the given day, if any.
   *
   * <p>Returns empty when no release is configured with both endpoints, or when the day falls in
   * the gap between two of them — both are "the release calendar cannot answer this", which the
   * caller turns into the priority's offset.
   */
  private Optional<Iteration> releaseCovering(LocalDate day) {
    Instant dayStart = day.atStartOfDay(businessZoneId).toInstant();
    Instant dayEndExclusive = day.plusDays(1).atStartOfDay(businessZoneId).toInstant();
    return iterationRepository.findCoveringDay(dayStart, dayEndExclusive).stream().findFirst();
  }

  /**
   * Counts {@code count} releases on from the given one: 0 is the release itself, 1 the release
   * after it. Returns empty when fewer than {@code count} later releases have been set up yet,
   * which the caller turns into the priority's offset.
   */
  private Optional<Iteration> releaseCountedOn(Iteration release, int count) {
    if (count == 0) {
      return Optional.of(release);
    }
    return iterationRepository.findAfter(release.getStartDate(), release.getEndDate()).stream()
        .skip(count - 1L)
        .findFirst();
  }

  /** Read null-tolerantly, for the same reason as the unit and rounding in {@link #applyOffset}. */
  private static int releasesAfter(PriorityBucket priorityBucket) {
    return Math.max(0, Objects.requireNonNullElse(priorityBucket.getReleasesAfter(), 0));
  }

  /** The calendar day a release ships on, in the business zone. */
  private LocalDate endDateOf(Iteration release) {
    return release.getEndDate().atZone(businessZoneId).toLocalDate();
  }

  /**
   * Applies a priority's SLA offset to a date: shift by the offset, then snap.
   *
   * <p>Add then round, not the other way about — rounding first would be a different rule for the
   * day and week units. (For whole months the two coincide, because end-of-month rounding is
   * idempotent under month addition.)
   *
   * <p>{@code plusMonths} clamps rather than overflowing: 31 January plus one month is 28 February,
   * not 3 March. Under {@code END_OF_MONTH} that clamp is invisible, since the answer is the last
   * day of the target month either way; it shows through only for {@code MONTHS} with no rounding,
   * where java.time's clamping is the expected behaviour.
   *
   * <p>The unit and rounding are read null-tolerantly. Both columns are non-null and both fields
   * are defaulted, but this method is also reached from unit tests and from
   * {@code @AllArgsConstructor}, neither of which runs the entity's {@code @PrePersist}.
   *
   * @return the offset date, or empty if the priority has no offset and so opts out of due date
   *     calculation entirely
   */
  private Optional<LocalDate> applyOffset(LocalDate from, PriorityBucket priorityBucket) {
    Integer offset = priorityBucket.getSlaOffset();
    if (offset == null) {
      return Optional.empty();
    }
    SlaOffsetUnit unit =
        Objects.requireNonNullElse(priorityBucket.getSlaOffsetUnit(), SlaOffsetUnit.DAYS);
    LocalDate shifted =
        switch (unit) {
          case DAYS -> from.plusDays(offset);
          case WEEKS -> from.plusWeeks(offset);
          case MONTHS -> from.plusMonths(offset);
        };
    return Optional.of(
        priorityBucket.getSlaRounding() == SlaRounding.END_OF_MONTH
            ? shifted.with(TemporalAdjusters.lastDayOfMonth())
            : shifted);
  }

  /**
   * Resolves the date the SLA clock starts from: the earliest date any external requestor asked for
   * the work, falling back to the date the ticket was created.
   *
   * <p>Must be called with the ticket's {@code ticketExternalRequestors} collection reachable — it
   * is lazy, and {@code spring.jpa.open-in-view} is off, so the caller has to be inside a
   * transaction.
   */
  private LocalDate resolveRequestedDate(Ticket ticket) {
    return earliestDateRequested(ticket).orElseGet(() -> createdDate(ticket));
  }

  private Optional<LocalDate> earliestDateRequested(Ticket ticket) {
    Set<TicketExternalRequestor> externalRequestors = ticket.getTicketExternalRequestors();
    if (externalRequestors == null || externalRequestors.isEmpty()) {
      return Optional.empty();
    }
    return externalRequestors.stream()
        .map(TicketExternalRequestor::getDateRequested)
        .filter(Objects::nonNull)
        .min(Comparator.naturalOrder());
  }

  /**
   * A ticket that has not been persisted yet has no created date, so fall back to today — the same
   * convention {@code TicketServiceImpl.dateRequestedOrToday()} uses for a missing requested date.
   */
  private LocalDate createdDate(Ticket ticket) {
    return ticket.getCreated() == null
        ? LocalDate.now(businessZoneId)
        : ticket.getCreated().atZone(businessZoneId).toLocalDate();
  }
}
