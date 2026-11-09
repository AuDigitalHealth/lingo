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

import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SearchConditionBody implements Serializable {

  private OrderCondition orderCondition;

  /** The first filter group. Filters saved before OR groups existed have only this one. */
  private List<SearchCondition> searchConditions;

  /** Further filter groups; a ticket matches the search if it matches any one group. */
  private List<List<SearchCondition>> orGroups;

  /** Text the ticket number, title or comments must contain, whichever group the ticket matches. */
  private String quickSearch;

  /** Every filter group, the first one first. */
  public List<List<SearchCondition>> groups() {
    List<List<SearchCondition>> groups = new ArrayList<>();
    groups.add(searchConditions);
    if (orGroups != null) {
      groups.addAll(orGroups);
    }
    return groups;
  }

  /** The conditions of every filter group, for callers that only need to know what is searched. */
  public List<SearchCondition> allConditions() {
    return groups().stream().filter(group -> group != null).flatMap(List::stream).toList();
  }
}
