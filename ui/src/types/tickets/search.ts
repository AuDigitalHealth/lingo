///
/// Copyright 2024 Australian Digital Health Agency ABN 84 425 496 912.
///
/// Licensed under the Apache License, Version 2.0 (the "License");
/// you may not use this file except in compliance with the License.
/// You may obtain a copy of the License at
///
///   http://www.apache.org/licenses/LICENSE-2.0
///
/// Unless required by applicable law or agreed to in writing, software
/// distributed under the License is distributed on an "AS IS" BASIS,
/// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
/// See the License for the specific language governing permissions and
/// limitations under the License.
///

export interface SearchConditionBody {
  orderCondition?: OrderCondition;
  /** The first filter group. Filters saved before OR groups existed have only this one. */
  searchConditions: SearchCondition[];
  /** Further filter groups; a ticket matches the search if it matches any one group. */
  orGroups?: SearchCondition[][];
  /** Text the ticket number, title or comments must contain, whichever group matches. */
  quickSearch?: string;
}

export interface SearchCondition {
  key: string;
  operation: string;
  value?: string;
  valueIn?: string[];
  condition: string;
}

export interface OrderCondition {
  fieldName: string;
  order: 0 | 1 | -1;
}
