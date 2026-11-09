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
package au.gov.digitalhealth.tickets.helper;

import au.gov.digitalhealth.lingo.exception.InvalidSearchProblem;
import au.gov.digitalhealth.tickets.models.QTicket;
import au.gov.digitalhealth.tickets.models.QTicketAssociation;
import com.querydsl.core.BooleanBuilder;
import com.querydsl.core.types.ExpressionUtils;
import com.querydsl.core.types.Predicate;
import com.querydsl.core.types.dsl.BooleanExpression;
import com.querydsl.core.types.dsl.DatePath;
import com.querydsl.core.types.dsl.DateTimePath;
import com.querydsl.core.types.dsl.SimpleExpression;
import com.querydsl.core.types.dsl.StringPath;
import com.querydsl.jpa.JPAExpressions;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;

public class TicketPredicateBuilder {
  public static final String TICKET_NUMBER_PATH = "ticketnumber";

  public static final String TITLE_PATH = "title";

  public static final String ASSIGNEE_PATH = "assignee";

  public static final String CREATED_PATH = "created";

  public static final String DESCRIPTION_PATH = "description";

  public static final String COMMENTS_PATH = "comments.text";

  public static final String PRIORITY_PATH = "prioritybucket.name";

  public static final String LABELS_PATH = "labels.name";
  public static final String EXTERNAL_REQUESTORS_PATH = "externalrequestors.name";

  public static final String STATE_PATH = "state.label";

  public static final String SCHEDULE_PATH = "schedule.name";

  public static final String SCHEDULE_ORDER_PATH = "schedule.grouping";

  public static final String ITERATION_PATH = "iteration.name";

  public static final String AF_PATH = "additionalfieldvalues.valueOf";

  public static final String TASK_PATH = "taskassociation";

  public static final String TASK_ID_PATH = "taskassociation.taskid";

  public static final String TICKET_ASSOCIATION = "ticketassociation";

  public static final String DUE_DATE_PATH = "duedate";

  /** More OR groups than anyone builds by hand; a cap keeps a crafted request from being costly. */
  public static final int MAX_FILTER_GROUPS = 10;

  /**
   * The fields a text search looks in. Conditions on these fields marked "or" are one text search -
   * the quick search as filters saved before {@link SearchConditionBody#getQuickSearch()} existed
   * store it, and the ticket autocomplete still sends it - so they are ORed with each other and the
   * result ANDed with everything else. Column filters on the same fields are marked "and".
   */
  private static final Set<String> TEXT_SEARCH_PATHS =
      Set.of(TICKET_NUMBER_PATH, TITLE_PATH, COMMENTS_PATH);

  private TicketPredicateBuilder() {} // SonarLint

  public static BooleanBuilder buildPredicate(String search, ZoneId zoneId) {

    List<SearchCondition> searchConditions = SearchConditionFactory.parseSearchConditions(search);

    return buildPredicateFromSearchConditions(searchConditions, zoneId);
  }

  /**
   * The predicate for a whole search: the quick search, ANDed with any one of the filter groups.
   *
   * @param zoneId the zone whose calendar days date searches are resolved against - a search for
   *     "created on the 4th" means the 4th where the people searching live, not where the server is
   */
  public static BooleanBuilder buildPredicate(SearchConditionBody body, ZoneId zoneId) {
    BooleanBuilder predicate = new BooleanBuilder();
    if (body == null) return predicate;

    predicate.and(quickSearchExpression(body.getQuickSearch()));

    List<Predicate> groups = new ArrayList<>();
    for (List<SearchCondition> group : body.groups()) {
      Predicate groupExpression = groupExpression(group, zoneId);
      if (groupExpression != null) {
        groups.add(groupExpression);
      }
    }
    if (groups.size() > MAX_FILTER_GROUPS) {
      throw new InvalidSearchProblem(
          "A search can have at most " + MAX_FILTER_GROUPS + " filter groups");
    }
    predicate.and(ExpressionUtils.anyOf(groups));

    return predicate;
  }

  /**
   * The predicate for a single filter group.
   *
   * @param zoneId the zone whose calendar days date searches are resolved against - a search for
   *     "created on the 4th" means the 4th where the people searching live, not where the server is
   */
  public static BooleanBuilder buildPredicateFromSearchConditions(
      List<SearchCondition> searchConditions, ZoneId zoneId) {
    BooleanBuilder predicate = new BooleanBuilder();
    if (searchConditions == null) return predicate;
    return predicate.and(groupExpression(searchConditions, zoneId));
  }

  /** Every condition in a group must match, with the group's text search counted as one. */
  private static Predicate groupExpression(List<SearchCondition> conditions, ZoneId zoneId) {
    if (conditions == null) return null;

    BooleanBuilder textSearch = new BooleanBuilder();
    List<BooleanExpression> others = new ArrayList<>();
    for (SearchCondition condition : conditions) {
      BooleanExpression expression = conditionExpression(condition, zoneId);
      if (expression == null) continue;
      if (isTextSearchCondition(condition)) {
        textSearch.or(expression);
      } else {
        others.add(expression);
      }
    }

    BooleanBuilder group = new BooleanBuilder(textSearch.getValue());
    others.forEach(group::and);
    return group.getValue();
  }

  private static boolean isTextSearchCondition(SearchCondition condition) {
    return TEXT_SEARCH_PATHS.contains(condition.getKey().toLowerCase())
        && "or".equalsIgnoreCase(condition.getCondition());
  }

  private static BooleanExpression quickSearchExpression(String quickSearch) {
    if (quickSearch == null || quickSearch.isBlank()) return null;
    return QTicket.ticket
        .ticketNumber
        .containsIgnoreCase(quickSearch)
        .or(QTicket.ticket.title.containsIgnoreCase(quickSearch))
        .or(QTicket.ticket.comments.any().text.containsIgnoreCase(quickSearch));
  }

  private static BooleanExpression conditionExpression(
      SearchCondition searchCondition, ZoneId zoneId) {
    String field = searchCondition.getKey().toLowerCase();
    String operation = searchCondition.getOperation();
    String value = searchCondition.getValue();

    if (CREATED_PATH.equals(field)) {
      return createdExpression(operation, value, zoneId);
    }
    if (DUE_DATE_PATH.equals(field)) {
      return dueDateExpression(operation, value, zoneId);
    }
    if (LABELS_PATH.equals(field)) {
      return collectionExpression(
          searchCondition,
          labelName -> QTicket.ticket.labels.any().name.eq(labelName),
          QTicket.ticket.labels.isEmpty());
    }
    if (EXTERNAL_REQUESTORS_PATH.equals(field)) {
      return collectionExpression(
          searchCondition,
          name -> QTicket.ticket.ticketExternalRequestors.any().externalRequestor.name.eq(name),
          QTicket.ticket.ticketExternalRequestors.isEmpty());
    }
    if (TASK_PATH.equals(field)) {
      // only ever asked as "has no task" (=) or "has a task" (!=)
      return SearchConditionUtils.NOT_EQUALS.equals(operation)
          ? QTicket.ticket.taskAssociation.isNotNull()
          : QTicket.ticket.taskAssociation.isNull();
    }
    if (TICKET_ASSOCIATION.equals(field)) {
      return notAssociatedExpression(Long.valueOf(value));
    }

    StringPath path = stringPath(field);
    if (path == null) return null;

    List<String> valueIn = searchCondition.getValueIn();
    List<String> valueInWithNull = searchCondition.getValueIn();
    BooleanExpression nullExpression = null;
    if (valueInContainsNull(valueIn)
        || (operation.equals(SearchConditionUtils.NOT_EQUALS) && !valueInContainsNull(valueIn))) {
      nullExpression = createNullExpressions(field);
      valueIn = removeNullValueIn(valueIn);
    }

    if (operation.equals(SearchConditionUtils.NOT_EQUALS)) {
      return createNePath(path, nullExpression, value, valueIn, valueInWithNull, searchCondition);
    }
    return createPath(path, nullExpression, value, valueIn);
  }

  private static StringPath stringPath(String field) {
    return switch (field) {
      case TICKET_NUMBER_PATH -> QTicket.ticket.ticketNumber;
      case TITLE_PATH -> QTicket.ticket.title;
      case ASSIGNEE_PATH -> QTicket.ticket.assignee;
      case DESCRIPTION_PATH -> QTicket.ticket.description;
      case COMMENTS_PATH -> QTicket.ticket.comments.any().text;
      case ITERATION_PATH -> QTicket.ticket.iteration.name;
      case PRIORITY_PATH -> QTicket.ticket.priorityBucket.name;
      case STATE_PATH -> QTicket.ticket.state.label;
      case SCHEDULE_PATH -> QTicket.ticket.schedule.name;
      case AF_PATH -> QTicket.ticket.additionalFieldValues.any().valueOf;
      case TASK_ID_PATH -> QTicket.ticket.taskAssociation.taskId;
      default -> null;
    };
  }

  private static BooleanExpression createdExpression(
      String operation, String value, ZoneId zoneId) {
    DateTimePath<Instant> datePath = QTicket.ticket.created;
    if (SearchConditionUtils.isBlankOperation(operation)) {
      return blankExpression(datePath, operation);
    }
    String[] dates = InstantUtils.splitDates(value);
    Instant startOfRange = InstantUtils.convert(dates[0], zoneId);
    if (startOfRange == null) {
      throw new InvalidSearchProblem("Incorrectly formatted date");
    }
    Instant endOfRange = null;
    if (dates.length == 2 && dates[1] != null) {
      endOfRange = InstantUtils.convert(dates[1], zoneId);
    } else {
      endOfRange = startOfRange.plus(Duration.ofDays(1).minusMillis(1));
    }
    BooleanExpression between = datePath.between(startOfRange, endOfRange);
    return switch (operation) {
      case SearchConditionUtils.NOT_EQUALS -> between.not();
      case SearchConditionUtils.LESS_THAN -> datePath.before(startOfRange);
      case SearchConditionUtils.GREATER_THAN -> datePath.after(endOfRange);
      default -> between;
    };
  }

  private static BooleanExpression dueDateExpression(
      String operation, String value, ZoneId zoneId) {
    DatePath<LocalDate> dueDatePath = QTicket.ticket.dueDate;
    if (SearchConditionUtils.isBlankOperation(operation)) {
      return blankExpression(dueDatePath, operation);
    }
    String[] dates = InstantUtils.splitDates(value);
    Instant startInstant = InstantUtils.convert(dates[0], zoneId);
    if (startInstant == null) {
      throw new InvalidSearchProblem("Incorrectly formatted date");
    }
    LocalDate startDate = startInstant.atZone(zoneId).toLocalDate();
    LocalDate endDate;
    if (dates.length == 2 && dates[1] != null) {
      Instant endInstant = InstantUtils.convert(dates[1], zoneId);
      endDate = endInstant != null ? endInstant.atZone(zoneId).toLocalDate() : startDate;
    } else {
      endDate = startDate;
    }
    BooleanExpression dueBetween = dueDatePath.between(startDate, endDate);
    return switch (operation) {
      case SearchConditionUtils.NOT_EQUALS -> dueBetween.not();
      case SearchConditionUtils.LESS_THAN -> dueDatePath.before(startDate);
      case SearchConditionUtils.GREATER_THAN -> dueDatePath.after(endDate);
      default -> dueBetween;
    };
  }

  /**
   * A filter on a many-valued field such as labels. "=" asks whether the ticket has any ("or") or
   * all ("and") of the values; "!=" is the opposite, so "!=" with "or" means it has none of them.
   * The value "null" stands for Unassigned - the ticket has no values at all - and is combined with
   * the other values in the same way.
   */
  private static BooleanExpression collectionExpression(
      SearchCondition searchCondition,
      Function<String, BooleanExpression> hasValue,
      BooleanExpression isEmpty) {
    List<String> values = searchCondition.getValueIn();
    if (values == null) {
      values = searchCondition.getValue() != null ? List.of(searchCondition.getValue()) : List.of();
    }
    boolean matchAll = "and".equalsIgnoreCase(searchCondition.getCondition());

    BooleanExpression has = null;
    for (String value : removeNullValueIn(values)) {
      BooleanExpression hasThisValue = hasValue.apply(value);
      if (has == null) {
        has = hasThisValue;
      } else {
        has = matchAll ? has.and(hasThisValue) : has.or(hasThisValue);
      }
    }
    if (valueInContainsNull(values)) {
      // Unassigned joins like any other value, so "all of" Unassigned and a label matches nothing.
      if (has == null) {
        has = isEmpty;
      } else {
        has = matchAll ? has.and(isEmpty) : has.or(isEmpty);
      }
    }
    if (has == null) return null;

    return SearchConditionUtils.NOT_EQUALS.equals(searchCondition.getOperation()) ? has.not() : has;
  }

  /** Tickets other than this one that are not already associated with it, in either direction. */
  private static BooleanExpression notAssociatedExpression(Long ticketId) {
    QTicket ticket = QTicket.ticket;
    QTicketAssociation association = QTicketAssociation.ticketAssociation;

    BooleanExpression notSelfTicket = ticket.id.ne(ticketId);

    BooleanExpression notAssociated =
        ticket
            .id
            .notIn(
                JPAExpressions.select(association.associationSource.id)
                    .from(association)
                    .where(association.associationTarget.id.eq(ticketId)))
            .and(
                ticket.id.notIn(
                    JPAExpressions.select(association.associationTarget.id)
                        .from(association)
                        .where(association.associationSource.id.eq(ticketId))));

    return notAssociated.and(notSelfTicket);
  }

  private static BooleanExpression createNePath(
      StringPath path,
      BooleanExpression nullExpression,
      String value,
      List<String> valueIn,
      List<String> valueInWithNull,
      SearchCondition searchCondition) {
    String andOrOr;
    if (value == null && valueIn != null) {

      BooleanExpression expression = path.notIn(valueIn);
      BooleanExpression nullExpression2;
      if (valueInWithNull.contains("null")) {
        andOrOr = "and";
        nullExpression2 = nullExpression.not();
      } else {
        andOrOr = "or";
        nullExpression2 = nullExpression;
      }

      return addNeNullExpression(!valueIn.isEmpty() ? expression : null, nullExpression2, andOrOr);
    }
    andOrOr = searchCondition.getCondition();
    if (value != null && (value.equals("null") || value.isEmpty())) {
      return addNeNullExpression(path.isNull(), nullExpression, andOrOr);
    }

    return addNeNullExpression(path.containsIgnoreCase(value), nullExpression, andOrOr);
  }

  private static BooleanExpression createPath(
      StringPath path, BooleanExpression nullExpression, String value, List<String> valueIn) {

    if (value == null && valueIn != null) {
      return addNullExpression(!valueIn.isEmpty() ? path.in(valueIn) : null, nullExpression);
    }

    if (value != null && (value.equals("null") || value.isEmpty())) {
      return addNullExpression(path.isNull(), nullExpression);
    }

    if (value != null && value.contains("!")) {
      // first part !, second part val
      String[] parts = value.split("!");
      return addNullExpression(path.containsIgnoreCase(parts[1]).not(), nullExpression);
    }
    return addNullExpression(path.containsIgnoreCase(value), nullExpression);
  }

  private static BooleanExpression addNullExpression(
      BooleanExpression booleanExpression, BooleanExpression nullExpression) {
    if (booleanExpression == null) {
      return nullExpression;
    }
    if (nullExpression != null) {
      return booleanExpression.or(nullExpression);
    }
    return booleanExpression;
  }

  private static BooleanExpression addNeNullExpression(
      BooleanExpression booleanExpression, BooleanExpression nullExpression, String andOrOr) {
    if (booleanExpression == null) {
      return nullExpression;
    }
    if (nullExpression != null) {
      return andOrOr.equals("and")
          ? booleanExpression.and(nullExpression)
          : booleanExpression.or(nullExpression);
    }
    return booleanExpression;
  }

  /**
   * The predicate for an operation that asks about the presence of a value - "is blank" and "is not
   * blank" compare against nothing, so they never look at the search condition's value.
   */
  private static BooleanExpression blankExpression(SimpleExpression<?> path, String operation) {
    return SearchConditionUtils.IS_NULL.equals(operation) ? path.isNull() : path.isNotNull();
  }

  private static BooleanExpression createNullExpressions(String field) {
    BooleanExpression nullPath = null;

    if (ASSIGNEE_PATH.equals(field)) {
      nullPath = QTicket.ticket.assignee.isNull();
    }
    if (ITERATION_PATH.equals(field)) {
      nullPath = QTicket.ticket.iteration.isNull();
    }
    if (PRIORITY_PATH.equals(field)) {
      nullPath = QTicket.ticket.priorityBucket.isNull();
    }
    if (STATE_PATH.equals(field)) {
      nullPath = QTicket.ticket.state.isNull();
    }
    if (SCHEDULE_PATH.equals(field)) {
      nullPath = QTicket.ticket.schedule.isNull();
    }
    if (TASK_ID_PATH.equals(field)) {
      nullPath = QTicket.ticket.taskAssociation.isNull();
    }

    return nullPath;
  }

  private static boolean valueInContainsNull(List<String> valueIn) {
    if (valueIn == null) return false;
    return valueIn.contains("null");
  }

  private static List<String> removeNullValueIn(List<String> valueIn) {
    return valueIn == null
        ? Collections.emptyList()
        : valueIn.stream().filter(Objects::nonNull).filter(v -> !v.equals("null")).toList();
  }
}
