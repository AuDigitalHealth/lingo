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

import au.gov.digitalhealth.tickets.helper.SearchCondition;
import au.gov.digitalhealth.tickets.helper.TicketPredicateBuilder;
import au.gov.digitalhealth.tickets.models.QTicket;
import au.gov.digitalhealth.tickets.models.Ticket;
import com.querydsl.core.types.Predicate;
import com.querydsl.core.types.dsl.PathBuilder;
import com.querydsl.jpa.impl.JPAQuery;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

public class TicketRepositoryCustomImpl implements TicketRepositoryCustom {

  @PersistenceContext private EntityManager entityManager;

  @Override
  public Page<Long> findAllIds(
      Predicate predicate, Pageable pageable, Sort sort, List<SearchCondition> searchConditions) {
    JPAQuery<Long> query = buildQuery(predicate, sort, searchConditions);
    query.offset(pageable.getOffset()).limit(pageable.getPageSize());
    List<Long> ids = query.fetch();
    long total = query.fetchCount();
    return new PageImpl<>(ids, pageable, total);
  }

  @Override
  public List<Long> findAllIdsByPredicate(
      Predicate predicate, Sort sort, List<SearchCondition> searchConditions) {
    return buildQuery(predicate, sort, searchConditions).fetch();
  }

  private JPAQuery<Long> buildQuery(
      Predicate predicate, Sort sort, List<SearchCondition> searchConditions) {
    JPAQuery<Long> query = new JPAQuery<>(entityManager);
    query.select(QTicket.ticket.id).from(QTicket.ticket).where(predicate);

    Set<String> joined = new HashSet<>();
    addLeftJoins(searchConditions, query, joined);

    if (sort != null && sort.isSorted()) {
      sort.forEach(
          order -> {
            PathBuilder<Ticket> pathBuilder = new PathBuilder<>(Ticket.class, "ticket");
            addEntityPath(order.getProperty(), query, joined);
            if (order.isAscending()) {
              query.orderBy(pathBuilder.getString(order.getProperty()).asc().nullsLast());
            } else {
              query.orderBy(pathBuilder.getString(order.getProperty()).desc().nullsFirst());
            }
          });
    }

    return query;
  }

  /**
   * Left joins the single-valued association a search or sort path goes through, once. Without it
   * the path is an inner join, which drops every ticket where the association is empty - even from
   * a search that asks for those tickets, or ORs the condition with another filter group.
   */
  private void addEntityPath(String path, JPAQuery<Long> query, Set<String> joined) {
    String lowercasePath = path.toLowerCase();
    if (TicketPredicateBuilder.ITERATION_PATH.equals(lowercasePath) && joined.add("iteration")) {
      query.leftJoin(QTicket.ticket.iteration);
    }
    if (TicketPredicateBuilder.PRIORITY_PATH.equals(lowercasePath)
        && joined.add("priorityBucket")) {
      query.leftJoin(QTicket.ticket.priorityBucket);
    }
    if (TicketPredicateBuilder.STATE_PATH.equals(lowercasePath) && joined.add("state")) {
      query.leftJoin(QTicket.ticket.state);
    }
    if ((TicketPredicateBuilder.SCHEDULE_PATH.equals(lowercasePath)
            || TicketPredicateBuilder.SCHEDULE_ORDER_PATH.equals(lowercasePath))
        && joined.add("schedule")) {
      query.leftJoin(QTicket.ticket.schedule);
    }
    if ((TicketPredicateBuilder.TASK_PATH.equals(lowercasePath)
            || TicketPredicateBuilder.TASK_ID_PATH.equals(lowercasePath))
        && joined.add("taskAssociation")) {
      query.leftJoin(QTicket.ticket.taskAssociation);
    }
  }

  private void addLeftJoins(
      List<SearchCondition> searchConditions, JPAQuery<Long> query, Set<String> joined) {
    if (searchConditions == null) return;

    searchConditions.forEach(
        searchCondition -> addEntityPath(searchCondition.getKey(), query, joined));
  }
}
