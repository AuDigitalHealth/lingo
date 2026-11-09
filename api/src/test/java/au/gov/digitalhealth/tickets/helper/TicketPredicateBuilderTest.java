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

import com.querydsl.core.BooleanBuilder;
import java.time.ZoneId;
import java.util.List;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class TicketPredicateBuilderTest {

  private static final ZoneId BRISBANE = ZoneId.of("Australia/Brisbane");

  @Test
  void buildPredicateFromSearchConditions() {

    // Search title
    SearchCondition titleSearchCondition =
        SearchCondition.builder()
            .condition("and")
            .value("titleTest")
            .operation("=")
            .key("title")
            .build();

    BooleanBuilder titleBoolean =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(titleSearchCondition), BRISBANE);

    Assertions.assertEquals(
        "containsIc(ticket.title,titleTest)", titleBoolean.getValue().toString());

    // Search title and comments
    SearchCondition commentSearchCondition =
        SearchCondition.builder()
            .condition("or")
            .value("commentTest")
            .operation("=")
            .key("comments.text")
            .build();

    SearchCondition ticketNumberSearchCondition =
        SearchCondition.builder()
            .condition("or")
            .value("ticketNumberTest")
            .operation("=")
            .key("ticketNumber")
            .build();

    titleSearchCondition.setCondition("or");

    BooleanBuilder titleAndComments =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(titleSearchCondition, commentSearchCondition, ticketNumberSearchCondition),
            BRISBANE);
    Assertions.assertEquals(
        "containsIc(ticket.title,titleTest) || containsIc(any(ticket.comments).text,commentTest) || containsIc(ticket.ticketNumber,ticketNumberTest)",
        titleAndComments.getValue().toString());

    SearchCondition prioritySearchCondition =
        SearchCondition.builder()
            .condition("and")
            .value("priorityTest")
            .operation("=")
            .key("priorityBucket.name")
            .build();

    BooleanBuilder priority =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(prioritySearchCondition), BRISBANE);
    Assertions.assertEquals(
        "containsIc(ticket.priorityBucket.name,priorityTest)", priority.getValue().toString());

    SearchCondition labelSearchCondition =
        SearchCondition.builder()
            .condition("or")
            .value(null)
            .valueIn("[labelsTest]")
            .operation("=")
            .key("labels.name")
            .build();

    BooleanBuilder labels =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(labelSearchCondition), BRISBANE);
    Assertions.assertEquals("any(ticket.labels).name = labelsTest", labels.getValue().toString());

    SearchCondition externalRequestorSearchCondition =
        SearchCondition.builder()
            .condition("or")
            .valueIn("[externalRequestorTest]")
            .operation("=")
            .key("externalRequestors.name")
            .build();

    BooleanBuilder externalRequestor =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(externalRequestorSearchCondition), BRISBANE);
    Assertions.assertEquals(
        "any(ticket.ticketExternalRequestors).externalRequestor.name = externalRequestorTest",
        externalRequestor.getValue().toString());

    SearchCondition scheduleSearchCondition =
        SearchCondition.builder()
            .condition("and")
            .value("scheduleTest")
            .operation("=")
            .key("schedule.name")
            .build();

    BooleanBuilder schedule =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(scheduleSearchCondition), BRISBANE);
    Assertions.assertEquals(
        "containsIc(ticket.schedule.name,scheduleTest)", schedule.getValue().toString());

    SearchCondition iterationSearchCondition =
        SearchCondition.builder()
            .condition("and")
            .value("iterationTest")
            .operation("=")
            .key("iteration.name")
            .build();

    BooleanBuilder iteration =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(iterationSearchCondition), BRISBANE);
    Assertions.assertEquals(
        "containsIc(ticket.iteration.name,iterationTest)", iteration.getValue().toString());

    SearchCondition stateSearchCondition =
        SearchCondition.builder()
            .condition("and")
            .value("stateTest")
            .operation("=")
            .key("state.label")
            .build();

    BooleanBuilder state =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(stateSearchCondition), BRISBANE);
    Assertions.assertEquals(
        "containsIc(ticket.state.label,stateTest)", state.getValue().toString());

    SearchCondition taskCondition =
        SearchCondition.builder()
            .condition("and")
            .value("taskTest")
            .operation("=")
            .key("taskAssociation.taskId")
            .build();

    BooleanBuilder task =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(List.of(taskCondition), BRISBANE);
    Assertions.assertEquals(
        "containsIc(ticket.taskAssociation.taskId,taskTest)", task.getValue().toString());

    SearchCondition assigneeCondition =
        SearchCondition.builder()
            .condition("and")
            .valueIn("[assigneeTest1, assigneeTest2]")
            .operation("=")
            .key("assignee")
            .build();

    BooleanBuilder assignee =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(assigneeCondition), BRISBANE);
    Assertions.assertEquals(
        "ticket.assignee in [assigneeTest1, assigneeTest2]", assignee.getValue().toString());

    SearchCondition createdCondition =
        SearchCondition.builder()
            .condition("and")
            .value("01/01/24-04/01/24")
            .operation("=")
            .key("created")
            .build();

    BooleanBuilder created =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(createdCondition), BRISBANE);
    Assertions.assertEquals(
        "ticket.created between 2023-12-31T14:00:00Z and 2024-01-03T14:00:00Z",
        created.getValue().toString());

    SearchCondition createdCondition2 =
        SearchCondition.builder()
            .condition("and")
            .value("01/01/24")
            .operation("=")
            .key("created")
            .build();

    BooleanBuilder created2 =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(createdCondition2), BRISBANE);
    Assertions.assertEquals(
        "ticket.created between 2023-12-31T14:00:00Z and 2024-01-01T13:59:59.999Z",
        created2.getValue().toString());

    // all together
    BooleanBuilder together =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(
                titleSearchCondition,
                ticketNumberSearchCondition,
                commentSearchCondition,
                prioritySearchCondition,
                scheduleSearchCondition,
                iterationSearchCondition,
                stateSearchCondition,
                taskCondition,
                assigneeCondition,
                createdCondition),
            BRISBANE);
    Assertions.assertEquals(
        "(containsIc(ticket.title,titleTest) || containsIc(ticket.ticketNumber,ticketNumberTest) || containsIc(any(ticket.comments).text,commentTest)) && containsIc(ticket.priorityBucket.name,priorityTest) && containsIc(ticket.schedule.name,scheduleTest) && containsIc(ticket.iteration.name,iterationTest) && containsIc(ticket.state.label,stateTest) && containsIc(ticket.taskAssociation.taskId,taskTest) && ticket.assignee in [assigneeTest1, assigneeTest2] && ticket.created between 2023-12-31T14:00:00Z and 2024-01-03T14:00:00Z",
        together.getValue().toString());
  }

  @Test
  void buildPredicateFromSearchConditionsAssignee() {

    // Search title
    SearchCondition assigneeSearchCondition =
        SearchCondition.builder()
            .condition("and")
            .valueIn("[null, assignee1]")
            .operation("=")
            .key("assignee")
            .build();

    BooleanBuilder assigneeBoolean =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(assigneeSearchCondition), BRISBANE);

    Assertions.assertEquals(
        "ticket.assignee = assignee1 || ticket.assignee is null",
        assigneeBoolean.getValue().toString());

    SearchCondition assigneeSearchCondition2 =
        SearchCondition.builder()
            .condition("and")
            .valueIn("[null, assignee1, assignee2]")
            .operation("=")
            .key("assignee")
            .build();

    BooleanBuilder assigneeBoolean2 =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(assigneeSearchCondition2), BRISBANE);

    Assertions.assertEquals(
        "ticket.assignee in [assignee1, assignee2] || ticket.assignee is null",
        assigneeBoolean2.getValue().toString());
  }

  @Test
  void buildPredicateFromSearchConditionsCreated() {

    // Search title
    SearchCondition createdSearchCondition =
        SearchCondition.builder()
            .condition("and")
            .value("13/10/23")
            .operation("=")
            .key("created")
            .build();

    BooleanBuilder assigneeBoolean =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(createdSearchCondition), BRISBANE);

    Assertions.assertEquals(
        "ticket.created between 2023-10-12T14:00:00Z and 2023-10-13T13:59:59.999Z",
        assigneeBoolean.getValue().toString());

    SearchCondition createdSearchCondition4 =
        SearchCondition.builder()
            .condition("and")
            .value("13/10/23")
            .operation("!=")
            .key("created")
            .build();

    BooleanBuilder createdBoolean4 =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(createdSearchCondition4), BRISBANE);

    Assertions.assertEquals(
        "!(ticket.created between 2023-10-12T14:00:00Z and 2023-10-13T13:59:59.999Z)",
        createdBoolean4.getValue().toString());

    SearchCondition createdSearchCondition2 =
        SearchCondition.builder()
            .condition("and")
            .value("13/10/23")
            .operation(">=")
            .key("created")
            .build();

    BooleanBuilder createdBoolean2 =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(createdSearchCondition2), BRISBANE);

    Assertions.assertEquals(
        "ticket.created > 2023-10-13T13:59:59.999Z", createdBoolean2.getValue().toString());

    SearchCondition createdSearchCondition3 =
        SearchCondition.builder()
            .condition("and")
            .value("13/10/23")
            .operation("<=")
            .key("created")
            .build();

    BooleanBuilder createdBoolean3 =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(createdSearchCondition3), BRISBANE);

    Assertions.assertEquals(
        "ticket.created < 2023-10-12T14:00:00Z", createdBoolean3.getValue().toString());
  }

  @Test
  void buildPredicteFromNullConditions() {

    SearchCondition prioritySearchConditionWithoutNull =
        SearchCondition.builder()
            .condition("and")
            .valueIn("[priorityTest]")
            .operation("=")
            .key("priorityBucket.name")
            .build();

    BooleanBuilder priorityWithoutNull =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(prioritySearchConditionWithoutNull), BRISBANE);
    Assertions.assertEquals(
        "ticket.priorityBucket.name = priorityTest", priorityWithoutNull.getValue().toString());

    SearchCondition prioritySearchCondition =
        SearchCondition.builder()
            .condition("and")
            .valueIn("[priorityTest, null]")
            .operation("=")
            .key("priorityBucket.name")
            .build();

    BooleanBuilder priority =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(prioritySearchCondition), BRISBANE);
    Assertions.assertEquals(
        "ticket.priorityBucket.name = priorityTest || ticket.priorityBucket is null",
        priority.getValue().toString());

    SearchCondition scheduleSearchCondition =
        SearchCondition.builder()
            .condition("and")
            .valueIn("[scheduleTest, null]")
            .operation("=")
            .key("schedule.name")
            .build();

    BooleanBuilder schedule =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(scheduleSearchCondition), BRISBANE);
    Assertions.assertEquals(
        "ticket.schedule.name = scheduleTest || ticket.schedule is null",
        schedule.getValue().toString());

    SearchCondition iterationSearchCondition =
        SearchCondition.builder()
            .condition("and")
            .valueIn("[iterationTest, null]")
            .operation("=")
            .key("iteration.name")
            .build();

    BooleanBuilder iteration =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(iterationSearchCondition), BRISBANE);
    Assertions.assertEquals(
        "ticket.iteration.name = iterationTest || ticket.iteration is null",
        iteration.getValue().toString());

    SearchCondition stateSearchCondition =
        SearchCondition.builder()
            .condition("and")
            .valueIn("[stateTest, null]")
            .operation("=")
            .key("state.label")
            .build();

    BooleanBuilder state =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
            List.of(stateSearchCondition), BRISBANE);
    Assertions.assertEquals(
        "ticket.state.label = stateTest || ticket.state is null", state.getValue().toString());

    SearchCondition taskCondition =
        SearchCondition.builder()
            .condition("and")
            .valueIn("[taskTest, null]")
            .operation("=")
            .key("taskAssociation.taskId")
            .build();

    BooleanBuilder task =
        TicketPredicateBuilder.buildPredicateFromSearchConditions(List.of(taskCondition), BRISBANE);
    Assertions.assertEquals(
        "ticket.taskAssociation.taskId = taskTest || ticket.taskAssociation is null",
        task.getValue().toString());
  }

  @Test
  void buildPredicateFromSearchConditionsDueDate() {

    SearchCondition dueOnADay =
        SearchCondition.builder()
            .condition("and")
            .value("13/10/23")
            .operation("=")
            .key("duedate")
            .build();

    Assertions.assertEquals(
        "ticket.dueDate between 2023-10-13 and 2023-10-13",
        TicketPredicateBuilder.buildPredicateFromSearchConditions(List.of(dueOnADay), BRISBANE)
            .getValue()
            .toString());

    SearchCondition dueBefore =
        SearchCondition.builder()
            .condition("and")
            .value("13/10/23")
            .operation("<=")
            .key("duedate")
            .build();

    Assertions.assertEquals(
        "ticket.dueDate < 2023-10-13",
        TicketPredicateBuilder.buildPredicateFromSearchConditions(List.of(dueBefore), BRISBANE)
            .getValue()
            .toString());
  }

  /**
   * "Is not blank" is the case the backlog needs to answer "which open tickets are waiting on a due
   * date" - it compares against no date at all, so it has to short-circuit the date parsing that
   * would otherwise reject a condition carrying no value.
   */
  @Test
  void buildPredicateFromSearchConditionsDueDateIsNotBlank() {

    SearchCondition notBlank =
        SearchCondition.builder().condition("and").operation("isNotNull").key("duedate").build();

    Assertions.assertEquals(
        "ticket.dueDate is not null",
        TicketPredicateBuilder.buildPredicateFromSearchConditions(List.of(notBlank), BRISBANE)
            .getValue()
            .toString());

    SearchCondition blank =
        SearchCondition.builder().condition("and").operation("isNull").key("duedate").build();

    Assertions.assertEquals(
        "ticket.dueDate is null",
        TicketPredicateBuilder.buildPredicateFromSearchConditions(List.of(blank), BRISBANE)
            .getValue()
            .toString());
  }

  @Test
  void buildPredicateFromSearchConditionsCreatedIsNotBlank() {

    SearchCondition notBlank =
        SearchCondition.builder().condition("and").operation("isNotNull").key("created").build();

    Assertions.assertEquals(
        "ticket.created is not null",
        TicketPredicateBuilder.buildPredicateFromSearchConditions(List.of(notBlank), BRISBANE)
            .getValue()
            .toString());
  }

  /** A blank operation combines with the rest of the search like any other condition. */
  @Test
  void buildPredicateCombinesBlankDueDateWithOtherConditions() {

    SearchCondition notBlank =
        SearchCondition.builder().condition("and").operation("isNotNull").key("duedate").build();

    SearchCondition state =
        SearchCondition.builder()
            .condition("and")
            .valueIn("[In Progress]")
            .operation("=")
            .key("state.label")
            .build();

    Assertions.assertEquals(
        "ticket.dueDate is not null && ticket.state.label = In Progress",
        TicketPredicateBuilder.buildPredicateFromSearchConditions(
                List.of(notBlank, state), BRISBANE)
            .getValue()
            .toString());
  }

  private static SearchCondition labels(String operation, String condition, String values) {
    return SearchCondition.builder()
        .key("labels.name")
        .operation(operation)
        .condition(condition)
        .valueIn(values)
        .build();
  }

  private static SearchCondition text(String key, String condition, String value) {
    return SearchCondition.builder()
        .key(key)
        .operation("=")
        .condition(condition)
        .value(value)
        .build();
  }

  private static String predicate(SearchCondition... conditions) {
    return TicketPredicateBuilder.buildPredicateFromSearchConditions(List.of(conditions), BRISBANE)
        .getValue()
        .toString();
  }

  private static String predicate(SearchConditionBody body) {
    return String.valueOf(TicketPredicateBuilder.buildPredicate(body, BRISBANE).getValue());
  }

  /** Unassigned and a label together find tickets with no labels as well as tickets with it. */
  @Test
  void hasUnassignedOrLabel() {
    Assertions.assertEquals(
        "any(ticket.labels).name = AMT || empty(ticket.labels)",
        predicate(labels("=", "or", "[null, AMT]")));
  }

  /** "Has none of" Unassigned means the ticket has at least one label. */
  @Test
  void hasNoneOfUnassignedOrLabel() {
    Assertions.assertEquals(
        "!(any(ticket.labels).name = AMT || empty(ticket.labels))",
        predicate(labels("!=", "or", "[null, AMT]")));
  }

  /** Unassigned and a label cannot both be true, so "all of" them finds nothing (#2062). */
  @Test
  void hasAllOfUnassignedAndLabelMatchesNothing() {
    Assertions.assertEquals(
        "any(ticket.labels).name = AMT && empty(ticket.labels)",
        predicate(labels("=", "and", "[null, AMT]")));
  }

  /** Not "all of" Unassigned and a label is true of every ticket, as neither can have both. */
  @Test
  void missingAllOfUnassignedAndLabelMatchesEverything() {
    Assertions.assertEquals(
        "!(any(ticket.labels).name = AMT && empty(ticket.labels))",
        predicate(labels("!=", "and", "[null, AMT]")));
  }

  /** "Has none of" a label keeps tickets that have no labels at all. */
  @Test
  void hasNoneOfLabelKeepsUnlabelledTickets() {
    Assertions.assertEquals(
        "!(any(ticket.labels).name = AMT)", predicate(labels("!=", "or", "[AMT]")));
  }

  /** The case that prompted #2062: has AMT, but not MC. */
  @Test
  void hasOneLabelButNotAnother() {
    Assertions.assertEquals(
        "any(ticket.labels).name = AMT && !(any(ticket.labels).name = MC)",
        predicate(labels("=", "or", "[AMT]"), labels("!=", "or", "[MC]")));
  }

  /** Filters saved before "Has none of" existed can ask for tickets missing any one label. */
  @Test
  void missingAtLeastOneLabelStillWorks() {
    Assertions.assertEquals(
        "!(any(ticket.labels).name = AMT && any(ticket.labels).name = MC)",
        predicate(labels("!=", "and", "[AMT, MC]")));
  }

  @Test
  void hasUnassignedOrExternalRequestor() {
    SearchCondition requestor =
        SearchCondition.builder()
            .key("externalRequestors.name")
            .operation("=")
            .condition("or")
            .valueIn("[null, TGA]")
            .build();

    Assertions.assertEquals(
        "any(ticket.ticketExternalRequestors).externalRequestor.name = TGA"
            + " || empty(ticket.ticketExternalRequestors)",
        predicate(requestor));
  }

  /** Column filters on the ticket number and the title both have to match. */
  @Test
  void ticketNumberAndTitleColumnFiltersAreAnded() {
    Assertions.assertEquals(
        "containsIc(ticket.ticketNumber,AMT-1) && containsIc(ticket.title,insulin)",
        predicate(text("ticketNumber", "and", "AMT-1"), text("title", "and", "insulin")));
  }

  /** A quick search saved in the old form narrows a title column filter, not widens it. */
  @Test
  void oldQuickSearchIsAndedWithTitleColumnFilter() {
    Assertions.assertEquals(
        "(containsIc(ticket.ticketNumber,foo) || containsIc(ticket.title,foo)"
            + " || containsIc(any(ticket.comments).text,foo)) && containsIc(ticket.title,bar)",
        predicate(
            text("ticketNumber", "or", "foo"),
            text("title", "or", "foo"),
            text("comments.text", "or", "foo"),
            text("title", "and", "bar")));
  }

  @Test
  void hasATask() {
    SearchCondition hasTask =
        SearchCondition.builder()
            .key("taskAssociation")
            .operation("!=")
            .condition("and")
            .value("null")
            .build();

    Assertions.assertEquals("ticket.taskAssociation is not null", predicate(hasTask));
  }

  @Test
  void quickSearchNarrowsEveryGroup() {
    SearchConditionBody body =
        SearchConditionBody.builder()
            .quickSearch("foo")
            .searchConditions(List.of(text("title", "and", "bar")))
            .orGroups(List.of(List.of(labels("=", "or", "[AMT]"))))
            .build();

    Assertions.assertEquals(
        "(containsIc(ticket.ticketNumber,foo) || containsIc(ticket.title,foo)"
            + " || containsIc(any(ticket.comments).text,foo))"
            + " && (containsIc(ticket.title,bar) || any(ticket.labels).name = AMT)",
        predicate(body));
  }

  @Test
  void filtersInAGroupAreAndedAndGroupsAreOred() {
    SearchConditionBody body =
        SearchConditionBody.builder()
            .searchConditions(List.of(labels("=", "or", "[AMT]"), labels("!=", "or", "[MC]")))
            .orGroups(List.of(List.of(), List.of(text("title", "and", "insulin"))))
            .build();

    Assertions.assertEquals(
        "any(ticket.labels).name = AMT && !(any(ticket.labels).name = MC)"
            + " || containsIc(ticket.title,insulin)",
        predicate(body));
  }

  @Test
  void emptySearchMatchesEverything() {
    Assertions.assertEquals("null", predicate(new SearchConditionBody()));
  }

  @Test
  void tooManyGroupsIsRejected() {
    List<List<SearchCondition>> groups = new java.util.ArrayList<>();
    for (int i = 0; i < TicketPredicateBuilder.MAX_FILTER_GROUPS; i++) {
      groups.add(List.of(labels("=", "or", "[L" + i + "]")));
    }
    SearchConditionBody body =
        SearchConditionBody.builder()
            .searchConditions(List.of(labels("=", "or", "[AMT]")))
            .orGroups(groups)
            .build();

    Assertions.assertThrows(
        au.gov.digitalhealth.lingo.exception.InvalidSearchProblem.class, () -> predicate(body));
  }

  /** Filters saved before OR groups and the quick search field existed still read the same. */
  @Test
  void oldSavedFilterJsonStillParses() throws Exception {
    String json =
        "{\"orderCondition\":null,\"searchConditions\":[{\"key\":\"labels.name\","
            + "\"operation\":\"=\",\"condition\":\"or\",\"valueIn\":[\"AMT\"]}]}";

    SearchConditionBody body =
        new com.fasterxml.jackson.databind.ObjectMapper()
            .readValue(json, SearchConditionBody.class);

    Assertions.assertNull(body.getOrGroups());
    Assertions.assertNull(body.getQuickSearch());
    Assertions.assertEquals("any(ticket.labels).name = AMT", predicate(body));
  }

  /** The helper methods on the body are not saved as properties of their own. */
  @Test
  void groupHelpersAreNotSerialised() throws Exception {
    SearchConditionBody body =
        SearchConditionBody.builder().searchConditions(List.of(labels("=", "or", "[AMT]"))).build();

    String json = new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(body);

    Assertions.assertFalse(json.contains("allConditions"), json);
    Assertions.assertFalse(json.contains("groups\""), json);
  }
}
