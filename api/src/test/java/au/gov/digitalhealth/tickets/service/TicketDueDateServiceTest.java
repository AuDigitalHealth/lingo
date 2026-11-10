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

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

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
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/** Unit tests for the due date calculation agreed on issue #1949. */
class TicketDueDateServiceTest {

  private static final ZoneId BRISBANE_ZONE = ZoneId.of("Australia/Brisbane");

  private static final LocalDate REQUESTED = LocalDate.of(2026, 1, 15);

  /**
   * No release covers anything unless a test says otherwise, so the offset rules below are read
   * without a release calendar getting in the way.
   */
  private final IterationRepository iterationRepository = mock(IterationRepository.class);

  private final TicketDueDateService service =
      new TicketDueDateService(BRISBANE_ZONE, iterationRepository);

  // ---------------------------------------------------------------------------
  // The SLA table
  // ---------------------------------------------------------------------------

  static Stream<Arguments> slaTable() {
    return Stream.of(
        Arguments.of("1", 30, LocalDate.of(2026, 2, 14)),
        Arguments.of("2", 60, LocalDate.of(2026, 3, 16)),
        Arguments.of("3", 180, LocalDate.of(2026, 7, 14)),
        // 360 days, not 365, as specified on the issue.
        Arguments.of("4", 360, LocalDate.of(2027, 1, 10)));
  }

  @ParameterizedTest(name = "priority {0} is requested date + {1} days")
  @MethodSource("slaTable")
  void appliesTheSlaOffsetForEachPriority(String name, int slaOffset, LocalDate expected) {
    Ticket ticket = ticketWithPriority(name, slaOffset, REQUESTED);

    assertThat(service.applyDueDateIfAbsent(ticket)).isTrue();
    assertThat(ticket.getDueDate()).isEqualTo(expected);
  }

  // ---------------------------------------------------------------------------
  // Which requested date drives the calculation (Q1)
  // ---------------------------------------------------------------------------

  @Test
  void usesTheEarliestRequestedDateWhenSeveralRequestorsAreAttached() {
    Ticket ticket =
        ticketWithPriority(
            "1",
            30,
            LocalDate.of(2026, 3, 1),
            LocalDate.of(2026, 1, 15),
            LocalDate.of(2026, 2, 20));

    service.applyDueDateIfAbsent(ticket);

    // Earliest is 2026-01-15, so 2026-02-14 — not a date derived from either later requestor.
    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 2, 14));
  }

  @Test
  void ignoresRequestorsWithNoRequestedDate() {
    Ticket ticket = ticketWithPriority("1", 30, null, REQUESTED, null);

    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 2, 14));
  }

  // ---------------------------------------------------------------------------
  // Falling back to the created date (Q2)
  // ---------------------------------------------------------------------------

  @Test
  void fallsBackToTheCreatedDateWhenThereAreNoExternalRequestors() {
    Ticket ticket = ticketWithPriority("2", 60);
    ticket.setCreated(instantOn(LocalDate.of(2026, 1, 15)));

    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 3, 16));
  }

  @Test
  void fallsBackToTheCreatedDateWhenNoRequestorCarriesADate() {
    Ticket ticket = ticketWithPriority("2", 60, null, null);
    ticket.setCreated(instantOn(LocalDate.of(2026, 1, 15)));

    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 3, 16));
  }

  @Test
  void fallsBackToTodayForATicketThatHasNotBeenPersistedYet() {
    Ticket ticket = ticketWithPriority("1", 30);
    ticket.setCreated(null);

    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.now(BRISBANE_ZONE).plusDays(30));
  }

  /**
   * The created-date fallback collapses an instant to a calendar day, so the configured zone
   * decides when the SLA clock starts. 23:30 UTC on the 15th is already the 16th in Brisbane but
   * still the 15th in Dublin — a day's difference in the resulting due date, which is why this is
   * configured rather than hardcoded.
   */
  @Test
  void startsTheSlaClockOnTheCalendarDayOfTheConfiguredZone() {
    Instant lateEveningUtc = Instant.parse("2026-01-15T23:30:00Z");

    Ticket brisbaneTicket = ticketWithPriority("1", 30);
    brisbaneTicket.setCreated(lateEveningUtc);
    service.applyDueDateIfAbsent(brisbaneTicket);

    Ticket dublinTicket = ticketWithPriority("1", 30);
    dublinTicket.setCreated(lateEveningUtc);
    new TicketDueDateService(ZoneId.of("Europe/Dublin"), iterationRepository)
        .applyDueDateIfAbsent(dublinTicket);

    assertThat(brisbaneTicket.getDueDate()).isEqualTo(LocalDate.of(2026, 1, 16).plusDays(30));
    assertThat(dublinTicket.getDueDate()).isEqualTo(LocalDate.of(2026, 1, 15).plusDays(30));
  }

  // ---------------------------------------------------------------------------
  // Never overwrite an existing due date (Q3)
  // ---------------------------------------------------------------------------

  @Test
  void leavesAnExistingDueDateAlone() {
    Ticket ticket = ticketWithPriority("1", 30, REQUESTED);
    LocalDate manuallySet = LocalDate.of(2026, 12, 25);
    ticket.setDueDate(manuallySet);

    assertThat(service.applyDueDateIfAbsent(ticket)).isFalse();
    assertThat(ticket.getDueDate()).isEqualTo(manuallySet);
  }

  @Test
  void calculateDueDateStillReportsTheDerivedDateWhenOneIsAlreadySet() {
    Ticket ticket = ticketWithPriority("1", 30, REQUESTED);
    ticket.setDueDate(LocalDate.of(2026, 12, 25));

    // calculateDueDate is the pure calculation; only applyDueDateIfAbsent honours the blank rule.
    assertThat(service.calculateDueDate(ticket)).contains(LocalDate.of(2026, 2, 14));
  }

  // ---------------------------------------------------------------------------
  // Opting out
  // ---------------------------------------------------------------------------

  @Test
  void doesNothingWhenTheTicketHasNoPriority() {
    Ticket ticket = new Ticket();
    ticket.setCreated(instantOn(REQUESTED));

    assertThat(service.applyDueDateIfAbsent(ticket)).isFalse();
    assertThat(ticket.getDueDate()).isNull();
  }

  @Test
  void doesNothingWhenThePriorityHasNoSlaOffsetConfigured() {
    Ticket ticket = ticketWithPriority("unconfigured", null, REQUESTED);

    assertThat(service.applyDueDateIfAbsent(ticket)).isFalse();
    assertThat(ticket.getDueDate()).isNull();
  }

  @Test
  void toleratesANullTicket() {
    assertThat(service.applyDueDateIfAbsent(null)).isFalse();
    assertThat(service.calculateDueDate(null)).isEmpty();
  }

  // ---------------------------------------------------------------------------
  // Offset units and rounding
  // ---------------------------------------------------------------------------

  static Stream<Arguments> offsetTable() {
    return Stream.of(
        Arguments.of(3, SlaOffsetUnit.DAYS, SlaRounding.NONE, LocalDate.of(2026, 1, 18)),
        Arguments.of(2, SlaOffsetUnit.WEEKS, SlaRounding.NONE, LocalDate.of(2026, 1, 29)),
        Arguments.of(1, SlaOffsetUnit.MONTHS, SlaRounding.NONE, LocalDate.of(2026, 2, 15)),
        // "The end of next month" — the rule priority 1 falls back to.
        Arguments.of(1, SlaOffsetUnit.MONTHS, SlaRounding.END_OF_MONTH, LocalDate.of(2026, 2, 28)),
        // Zero months rounded to the end of the month is "the end of the requesting month".
        Arguments.of(0, SlaOffsetUnit.MONTHS, SlaRounding.END_OF_MONTH, LocalDate.of(2026, 1, 31)),
        // Rounding is applied after the shift, so a day offset that crosses a month boundary
        // lands at the end of the month it landed in, not the month it started in.
        Arguments.of(20, SlaOffsetUnit.DAYS, SlaRounding.END_OF_MONTH, LocalDate.of(2026, 2, 28)));
  }

  @ParameterizedTest(name = "{0} {1} rounded {2} is {3}")
  @MethodSource("offsetTable")
  void appliesTheOffsetInItsUnitThenRounds(
      int offset, SlaOffsetUnit unit, SlaRounding rounding, LocalDate expected) {
    Ticket ticket = ticketWithPriority(offsetPriority(offset, unit, rounding), REQUESTED);

    assertThat(service.applyDueDateIfAbsent(ticket)).isTrue();
    assertThat(ticket.getDueDate()).isEqualTo(expected);
  }

  /**
   * {@code plusMonths} clamps rather than overflowing, so 31 January plus one month is 28 February.
   * Under END_OF_MONTH the clamp is invisible — the answer is the last day of February either way —
   * so it is worth pinning that the two rules agree here and only here.
   */
  @Test
  void clampsRatherThanOverflowingWhenTheTargetMonthIsShorter() {
    LocalDate endOfJanuary = LocalDate.of(2026, 1, 31);

    Ticket unrounded =
        ticketWithPriority(offsetPriority(1, SlaOffsetUnit.MONTHS, SlaRounding.NONE), endOfJanuary);
    Ticket rounded =
        ticketWithPriority(
            offsetPriority(1, SlaOffsetUnit.MONTHS, SlaRounding.END_OF_MONTH), endOfJanuary);

    service.applyDueDateIfAbsent(unrounded);
    service.applyDueDateIfAbsent(rounded);

    assertThat(unrounded.getDueDate()).isEqualTo(LocalDate.of(2026, 2, 28));
    assertThat(rounded.getDueDate()).isEqualTo(LocalDate.of(2026, 2, 28));
  }

  // ---------------------------------------------------------------------------
  // The release calendar rule
  // ---------------------------------------------------------------------------

  @Test
  void aRequestInsideAReleaseWindowIsDueWhenThatReleaseShips() {
    givenReleaseEnding(LocalDate.of(2026, 1, 23));

    Ticket ticket = ticketWithPriority(releasePriority(), REQUESTED);

    assertThat(service.applyDueDateIfAbsent(ticket)).isTrue();
    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 1, 23));
  }

  /**
   * The window is looked up for the calendar day the request was made on, expressed as the
   * half-open instant range that day spans in the business zone. Getting this wrong by a few hours
   * puts a request made late on a release's last day into the following release.
   */
  @Test
  void looksTheReleaseUpForTheRequestedDayInTheBusinessZone() {
    givenReleaseEnding(LocalDate.of(2026, 1, 23));

    service.applyDueDateIfAbsent(ticketWithPriority(releasePriority(), REQUESTED));

    verify(iterationRepository)
        .findCoveringDay(
            Instant.parse("2026-01-14T14:00:00Z"), Instant.parse("2026-01-15T14:00:00Z"));
  }

  @Test
  void aRequestOutsideEveryReleaseWindowFallsBackToTheOffset() {
    when(iterationRepository.findCoveringDay(any(), any())).thenReturn(List.of());

    Ticket ticket = ticketWithPriority(releasePriority(), REQUESTED);

    assertThat(service.applyDueDateIfAbsent(ticket)).isTrue();
    // The end of next month, which is what priority 1 falls back to.
    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 2, 28));
  }

  /**
   * A deployment that has not filled in its release dates is the ordinary starting state, not an
   * error. It must leave every ticket on the priority's own offset rather than with no due date.
   */
  @Test
  void anUnconfiguredReleaseCalendarLeavesTheOffsetInCharge() {
    when(iterationRepository.findCoveringDay(any(), any())).thenReturn(List.of());

    Ticket ticket = ticketWithPriority(releasePriority(), REQUESTED);
    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 2, 28));
  }

  @Test
  void aReleaseBoundPriorityWithNoFallbackOffsetDerivesNothingOutsideAWindow() {
    when(iterationRepository.findCoveringDay(any(), any())).thenReturn(List.of());

    PriorityBucket noFallback =
        PriorityBucket.builder().name("release only").dueDateRule(DueDateRule.RELEASE_END).build();

    Ticket ticket = ticketWithPriority(noFallback, REQUESTED);

    assertThat(service.applyDueDateIfAbsent(ticket)).isFalse();
    assertThat(ticket.getDueDate()).isNull();
  }

  @Test
  void anOffsetPriorityNeverConsultsTheReleaseCalendar() {
    Ticket ticket =
        ticketWithPriority(
            offsetPriority(1, SlaOffsetUnit.MONTHS, SlaRounding.END_OF_MONTH), REQUESTED);

    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 2, 28));
    verify(iterationRepository, never()).findCoveringDay(any(), any());
  }

  /**
   * Release windows are not meant to overlap and nothing in the schema stops them. The repository
   * orders soonest-ending first; the service takes that first result rather than picking among
   * them, so the answer is both the earliest deadline and a stable one.
   */
  @Test
  void takesTheFirstReleaseTheRepositoryOrdered() {
    Iteration soonest = releaseEnding(LocalDate.of(2026, 1, 23));
    Iteration later = releaseEnding(LocalDate.of(2026, 3, 27));
    when(iterationRepository.findCoveringDay(any(), any())).thenReturn(List.of(soonest, later));

    Ticket ticket = ticketWithPriority(releasePriority(), REQUESTED);
    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 1, 23));
  }

  /**
   * The release rule keys off the requested date, not today's, so a ticket triaged long after the
   * request still gets the release the request was made in.
   */
  @Test
  void usesTheRequestedDateNotTodayToFindTheRelease() {
    givenReleaseEnding(LocalDate.of(2026, 1, 23));

    Ticket ticket = ticketWithPriority(releasePriority(), REQUESTED);
    ticket.setCreated(instantOn(LocalDate.of(2026, 6, 1)));

    service.applyDueDateIfAbsent(ticket);

    verify(iterationRepository)
        .findCoveringDay(
            Instant.parse("2026-01-14T14:00:00Z"), Instant.parse("2026-01-15T14:00:00Z"));
    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 1, 23));
  }

  @Test
  void aReleaseEndDateIsCollapsedToACalendarDayInTheBusinessZone() {
    // 23:30 UTC on the 22nd is already the 23rd in Brisbane. The release ships on the day its end
    // date falls on locally, so the due date must follow the configured zone here too.
    Iteration release = new Iteration();
    release.setEndDate(Instant.parse("2026-01-22T23:30:00Z"));
    when(iterationRepository.findCoveringDay(any(), any())).thenReturn(List.of(release));

    Ticket ticket = ticketWithPriority(releasePriority(), REQUESTED);
    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 1, 23));
  }

  @Test
  void doesNotOverwriteAnExistingDueDateWithAReleaseEnd() {
    givenReleaseEnding(LocalDate.of(2026, 1, 23));

    Ticket ticket = ticketWithPriority(releasePriority(), REQUESTED);
    ticket.setDueDate(LocalDate.of(2026, 12, 25));

    assertThat(service.applyDueDateIfAbsent(ticket)).isFalse();
    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 12, 25));
  }

  // ---------------------------------------------------------------------------
  // Counting releases on from the request's release
  // ---------------------------------------------------------------------------

  private static final Iteration NOVEMBER =
      release(LocalDate.of(2026, 10, 19), LocalDate.of(2026, 11, 17));

  private static final Iteration DECEMBER =
      release(LocalDate.of(2026, 11, 18), LocalDate.of(2026, 12, 17));

  private static final Iteration JANUARY =
      release(LocalDate.of(2026, 12, 18), LocalDate.of(2027, 1, 17));

  /** The cases from testing on issue #1949, with the November and December 2026 releases. */
  @ParameterizedTest(name = "a priority 2 request on {0} is due {1}")
  @MethodSource("nextReleaseCases")
  void aRequestInsideAReleaseWindowIsDueWhenTheFollowingReleaseShips(
      LocalDate requested, LocalDate expected) {
    when(iterationRepository.findCoveringDay(any(), any())).thenReturn(List.of(NOVEMBER));
    when(iterationRepository.findAfter(any(), any())).thenReturn(List.of(DECEMBER));

    Ticket ticket = ticketWithPriority(nextReleasePriority(), requested);

    assertThat(service.applyDueDateIfAbsent(ticket)).isTrue();
    assertThat(ticket.getDueDate()).isEqualTo(expected);
  }

  static Stream<Arguments> nextReleaseCases() {
    return Stream.of(
        Arguments.of(LocalDate.of(2026, 10, 30), LocalDate.of(2026, 12, 17)),
        Arguments.of(LocalDate.of(2026, 11, 1), LocalDate.of(2026, 12, 17)));
  }

  @Test
  void looksForTheReleaseAfterTheOneTheRequestWasMadeIn() {
    when(iterationRepository.findCoveringDay(any(), any())).thenReturn(List.of(NOVEMBER));
    when(iterationRepository.findAfter(any(), any())).thenReturn(List.of(DECEMBER));

    service.applyDueDateIfAbsent(
        ticketWithPriority(nextReleasePriority(), LocalDate.of(2026, 10, 30)));

    verify(iterationRepository).findAfter(NOVEMBER.getStartDate(), NOVEMBER.getEndDate());
  }

  @Test
  void aNextReleaseRequestOutsideEveryReleaseWindowFallsBackToTheOffset() {
    when(iterationRepository.findCoveringDay(any(), any())).thenReturn(List.of());

    Ticket ticket = ticketWithPriority(nextReleasePriority(), LocalDate.of(2026, 10, 30));
    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 12, 29));
    verify(iterationRepository, never()).findAfter(any(), any());
  }

  @Test
  void aRequestInTheLastReleaseSetUpFallsBackToTheOffset() {
    when(iterationRepository.findCoveringDay(any(), any())).thenReturn(List.of(DECEMBER));
    when(iterationRepository.findAfter(any(), any())).thenReturn(List.of());

    Ticket ticket = ticketWithPriority(nextReleasePriority(), LocalDate.of(2026, 12, 1));
    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2027, 1, 30));
  }

  @Test
  void twoReleasesAfterIsDueWhenTheReleaseAfterTheFollowingOneShips() {
    when(iterationRepository.findCoveringDay(any(), any())).thenReturn(List.of(NOVEMBER));
    when(iterationRepository.findAfter(any(), any())).thenReturn(List.of(DECEMBER, JANUARY));

    Ticket ticket = ticketWithPriority(releasesAfterPriority(2, 60), LocalDate.of(2026, 10, 30));
    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2027, 1, 17));
  }

  @Test
  void countingPastTheLastReleaseSetUpFallsBackToTheOffset() {
    when(iterationRepository.findCoveringDay(any(), any())).thenReturn(List.of(NOVEMBER));
    when(iterationRepository.findAfter(any(), any())).thenReturn(List.of(DECEMBER));

    Ticket ticket = ticketWithPriority(releasesAfterPriority(2, 60), LocalDate.of(2026, 10, 30));
    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 12, 29));
  }

  @Test
  void zeroReleasesAfterNeverLooksForALaterRelease() {
    when(iterationRepository.findCoveringDay(any(), any())).thenReturn(List.of(NOVEMBER));

    Ticket ticket = ticketWithPriority(releasePriority(), LocalDate.of(2026, 10, 30));
    service.applyDueDateIfAbsent(ticket);

    assertThat(ticket.getDueDate()).isEqualTo(LocalDate.of(2026, 11, 17));
    verify(iterationRepository, never()).findAfter(any(), any());
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private Ticket ticketWithPriority(String name, Integer slaOffset, LocalDate... requestedDates) {
    return ticketWithPriority(
        PriorityBucket.builder().name(name).slaOffset(slaOffset).build(), requestedDates);
  }

  private Ticket ticketWithPriority(PriorityBucket priorityBucket, LocalDate... requestedDates) {
    Ticket ticket = new Ticket();
    ticket.setCreated(instantOn(LocalDate.of(2020, 1, 1)));
    ticket.setPriorityBucket(priorityBucket);
    ticket.setTicketExternalRequestors(
        new HashSet<>(
            Arrays.stream(requestedDates)
                .map(date -> TicketExternalRequestor.builder().dateRequested(date).build())
                .toList()));
    return ticket;
  }

  private Instant instantOn(LocalDate date) {
    return date.atStartOfDay(BRISBANE_ZONE).toInstant();
  }

  private PriorityBucket offsetPriority(int offset, SlaOffsetUnit unit, SlaRounding rounding) {
    return PriorityBucket.builder()
        .name("offset")
        .dueDateRule(DueDateRule.OFFSET)
        .slaOffset(offset)
        .slaOffsetUnit(unit)
        .slaRounding(rounding)
        .build();
  }

  /**
   * Priority 1 as V1_43 and V1_46 seed it: the release the request landed in, falling back to the
   * end of next month.
   */
  private PriorityBucket releasePriority() {
    return PriorityBucket.builder()
        .name("1")
        .dueDateRule(DueDateRule.RELEASE_END)
        .releasesAfter(0)
        .slaOffset(1)
        .slaOffsetUnit(SlaOffsetUnit.MONTHS)
        .slaRounding(SlaRounding.END_OF_MONTH)
        .build();
  }

  /** Priority 2 as V1_46 seeds it: the release after, falling back to 60 days. */
  private PriorityBucket nextReleasePriority() {
    return releasesAfterPriority(1, 60);
  }

  private PriorityBucket releasesAfterPriority(int releasesAfter, int fallbackDays) {
    return PriorityBucket.builder()
        .name("releases after " + releasesAfter)
        .dueDateRule(DueDateRule.RELEASE_END)
        .releasesAfter(releasesAfter)
        .slaOffset(fallbackDays)
        .slaOffsetUnit(SlaOffsetUnit.DAYS)
        .slaRounding(SlaRounding.NONE)
        .build();
  }

  private static Iteration release(LocalDate startDate, LocalDate endDate) {
    Iteration release = new Iteration();
    release.setStartDate(startDate.atStartOfDay(BRISBANE_ZONE).toInstant());
    release.setEndDate(endDate.atStartOfDay(BRISBANE_ZONE).toInstant());
    return release;
  }

  private void givenReleaseEnding(LocalDate endDate) {
    when(iterationRepository.findCoveringDay(any(), any()))
        .thenReturn(List.of(releaseEnding(endDate)));
  }

  private Iteration releaseEnding(LocalDate endDate) {
    Iteration release = new Iteration();
    release.setEndDate(instantOn(endDate));
    return release;
  }
}
