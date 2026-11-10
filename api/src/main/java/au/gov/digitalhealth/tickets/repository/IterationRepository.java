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
package au.gov.digitalhealth.tickets.repository;

import au.gov.digitalhealth.tickets.models.Iteration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface IterationRepository extends JpaRepository<Iteration, Long> {

  Optional<Iteration> findByName(String title);

  /**
   * Finds the releases whose window covers a single calendar day, used to answer "which release was
   * this request made in?" (issue #1949).
   *
   * <p>The day is passed as the half-open instant range it spans in the business timezone, rather
   * than as a date, because {@code Iteration.startDate} and {@code endDate} are instants. Comparing
   * a date against them any other way would put a request made late on the last day of a release
   * into the next one.
   *
   * <p>A release missing either endpoint is not a configured release and is skipped, so the caller
   * falls back to the priority's own offset rather than reading a half-filled window as a match.
   *
   * <p>Ordered soonest-ending first. Release windows are not meant to overlap and nothing in the
   * schema stops them; when they do, the earliest end date is both the safest answer for a deadline
   * and a stable one, so the same ticket does not change due date between calls.
   *
   * @param dayStart the first instant of the day, in the business timezone
   * @param dayEndExclusive the first instant of the following day, in the business timezone
   * @return the covering releases, soonest-ending first
   */
  @Query(
      "SELECT i FROM Iteration i "
          + "WHERE i.startDate IS NOT NULL AND i.endDate IS NOT NULL "
          + "AND i.startDate < :dayEndExclusive AND i.endDate >= :dayStart "
          + "ORDER BY i.endDate ASC, i.name ASC")
  List<Iteration> findCoveringDay(
      @Param("dayStart") Instant dayStart, @Param("dayEndExclusive") Instant dayEndExclusive);

  /**
   * Finds the releases that come after a given one, used to answer "which release is N releases
   * after the one this request was made in?" (issue #1949).
   *
   * <p>A later release is one that both starts and ends after the given release. Requiring both
   * keeps an overlapping or nested window from counting as "next", and does not depend on whether
   * one release's end and the next one's start share an instant.
   *
   * <p>Ordered soonest-ending first, so the first result is the release that follows, the second
   * the one after that, and so on. A release missing either endpoint is skipped, as in {@link
   * #findCoveringDay}.
   *
   * @param startDate the start date of the release the request was made in
   * @param endDate the end date of the release the request was made in
   * @return the later releases, soonest-ending first
   */
  @Query(
      "SELECT i FROM Iteration i "
          + "WHERE i.startDate IS NOT NULL AND i.endDate IS NOT NULL "
          + "AND i.startDate > :startDate AND i.endDate > :endDate "
          + "ORDER BY i.endDate ASC, i.name ASC")
  List<Iteration> findAfter(
      @Param("startDate") Instant startDate, @Param("endDate") Instant endDate);
}
